// lib/entryMemory.ts
// Keeps a half-filled New entry form while the app stays open, so leaving the page to check something does not lose it.
// It lives in memory only: saving, "Clear all" or closing the app empties it.
import type { EntryDraft } from "@/components/entryDraft";
import type { CoverChoice } from "@/components/PosterChooser";
import type { CatalogDetails } from "@/lib/ports/catalog";

export interface EntryMemory {
  draft: EntryDraft;
  match: CatalogDetails | null;
  poster: CoverChoice;
  backdrop: CoverChoice;
  images: string[];
  photos: { blob: Blob; url: string }[];
  /** The title in your log this entry was started from, when it is not on TMDB, with the name and type it had then. */
  own?: { mediaId: string; title: string; category: string } | null;
}

let saved: EntryMemory | null = null;

export const recallEntry = (): EntryMemory | null => saved;
export const rememberEntry = (next: EntryMemory): void => {
  saved = next;
};
export const forgetEntry = (): void => {
  saved = null;
};
