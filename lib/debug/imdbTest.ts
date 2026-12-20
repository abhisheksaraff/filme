// lib/debug/imdbTest.ts
// TEMPORARY: once per page load, prints in the browser console whether an IMDb rating exists for one test film.
// Search the console for "[imdb-test]". Remove this file and its two lines in Shell.tsx when done.
import { callFunction } from "@/lib/adapters/supabase/functions";
import { getSupabase } from "@/lib/adapters/supabase/client";
import { services } from "@/lib/services";

/** TMDB movie 1375156 (https://www.themoviedb.org/movie/1375156). */
const TEST_TMDB_ID = 1375156;
const TAG = "[imdb-test]";

let started = false;

export async function logImdbTest(): Promise<void> {
  if (started) return;
  started = true;
  try {
    if (!(await services.auth.hasSession())) return;

    // 1. What TMDB knows.
    const details = await services.catalog.details({ kind: "Movie", tmdbId: TEST_TMDB_ID });
    if (!details.ok) return console.log(TAG, "1. TMDB lookup failed:", details.error);
    const d = details.value;
    console.log(TAG, `1. TMDB: "${d.title}" (${d.releaseDate ?? "no date"}), IMDb id:`, d.imdbId ?? "NONE - TMDB has no IMDb link for it", "| TMDB score:", d.voteAverage ?? "none");

    // 2. What OMDb says for that id.
    if (d.imdbId) {
      const omdb = await callFunction<{ rating: number | null }>("omdb", { imdbId: d.imdbId });
      if (!omdb.ok) console.log(TAG, "2. OMDb refused:", omdb.error);
      else console.log(TAG, "2. OMDb rating:", omdb.value.rating ?? "NONE - OMDb has no rating for it (not found or not rated yet)");
    } else {
      console.log(TAG, "2. OMDb skipped: no IMDb id");
    }

    // 3. What is saved in your own database.
    const db = getSupabase();
    const saved = await db.from("media_items").select("id, imdb_id, imdb_rating, imdb_rating_at").eq("tmdb_id", TEST_TMDB_ID).maybeSingle();
    if (saved.data) {
      console.log(TAG, "3. Saved in your log:", { imdbId: saved.data.imdb_id, imdbRating: saved.data.imdb_rating, lastChecked: saved.data.imdb_rating_at });
    } else {
      const listed = await db.from("title_scores").select("imdb_id, imdb_rating, imdb_checked_at").eq("tmdb_id", TEST_TMDB_ID).eq("category", "Movie").maybeSingle();
      console.log(TAG, listed.data ? "3. Not in your log; in the scores table:" : "3. Not in your log or the scores table.", listed.data ?? "");
    }
  } catch (err) {
    console.log(TAG, "failed:", err);
  }
}
