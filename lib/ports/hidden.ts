// lib/ports/hidden.ts
import type { MediaCategory } from "@/lib/domain/media";
import type { Result } from "./result";

/**
 * A hidden title: kept out of Home until the user unhides it. A TMDB movie or show is known by its TMDB id (so it is the same
 * title whether it is in your log or not); anything else (a concert, a live event, a custom title) by its id in your log.
 */
export interface HiddenTitle {
  category: MediaCategory;
  tmdbId: number | null;
  mediaId: string | null;
  title: string;
  posterPath: string | null;
  /** When it was hidden; set by the store. */
  hiddenAt?: string;
}

export type HiddenKey = Pick<HiddenTitle, "category" | "tmdbId" | "mediaId">;

/** Whether two hidden titles are the same one. */
export function sameHidden(a: HiddenKey, b: HiddenKey): boolean {
  return a.tmdbId !== null ? a.category === b.category && a.tmdbId === b.tmdbId : b.tmdbId === null && a.mediaId === b.mediaId;
}

export interface HiddenRepository {
  list(): Promise<Result<HiddenTitle[]>>;
  hide(title: HiddenTitle): Promise<Result<void>>;
  restore(title: HiddenKey): Promise<Result<void>>;
}
