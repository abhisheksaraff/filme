// lib/adapters/supabase/scopePeople.ts
// Who worked on each season and episode you watched. episode 0 stands for the whole season.
import type { ScopeCredit } from "@/lib/ports/catalog";
import { fail, ok, type Result } from "@/lib/ports/result";
import { getSupabase } from "./client";
import { personIdFor, type PeopleChange } from "./credits";

const PAGE = 1000;
const one = <T>(value: unknown): T | null => ((Array.isArray(value) ? value[0] : value) as T | undefined) ?? null;

/** One season (episode 0) or episode of a show in the log. */
export interface Scope {
  mediaId: string;
  season: number;
  episode: number;
}

/** Someone saved on a season or episode. */
export interface SavedScopePerson {
  personId: string;
  tmdbId: number | null;
  name: string;
  profilePath: string | null;
  role: string;
  character: string | null;
  order: number | null;
  episodes: number;
  guest: boolean;
  byHand: boolean;
  removed: boolean;
}

type Rows = { data: unknown[] | null; error: unknown };

/** Reads every row of a query; Supabase gives at most 1000 at a time, so after a full first page the rest come four at a time. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Rows>): Promise<T[] | null> {
  const out: T[] = [];
  let wave = 1;
  for (let from = 0; ; ) {
    const pages = await Promise.all(Array.from({ length: wave }, (_, i) => page(from + i * PAGE, from + (i + 1) * PAGE - 1)));
    for (const { data, error } of pages) {
      if (error || !data) return null;
      out.push(...(data as T[]));
    }
    if ((pages[pages.length - 1].data as unknown[]).length < PAGE) return out;
    from += wave * PAGE;
    wave = 4;
  }
}

/** A viewing of a show TMDB knows, reduced to what says which seasons and episodes it covered. */
export interface ShowVisit {
  mediaId: string;
  tmdbId: number;
  scope: string;
  season: number | null;
  episode: number | null;
  seasons: number | null;
}

/** Every show viewing, or only those of one title. */
export async function showVisits(mediaId?: string): Promise<ShowVisit[] | null> {
  const rows = await allRows<Record<string, unknown>>((from, to) => {
    const query = getSupabase()
      .from("watch_sessions")
      .select("id, media_id, scope, season_number, episode_number, seasons_covered, media:media_items!inner(tmdb_id, category)")
      .is("deleted_at", null)
      .eq("media.category", "TV Show")
      .not("media.tmdb_id", "is", null);
    return (mediaId ? query.eq("media_id", mediaId) : query).order("created_at", { ascending: false }).order("id").range(from, to);
  });
  return rows && rows.map((r) => ({
    mediaId: r.media_id as string,
    tmdbId: one<{ tmdb_id: number }>(r.media)?.tmdb_id as number,
    scope: r.scope as string,
    season: r.season_number as number | null,
    episode: r.episode_number as number | null,
    seasons: r.seasons_covered as number | null,
  }));
}

/** Which seasons and episodes have their people saved. Null when that cannot be read, such as before the tables exist. */
export async function syncedScopes(): Promise<Scope[] | null> {
  const rows = await allRows<Record<string, unknown>>((from, to) =>
    getSupabase().from("media_scopes").select("media_id, season, episode, total").order("media_id").order("season").order("episode").range(from, to));
  // Seasons saved with a total came from an earlier version that shortened and sorted TMDB's list; they are looked up once more.
  return rows && rows.filter((r) => r.episode !== 0 || !r.total).map((r) => ({ mediaId: r.media_id as string, season: r.season as number, episode: r.episode as number }));
}

/** The people saved on one season or episode, those taken out by hand included, and whether TMDB's list was saved with them. */
export async function savedPeople({ mediaId, season, episode }: Scope): Promise<{ synced: boolean; people: SavedScopePerson[] } | null> {
  const db = getSupabase();
  const [scope, people] = await Promise.all([
    db.from("media_scopes").select("synced_at").eq("media_id", mediaId).eq("season", season).eq("episode", episode).maybeSingle(),
    db.from("scope_people").select("role, character, billing_order, episodes, guest, by_hand, removed, person:people(id, tmdb_id, name, profile_path)")
      .eq("media_id", mediaId).eq("season", season).eq("episode", episode).order("billing_order", { nullsFirst: false }),
  ]);
  if (scope.error || people.error) return null;
  return {
    synced: !!scope.data,
    people: people.data.flatMap((r) => {
      const p = one<{ id: string; tmdb_id: number | null; name: string; profile_path: string | null }>(r.person);
      return p
        ? [{ personId: p.id, tmdbId: p.tmdb_id, name: p.name, profilePath: p.profile_path, role: r.role as string, character: r.character as string | null, order: r.billing_order as number | null, episodes: r.episodes as number, guest: r.guest as boolean, byHand: r.by_hand as boolean, removed: r.removed as boolean }]
        : [];
    }),
  };
}

