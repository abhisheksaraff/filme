// lib/adapters/supabase/SupabaseMyCollectionRepository.ts
// Your own collections and their titles. Rows have positive ids; the app sees them made negative.
import type { CustomHit, MyCollection, MyCollectionItem, MyCollectionRepository, MyCollectionSource } from "@/lib/ports/myCollections";
import { fail, ok, type Result } from "@/lib/ports/result";
import { getSupabase } from "./client";
import { allRows } from "./scopePeople";

const literal = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);
const rowId = (id: number) => Math.abs(id);

function toItem(r: Record<string, unknown>): MyCollectionItem {
  return {
    kind: r.kind as MyCollectionItem["kind"],
    tmdbId: (r.tmdb_id as number | null) ?? null,
    mediaId: (r.media_id as string | null) ?? null,
    title: r.title as string,
    releaseDate: (r.release_date as string | null) ?? null,
    posterPath: (r.poster_path as string | null) ?? null,
    linkRank: (r.link_rank as number | null) ?? null,
    removed: !!r.removed,
    genres: (r.genres as string[] | null) ?? [],
    cast: (r.cast_names as string[] | null) ?? [],
    crew: (r.crew_names as string[] | null) ?? [],
    detailsAt: (r.details_at as string | null) ?? null,
  };
}

function toCollection(r: Record<string, unknown>, items: Record<string, unknown>[]): MyCollection {
  return {
    id: -(r.id as number),
    name: r.name as string,
    overview: (r.overview as string | null) ?? null,
    source: r.source as MyCollectionSource,
    link: (r.link as string | null) ?? null,
    reordered: !!r.reordered,
    position: (r.position as number) ?? 0,
    refreshedAt: (r.refreshed_at as string | null) ?? null,
    items: items.filter((i) => i.collection_id === r.id).sort((a, b) => (a.position as number) - (b.position as number)).map(toItem),
  };
}

async function load(ids: number[] | null): Promise<Result<MyCollection[]>> {
  const db = getSupabase();
  let heads = db.from("my_collections").select("*").order("position").order("created_at");
  if (ids) heads = heads.in("id", ids);
  const found = await heads;
  if (found.error) return fail("Could not load your collections.");
  const rows = (found.data ?? []) as Record<string, unknown>[];
  if (rows.length === 0) return ok([]);
  const items: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await db.from("my_collection_items").select("*").in("collection_id", rows.map((r) => r.id as number)).order("position").range(from, from + 999);
    if (page.error) return fail("Could not load your collections.");
    items.push(...((page.data ?? []) as Record<string, unknown>[]));
    if ((page.data ?? []).length < 1000) break;
  }
  return ok(rows.map((r) => toCollection(r, items)));
}

