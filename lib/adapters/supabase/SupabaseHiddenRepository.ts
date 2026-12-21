// lib/adapters/supabase/SupabaseHiddenRepository.ts
// Hidden titles, kept out of Home: TMDB movies and shows by their TMDB id, anything else by its id in your log.
import type { MediaCategory } from "@/lib/domain/media";
import { fail, ok } from "@/lib/ports/result";
import type { HiddenKey, HiddenRepository } from "@/lib/ports/hidden";
import { getSupabase } from "./client";

/** Deletes the rows for one title. */
function removeRows(key: HiddenKey) {
  const q = getSupabase().from("hidden_titles").delete();
  return key.tmdbId !== null ? q.eq("category", key.category).eq("tmdb_id", key.tmdbId) : q.is("tmdb_id", null).eq("media_id", key.mediaId as string);
}

export const supabaseHiddenRepository: HiddenRepository = {
  async list() {
    const { data, error } = await getSupabase().from("hidden_titles").select("category, tmdb_id, media_id, title, poster_path, hidden_at").order("hidden_at", { ascending: false });
    if (error) return fail("Could not load what you hid.");
    return ok(data.map((row) => ({
      category: row.category as MediaCategory,
      tmdbId: row.tmdb_id as number | null,
      mediaId: row.media_id as string | null,
      title: row.title as string,
      posterPath: row.poster_path as string | null,
      hiddenAt: row.hidden_at as string,
    })));
  },

  async hide(title) {
    // Cleared first and added again, so hiding twice keeps one row (the unique indexes are partial, which upsert cannot use).
    const cleared = await removeRows(title);
    if (cleared.error) return fail("Could not hide that.");
    const { error } = await getSupabase().from("hidden_titles").insert({
      category: title.category, tmdb_id: title.tmdbId, media_id: title.mediaId, title: title.title, poster_path: title.posterPath, hidden_at: new Date().toISOString(),
    });
    return error ? fail("Could not hide that.") : ok(undefined);
  },

  async restore(key) {
    const { error } = await removeRows(key);
    return error ? fail("Could not unhide that.") : ok(undefined);
  },
};