/** Replaces TMDB's people on a season or episode with what it says now. Anyone you added or took out stays as you left them. */
export async function saveScope({ mediaId, season, episode }: Scope, people: ScopeCredit[]): Promise<Result<void>> {
  const db = getSupabase();
  if (people.length > 0) {
    const unique = [...new Map(people.map((c) => [c.tmdbId, c])).values()];
    const idOf = new Map<number, string>();
    // A long season has more people than one answer can hold.
    for (let i = 0; i < unique.length; i += 500) {
      const saved = await db
        .from("people")
        .upsert(unique.slice(i, i + 500).map((c) => ({ tmdb_id: c.tmdbId, name: c.name, profile_path: c.profilePath, updated_at: new Date().toISOString() })), { onConflict: "tmdb_id" })
        .select("id, tmdb_id");
      if (saved.error) return fail("Could not save the cast.");
      for (const p of saved.data) idOf.set(p.tmdb_id as number, p.id as string);
    }
    const gone = await db.from("scope_people").delete().eq("media_id", mediaId).eq("season", season).eq("episode", episode).eq("by_hand", false);
    if (gone.error) return fail("Could not save the cast.");
    const rows = people.flatMap((c) => {
      const personId = idOf.get(c.tmdbId);
      return personId ? [{ media_id: mediaId, season, episode, person_id: personId, role: c.role, character: c.character, billing_order: c.order, episodes: c.episodes, guest: c.guest }] : [];
    });
    const saved = await db.from("scope_people").upsert(rows, { onConflict: "media_id,season,episode,person_id,role", ignoreDuplicates: true });
    if (saved.error) {
      // The old list is gone and the new one is not in: forget it was ever looked up, so it is asked for again.
      await db.from("media_scopes").delete().eq("media_id", mediaId).eq("season", season).eq("episode", episode);
      return fail("Could not save the cast.");
    }
  }
  const mark = await db.from("media_scopes").upsert({ media_id: mediaId, season, episode, total: 0, synced_at: new Date().toISOString() }, { onConflict: "media_id,season,episode" });
  return mark.error ? fail("Could not save the cast.") : ok(undefined);
}

/** Saves the people you added to, or took out of, one season or episode. */
export async function saveScopeChanges({ mediaId, season, episode }: Scope, added: PeopleChange[], removed: PeopleChange[]): Promise<Result<void>> {
  const rows: Record<string, unknown>[] = [];
  for (const [list, out] of [[removed, true], [added, false]] as const) {
    for (const { role, pick } of list) {
      const personId = await personIdFor(pick);
      if (!personId) return fail("Could not save the cast.");
      rows.push({ media_id: mediaId, season, episode, person_id: personId, role, character: pick.character ?? null, billing_order: -1, episodes: 1, guest: false, by_hand: true, removed: out });
    }
  }
  if (rows.length === 0) return ok(undefined);
  const unique = [...new Map(rows.map((r) => [`${r.person_id}:${r.role}`, r])).values()];
  const { error } = await getSupabase().from("scope_people").upsert(unique, { onConflict: "media_id,season,episode,person_id,role" });
  return error ? fail("Could not save the cast.") : ok(undefined);
}

/** A test for the seasons and episodes these viewings covered; a whole-series viewing covers every season. */
export function coveredBy(visits: Pick<ShowVisit, "mediaId" | "season" | "episode">[]): (scope: Scope) => boolean {
  const seen = new Set(visits.map((v) => (v.season === null ? `${v.mediaId}:all` : `${v.mediaId}:${v.season}:${v.episode ?? 0}`)));
  return (s) => seen.has(`${s.mediaId}:${s.season}:${s.episode}`) || (s.episode === 0 && seen.has(`${s.mediaId}:all`));
}

/** What a show used to have saved for the whole of it, before people were kept by season and episode. */
const OLD_ROLES = ["actor", "director", "producer", "writer"];
const FROM_TMDB = "billing_order.is.null,billing_order.gte.0";

/** Shows that still have the whole show's cast saved. */
export async function showsWithOldCast(): Promise<string[]> {
  const rows = await allRows<{ media_id: string }>((from, to) => getSupabase()
    .from("media_people")
    .select("media_id, person_id, role, media:media_items!inner(category)")
    .eq("media.category", "TV Show")
    .in("role", OLD_ROLES)
    .or(FROM_TMDB)
    .order("media_id").order("person_id").order("role").range(from, to));
  return [...new Set((rows ?? []).map((r) => r.media_id))];
}

/** Takes the whole show's cast off a show whose seasons and episodes have their own. Its creators, and anyone you added, stay. */
export async function dropOldCast(mediaId: string): Promise<void> {
  await getSupabase().from("media_people").delete().eq("media_id", mediaId).in("role", OLD_ROLES).or(FROM_TMDB);
}