export const supabaseMyCollectionRepository: MyCollectionRepository = {
  list: () => load(null),

  async get(id) {
    const res = await load([rowId(id)]);
    if (!res.ok) return res;
    return res.value[0] ? ok(res.value[0]) : fail("Could not find that collection.");
  },

  async save(draft) {
    const db = getSupabase();
    const head = {
      name: draft.name.trim().slice(0, 200),
      overview: draft.overview?.trim() || null,
      source: draft.source,
      link: draft.link,
      reordered: draft.reordered,
      refreshed_at: draft.refreshedAt,
      updated_at: new Date().toISOString(),
    };
    let id: number;
    if (draft.id === null) {
      // A new one goes to the end of your list.
      const last = await db.from("my_collections").select("position").order("position", { ascending: false }).limit(1);
      const position = ((last.data?.[0]?.position as number | undefined) ?? -1) + 1;
      const made = await db.from("my_collections").insert({ ...head, position }).select("id").single();
      if (made.error || !made.data) return fail("Could not save the collection.");
      id = made.data.id as number;
    } else {
      id = rowId(draft.id);
      const res = await db.from("my_collections").update(head).eq("id", id);
      if (res.error) return fail("Could not save the collection.");
    }
    // The titles are written again in full, in the order given.
    const gone = await db.from("my_collection_items").delete().eq("collection_id", id);
    if (gone.error) return fail("Could not save the collection's titles.");
    const rows = draft.items.map((item, position) => ({
      collection_id: id,
      kind: item.kind,
      tmdb_id: item.kind === "Custom" ? null : item.tmdbId,
      media_id: item.kind === "Custom" ? item.mediaId : null,
      title: item.title.slice(0, 300) || "Untitled",
      release_date: item.releaseDate,
      poster_path: item.posterPath,
      position,
      link_rank: item.linkRank,
      removed: item.removed,
      // What was found out about each title stays with it when the list is written again.
      genres: item.genres ?? [],
      cast_names: item.cast ?? [],
      crew_names: item.crew ?? [],
      details_at: item.detailsAt ?? null,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const res = await db.from("my_collection_items").insert(rows.slice(i, i + 500));
      if (res.error) return fail("Could not save the collection's titles.");
    }
    return ok(-id);
  },

  async saveDetails(collectionId, details) {
    const db = getSupabase();
    const now = new Date().toISOString();
    for (const d of details) {
      let q = db.from("my_collection_items").update({ genres: d.details.genres, cast_names: d.details.cast, crew_names: d.details.crew, details_at: now }).eq("collection_id", rowId(collectionId)).eq("kind", d.kind);
      q = d.kind === "Custom" ? q.eq("media_id", d.mediaId as string) : q.eq("tmdb_id", d.tmdbId as number);
      const res = await q;
      if (res.error) return fail("Could not save the collection's details.");
    }
    return ok(undefined);
  },

  async loggedDetails(mediaIds) {
    const out = new Map<string, { genres: string[]; cast: string[]; crew: string[] }>();
    if (mediaIds.length === 0) return ok(out);
    const db = getSupabase();
    const [people, parts, genres] = await Promise.all([
      db.from("media_people").select("media_id, role, billing_order, people(name)").in("media_id", mediaIds),
      // A show's cast is on its seasons and episodes.
      allRows((from, to) => db.from("scope_people").select("media_id, season, episode, person_id, role, people(name)").in("media_id", mediaIds).in("role", ["actor", "director"]).eq("removed", false)
        .order("media_id").order("season").order("episode").order("person_id").order("role").range(from, to)),
      db.from("media_genres").select("media_id, genres(name)").in("media_id", mediaIds),
    ]);
    if (people.error || genres.error) return fail("Could not load your titles' details.");
    const get = (id: string) => out.get(id) ?? (out.set(id, { genres: [], cast: [], crew: [] }), out.get(id)!);
    for (const r of [...(people.data ?? []), ...(parts ?? [])] as unknown as { media_id: string; role: string; billing_order: number | null; people: { name: string } | null }[]) {
      if (!r.people) continue;
      const d = get(r.media_id);
      if (r.role === "actor" || r.role === "performer" || r.role === "opener") d.cast.push(r.people.name);
      else if (r.role === "director" || r.role === "creator") d.crew.push(r.people.name);
    }
    for (const d of out.values()) Object.assign(d, { cast: [...new Set(d.cast)], crew: [...new Set(d.crew)] });
    for (const r of (genres.data ?? []) as unknown as { media_id: string; genres: { name: string } | null }[]) if (r.genres) get(r.media_id).genres.push(r.genres.name);
    return ok(out);
  },

  async reorder(ids) {
    const db = getSupabase();
    for (const [position, id] of ids.entries()) {
      const res = await db.from("my_collections").update({ position }).eq("id", rowId(id));
      if (res.error) return fail("Could not save the order.");
    }
    return ok(undefined);
  },

  async remove(id) {
    const { error } = await getSupabase().from("my_collections").delete().eq("id", rowId(id));
    return error ? fail("Could not delete the collection.") : ok(undefined);
  },

  async searchCustom(query, limit) {
    const q = query.trim();
    if (q.length < 2) return ok([]);
    const { data, error } = await getSupabase()
      .from("media_items")
      .select("id, title, category, release_date, poster_path, watch_sessions!inner(id)")
      .eq("source", "custom")
      .ilike("title", `%${literal(q)}%`)
      .is("watch_sessions.deleted_at", null)
      .limit(limit);
    if (error) return fail("Could not search your log.");
    return ok((data ?? []).map((r): CustomHit => ({ mediaId: r.id as string, title: r.title as string, category: r.category as string, releaseDate: (r.release_date as string | null) ?? null, posterPath: (r.poster_path as string | null) ?? null })));
  },

  async started() {
    const all = await load(null);
    if (!all.ok) return all;
    const items = all.value.flatMap((c) => c.items.filter((i) => !i.removed));
    if (items.length === 0) return ok([]);
    const db = getSupabase();
    const tmdbIds = [...new Set(items.flatMap((i) => (i.kind !== "Custom" && i.tmdbId !== null ? [i.tmdbId] : [])))];
    const mediaIds = [...new Set(items.flatMap((i) => (i.kind === "Custom" && i.mediaId ? [i.mediaId] : [])))];
    const watched = new Set<string>();
    for (let i = 0; i < Math.max(tmdbIds.length, mediaIds.length); i += 200) {
      const tm = tmdbIds.slice(i, i + 200);
      const md = mediaIds.slice(i, i + 200);
      const filters = [tm.length ? `tmdb_id.in.(${tm.join(",")})` : null, md.length ? `id.in.(${md.join(",")})` : null].filter(Boolean).join(",");
      const res = await db.from("media_items").select("id, category, tmdb_id, watch_sessions!inner(id)").is("watch_sessions.deleted_at", null).or(filters);
      if (res.error) return fail("Could not load your collections.");
      for (const m of res.data ?? []) {
        watched.add(`id:${m.id}`);
        if (m.tmdb_id !== null) watched.add(`${m.category}:${m.tmdb_id}`);
      }
    }
    const hit = (i: MyCollectionItem) => watched.has(i.kind === "Custom" ? `id:${i.mediaId}` : `${i.kind}:${i.tmdbId}`);
    return ok(all.value.filter((c) => c.items.some((i) => !i.removed && hit(i))).map((c) => ({ collectionId: c.id, name: c.name })));
  },
};
