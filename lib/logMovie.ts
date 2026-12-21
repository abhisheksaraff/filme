// lib/logMovie.ts
// One viewing of a single title in one tap, from the + menu: dated today, or with no date for something watched long ago.
// A TMDB movie is saved with its TMDB details (and added to your log the first time); anything else is a title already in
// your log (a concert, a live event, a custom title) and the viewing goes on it. Shows are logged by lib/logShow.ts.
import { mediaFromCatalog } from "@/components/entryDraft";
import { syncCredits } from "@/lib/credits";
import { logEntrySchema } from "@/lib/domain/entry";
import type { MediaCategory } from "@/lib/domain/media";
import { fail, ok, type Result } from "@/lib/ports/result";
import { services } from "@/lib/services";
import { toast } from "@/lib/toast";

const BLANK = {
  season: null, episode: null, episodeTitle: null, location: null, address: null, auditorium: null, time: null,
  seats: [], totalTickets: null, primaryFormat: null, addons: [], rating: null, notes: null,
};

/** Saves one viewing of a TMDB movie, dated `date` or undated when null; returns its id in your log. */
export async function logMovieNow(tmdbId: number, date: string | null): Promise<Result<string>> {
  const found = await services.catalog.details({ tmdbId, kind: "Movie" });
  if (!found.ok) return fail(found.error);
  const draft = logEntrySchema.safeParse({ ...BLANK, category: "Movie", title: found.value.title, date, media: mediaFromCatalog(found.value) });
  if (!draft.success) return fail("Those details are not valid.");
  const saved = await services.log.saveEntry(draft.data, []);
  if (!saved.ok) return fail(saved.error);
  if (saved.value.clearedWatchlist) toast("Removed from watchlist");
  // Genres, cast and crew are filled in afterwards; the viewing itself is already safe.
  void syncCredits(saved.value.mediaId, "Movie", tmdbId);
  return ok(saved.value.mediaId);
}

/** Saves one viewing of a title already in your log that is not on TMDB; returns its id. */
export async function logOwnNow(title: { mediaId: string; category: MediaCategory; title: string }, date: string | null): Promise<Result<string>> {
  const draft = logEntrySchema.safeParse({ ...BLANK, category: title.category, title: title.title, date, media: null, mediaId: title.mediaId });
  if (!draft.success) return fail("Those details are not valid.");
  const saved = await services.log.saveEntry(draft.data, []);
  return saved.ok ? ok(saved.value.mediaId) : fail(saved.error);
}
