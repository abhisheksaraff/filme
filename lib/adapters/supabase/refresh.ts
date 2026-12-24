// lib/adapters/supabase/refresh.ts
// Brings a saved title or person in line with what TMDB says now, writing only what is different. A title's name, poster and cover
// are left alone, as they may be your own choice, and nothing TMDB leaves out ever empties what is saved.
import type { CatalogDetails, CatalogPerson } from "@/lib/ports/catalog";
import { getSupabase } from "./client";
import { saveCredits } from "./credits";

const one = <T>(value: unknown): T | null => ((Array.isArray(value) ? value[0] : value) as T | undefined) ?? null;
const sorted = (list: Iterable<string>) => [...new Set(list)].sort().join("\n");

/** True when the title's saved details, genres or people were out of date and have been changed. */
export async function updateTitle(mediaId: string, details: CatalogDetails): Promise<boolean> {
  const db = getSupabase();
  const [media, genres, people] = await Promise.all([
    db.from("media_items").select("imdb_id, original_title, original_language, release_date, runtime, overview, vote_average, vote_count, collection_id, collection_name, collection_checked, hidden_credits").eq("id", mediaId).maybeSingle(),
    db.from("media_genres").select("genre_id").eq("media_id", mediaId),
    db.from("media_people").select("role, character, billing_order, person:people(tmdb_id)").eq("media_id", mediaId),
  ]);
  if (media.error || !media.data || genres.error || people.error) return false;
  const saved = media.data as Record<string, unknown>;

  const now: Record<string, unknown> = {
    imdb_id: details.imdbId,
    original_title: details.originalTitle,
    original_language: details.originalLanguage,
    release_date: details.releaseDate,
    runtime: details.runtime,
    overview: details.overview,
    vote_average: details.voteAverage,
    vote_count: details.voteCount,
  };
  const changes = Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== null && String(value) !== String(saved[key] ?? "") && !(typeof value === "number" && value === Number(saved[key]))));
  if (details.category === "Movie" && details.collection !== undefined && (!saved.collection_checked || (details.collection?.id ?? null) !== saved.collection_id || (details.collection?.name ?? null) !== saved.collection_name)) {
    Object.assign(changes, { collection_id: details.collection?.id ?? null, collection_name: details.collection?.name ?? null, collection_checked: true });
  }
  let changed = false;
  if (Object.keys(changes).length > 0) changed = !(await db.from("media_items").update(changes).eq("id", mediaId)).error;

  // The people as saved, set beside the ones that would be saved now; those you added or took out are not TMDB's to change.
  const mine = new Set((saved.hidden_credits as string[] | null) ?? []);
  const have: string[] = [];
  const show = details.category === "TV Show";
  for (const row of people.data) {
    const id = one<{ tmdb_id: number | null }>(row.person)?.tmdb_id ?? null;
    if (row.billing_order === -1) {
      if (id !== null) mine.add(`${id}:${row.role}`);
    } else if (id !== null && (!show || row.role === "creator")) have.push(`${id}:${row.role}|${row.character ?? ""}|${row.billing_order ?? ""}`);
  }
  const want = [...new Map(details.credits.filter((c) => (!show || c.role === "creator") && !mine.has(`${c.tmdbId}:${c.role}`)).map((c) => [`${c.tmdbId}:${c.role}`, c])).values()]
    .map((c) => `${c.tmdbId}:${c.role}|${c.character ?? ""}|${c.order ?? ""}`);
  const others = have.filter((h) => !mine.has(h.split("|", 1)[0]));
  const peopleDiffer = want.length > 0 && sorted(want) !== sorted(others);
  const genresDiffer = details.genreList.length > 0 && sorted(details.genreList.map((g) => String(g.id))) !== sorted(genres.data.map((g) => String(g.genre_id)));
  if (peopleDiffer || genresDiffer) {
    // Only what differs is handed over; an empty list is left as it is.
    const res = await saveCredits(mediaId, { category: details.category, genreList: genresDiffer ? details.genreList : [], credits: peopleDiffer ? details.credits.filter((c) => !mine.has(`${c.tmdbId}:${c.role}`)) : [] });
    changed = changed || res.ok;
  }
  return changed;
}

/** True when a saved person's name or photo was out of date and has been changed. */
export async function updatePerson(id: string, person: CatalogPerson): Promise<boolean> {
  const db = getSupabase();
  const saved = await db.from("people").select("name, profile_path").eq("id", id).maybeSingle();
  if (saved.error || !saved.data) return false;
  const changes: Record<string, string> = {};
  if (person.name && person.name !== saved.data.name) changes.name = person.name;
  if (person.profilePath && person.profilePath !== saved.data.profile_path) changes.profile_path = person.profilePath;
  if (Object.keys(changes).length === 0) return false;
  return !(await db.from("people").update({ ...changes, updated_at: new Date().toISOString() }).eq("id", id)).error;
}
