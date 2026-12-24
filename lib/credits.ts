// lib/credits.ts
// Saves a title's genres and credits when it is added, and fills in the titles that have none yet.
import { addPerformer, savePeople, saveCredits } from "@/lib/adapters/supabase/credits";
import { getSupabase } from "@/lib/adapters/supabase/client";
import { services } from "@/lib/services";

/** How many titles one backfill pass handles, so opening the app never fires hundreds of requests. */
const BATCH = 8;

/** Saves the credits of a title being added (or added again), as TMDB has them now. */
export async function syncCredits(mediaId: string, kind: "Movie" | "TV Show", tmdbId: number): Promise<void> {
  const details = await services.catalog.details({ kind, tmdbId }, true);
  if (details.ok) await saveCredits(mediaId, details.value);
}

/** Fills in titles that have no credits yet; the others stay as they were saved. Quiet on failure. */
export async function backfillCredits(): Promise<void> {
  const db = getSupabase();
  const { data } = await db
    .from("media_items")
    .select("id, category, tmdb_id, last_synced_at, genres:media_genres(genre_id)")
    .in("category", ["Movie", "TV Show"])
    .not("tmdb_id", "is", null)
    .limit(400);
  const due = (data ?? [])
    .filter((row) => (row.genres as unknown[]).length === 0 || !row.last_synced_at)
    .slice(0, BATCH);
  for (const row of due) await syncCredits(row.id as string, row.category as "Movie" | "TV Show", row.tmdb_id as number);
}

export { addPerformer, savePeople };
