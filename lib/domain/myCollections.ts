// lib/domain/myCollections.ts
// The rules for your own collections that need nothing from outside: what a pasted link points at, how a fresh read of a
// link is merged into the titles you already have, and the sort orders on the edit page.
import type { MyCollectionItem, MyCollectionSource, MyItemKind } from "@/lib/ports/myCollections";

/** What a pasted link points at. */
export type CollectionLink =
  | { kind: "tmdb-list"; id: number }
  | { kind: "tmdb-keyword"; id: number; media: "Movie" | "TV Show"; sortBy: string | null }
  | { kind: "imdb-list"; id: string };

/** Reads a TMDB list or keyword link, or an IMDb list link; null for anything else (a TMDB collection included). */
export function parseCollectionLink(text: string): CollectionLink | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const path = url.pathname;
  if (host === "themoviedb.org") {
    const list = path.match(/^\/list\/(\d+)/);
    if (list) return { kind: "tmdb-list", id: Number(list[1]) };
    const keyword = path.match(/^\/keyword\/(\d+)(?:-[^/]*)?(?:\/(movie|tv))?/);
    if (keyword) return { kind: "tmdb-keyword", id: Number(keyword[1]), media: keyword[2] === "tv" ? "TV Show" : "Movie", sortBy: url.searchParams.get("sort_by") };
    return null;
  }
  if (host === "imdb.com") {
    const list = path.match(/^\/list\/(ls\d{6,12})/);
    if (list) return { kind: "imdb-list", id: list[1] };
  }
  return null;
}

export const sourceOfLink = (link: CollectionLink): MyCollectionSource => link.kind;

/** One title, the same whichever list it came from. */
export const itemKey = (i: { kind: MyItemKind; tmdbId: number | null; mediaId: string | null }): string => (i.kind === "Custom" ? `id:${i.mediaId}` : `${i.kind}:${i.tmdbId}`);

/** A title as a link gives it. */
export interface ReadTitle {
  kind: "Movie" | "TV Show";
  tmdbId: number;
  title: string;
  releaseDate: string | null;
  posterPath: string | null;
}

/**
 * Brings a fresh read of a link into the titles you have. Titles already there get the link's latest name, date and poster,
 * and ones you removed stay removed. If you have not reordered the list it follows the link: new titles go where the link
 * puts them, and titles the link no longer has (or that you added yourself) keep their order after the link's. If you have
 * reordered it, your order stays and new titles go at the end.
 */
export function mergeRead(existing: readonly MyCollectionItem[], read: readonly ReadTitle[], reordered: boolean): MyCollectionItem[] {
  const rank = new Map<string, number>();
  read.forEach((t, i) => {
    const key = itemKey({ ...t, mediaId: null });
    if (!rank.has(key)) rank.set(key, i);
  });
  const fresh = new Map(read.map((t) => [itemKey({ ...t, mediaId: null }), t] as const));
  const have = new Set(existing.map(itemKey));
  const kept = existing.map((item): MyCollectionItem => {
    const key = itemKey(item);
    const t = fresh.get(key);
    return t ? { ...item, title: t.title, releaseDate: t.releaseDate, posterPath: t.posterPath ?? item.posterPath, linkRank: rank.get(key) ?? null } : { ...item, linkRank: null };
  });
  const added = [...fresh.entries()]
    .filter(([key]) => !have.has(key))
    .map(([key, t]): MyCollectionItem => ({ kind: t.kind, tmdbId: t.tmdbId, mediaId: null, title: t.title, releaseDate: t.releaseDate, posterPath: t.posterPath, linkRank: rank.get(key) ?? null, removed: false }));
  if (reordered) return [...kept, ...added];
  return linkOrder([...kept, ...added]);
}

/** The link's order: titles in the link by where it puts them, then the rest in the order they were. */
export function linkOrder(items: readonly MyCollectionItem[]): MyCollectionItem[] {
  const indexed = items.map((item, i) => ({ item, i }));
  return indexed
    .sort((a, b) => {
      const ra = a.item.linkRank;
      const rb = b.item.linkRank;
      if (ra !== null && rb !== null) return ra - rb;
      if (ra !== null) return -1;
      if (rb !== null) return 1;
      return a.i - b.i;
    })
    .map((x) => x.item);
}

export type ItemSort = "release-old" | "release-new" | "watched-old" | "watched-new" | "link";

export const ITEM_SORTS: { id: ItemSort; label: string }[] = [
  { id: "release-old", label: "Release date, oldest first" },
  { id: "release-new", label: "Release date, newest first" },
  { id: "watched-old", label: "Watched, oldest first" },
  { id: "watched-new", label: "Watched, newest first" },
  { id: "link", label: "The link's order" },
];

/**
 * Puts the titles in a sort order for good. Titles with no date (or not watched) go last whichever way, keeping their order.
 * `watchedOn` gives the day a title was last watched ("" when watched with no date), or undefined when it was never watched.
 */
export function sortItems(items: readonly MyCollectionItem[], sort: ItemSort, watchedOn: (item: MyCollectionItem) => string | undefined): MyCollectionItem[] {
  if (sort === "link") return linkOrder(items);
  const value = (item: MyCollectionItem) => (sort.startsWith("release") ? item.releaseDate || undefined : watchedOn(item) || undefined);
  const newest = sort.endsWith("new");
  return items
    .map((item, i) => ({ item, i, v: value(item) }))
    .sort((a, b) => {
      if (a.v && b.v && a.v !== b.v) return newest ? b.v.localeCompare(a.v) : a.v.localeCompare(b.v);
      if (a.v && !b.v) return -1;
      if (!a.v && b.v) return 1;
      return a.i - b.i;
    })
    .map((x) => x.item);
}

/** A TMDB picture link as the plain path TMDB uses, so any size can be shown; other links stay as they are. */
export function posterPathOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+(\/.+)$/);
  return m ? m[1] : url;
}
