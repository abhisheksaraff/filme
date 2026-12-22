// lib/domain/listSort.ts
// The one set of orders for Watched, the Watchlist and a location's viewings, so they read the same everywhere.

export type ListSort = "new" | "old" | "high" | "low" | "release-new" | "release-old";

export const LIST_SORTS: { id: ListSort; label: string }[] = [
  { id: "new", label: "Newest added" },
  { id: "old", label: "Oldest added" },
  { id: "high", label: "Highest rated" },
  { id: "low", label: "Lowest rated" },
  { id: "release-new", label: "Release date, newest" },
  { id: "release-old", label: "Release date, oldest" },
];

interface Getters<T> {
  /** When it was watched, or added to the Watchlist: anything that sorts as text, oldest first. Null when unknown. */
  date: (item: T, index: number) => string | null;
  /** The time of that day as "19:30", or null. Within a day the items with a time come first, whichever way round the list runs. */
  time?: (item: T) => string | null;
  /** The score shown for it, or null. */
  score: (item: T) => number | null;
  /** When it came out (a year or a full date), or null. */
  release: (item: T) => string | null;
}

/**
 * Orders a list. Whatever is missing (no date, no score, no release date) always goes last, whichever way round the list runs,
 * and ties keep the order they came in.
 */
export function sortList<T>(list: T[], sort: ListSort, get: Getters<T>): T[] {
  const dir = sort === "old" || sort === "low" || sort === "release-old" ? 1 : -1;
  const byDay = sort === "new" || sort === "old";
  const key = (item: T, index: number): string | number | null =>
    sort === "high" || sort === "low" ? get.score(item) : sort === "release-new" || sort === "release-old" ? get.release(item) : get.date(item, index);
  return list
    .map((item, index) => ({ item, index, k: key(item, index), t: byDay ? get.time?.(item) || null : null }))
    .sort((a, b) => {
      if (a.k === null || b.k === null) return Number(a.k === null) - Number(b.k === null) || a.index - b.index;
      const c = typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : String(a.k).localeCompare(String(b.k));
      if (c !== 0) return c * dir;
      if (a.t === null || b.t === null) return Number(a.t === null) - Number(b.t === null) || a.index - b.index;
      return a.t.localeCompare(b.t) * dir || a.index - b.index;
    })
    .map((x) => x.item);
}
