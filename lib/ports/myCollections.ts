// lib/ports/myCollections.ts
// Your own collections: made by hand or read from a link or file. In the app each one goes by a negative id (-5 for row 5),
// so everything that already works for TMDB collections (whose ids are positive) works for these too.
import type { Result } from "./result";

export type MyCollectionSource = "own" | "tmdb-list" | "tmdb-keyword" | "imdb-list" | "imdb-file";
export type MyItemKind = "Movie" | "TV Show" | "Custom";

export interface MyCollectionItem {
  kind: MyItemKind;
  /** Null only for custom titles. */
  tmdbId: number | null;
  /** Only for custom titles. */
  mediaId: string | null;
  title: string;
  releaseDate: string | null;
  posterPath: string | null;
  /** Where the link puts it, from the last read; null when it is not in the link. */
  linkRank: number | null;
  /** Taken out by you; kept so a refresh does not bring it back. */
  removed: boolean;
  /** For searching: its genres, main cast, and directors or creators, once filled in (detailsAt set). */
  genres?: string[];
  cast?: string[];
  crew?: string[];
  detailsAt?: string | null;
}

/** What a title is like, for searching a collection. */
export interface ItemDetails {
  genres: string[];
  cast: string[];
  crew: string[];
}

export interface MyCollection {
  /** Negative. */
  id: number;
  name: string;
  overview: string | null;
  source: MyCollectionSource;
  link: string | null;
  reordered: boolean;
  position: number;
  refreshedAt: string | null;
  /** In your order, removed ones included. */
  items: MyCollectionItem[];
}

export type MyCollectionDraft = Omit<MyCollection, "id" | "position"> & { id: number | null };

/** A custom title in your log, for adding to a collection. */
export interface CustomHit {
  mediaId: string;
  title: string;
  category: string;
  releaseDate: string | null;
  posterPath: string | null;
}

export interface MyCollectionRepository {
  /** Every collection of yours with its titles, in your order. */
  list(): Promise<Result<MyCollection[]>>;
  get(id: number): Promise<Result<MyCollection>>;
  /** Creates (id null) or replaces one, titles included; returns its id. */
  save(draft: MyCollectionDraft): Promise<Result<number>>;
  /** Puts your collections in this order. */
  reorder(ids: number[]): Promise<Result<void>>;
  remove(id: number): Promise<Result<void>>;
  /** Custom titles in your log whose name contains the text. */
  searchCustom(query: string, limit: number): Promise<Result<CustomHit[]>>;
  /** Keeps what a collection's titles are like, matched by kind and id; the rest of each row stays as it is. */
  saveDetails(collectionId: number, details: { kind: MyItemKind; tmdbId: number | null; mediaId: string | null; details: ItemDetails }[]): Promise<Result<void>>;
  /** What your log already knows about custom titles: their genres, cast, and directors or creators. */
  loggedDetails(mediaIds: string[]): Promise<Result<Map<string, ItemDetails>>>;
  /** The collections with at least one title watched. */
  started(): Promise<Result<{ collectionId: number; name: string }[]>>;
}
