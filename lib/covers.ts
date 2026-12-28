// lib/covers.ts
// Applies the poster and cover chosen in an entry form to its title; a picture of your own replaces an earlier one.
import type { CoverChoice } from "@/components/PosterChooser";
import { services } from "@/lib/services";

/** Says which of them could not be saved, or null when all went well. */
export async function applyCovers(mediaId: string, poster: CoverChoice, cover: CoverChoice): Promise<string | null> {
  const failed: string[] = [];
  for (const [choice, kind, word] of [[poster, "poster", "poster"], [cover, "backdrop", "cover"]] as const) {
    if (!choice) continue;
    if (choice.kind === "tmdb") {
      const res = await services.images.useTmdbCover(mediaId, kind, choice.path);
      if (!res.ok) failed.push(word);
      continue;
    }
    const added = await services.images.add({ mediaId }, kind, choice.blob, null);
    const set = added.ok ? await services.images.setDefault({ mediaId }, added.value.id) : added;
    if (!set.ok) failed.push(word);
  }
  return failed.length > 0 ? `Saved, but the ${failed.join(" and ")} could not be added.` : null;
}
