// lib/domain/listFilter.ts
// The filter of Watched, the Watchlist, the Map and the Calendar: what can be chosen, and which items pass.
import { z } from "zod";
import { limitsOf } from "./dateRange";
import { LIST_SORTS, type ListSort } from "./listSort";
import { VENUE_TYPES, venueTypeLabel } from "./venueTypes";

export type FilterPage = "watched" | "watchlist" | "map" | "calendar";

export const listFilterSchema = z.object({
  /** Kinds of thing: a category, "Completed" for completion cards or "Collection". None means all, here and below. */
  types: z.array(z.string()).catch([]),
  /** Kinds of place, by their ids. */
  places: z.array(z.string()).catch([]),
  /** Only titles that are out, or only ones that are not yet. */
  release: z.enum(["any", "out", "soon"]).catch("any"),
  /** The lowest score; 0 is any. */
  rating: z.number().min(0).max(10).catch(0),
  /** Null is all dates; `from` and `to` (YYYY-MM-DD, or "" for no limit) are only for a custom range. */
  range: z.enum(["week", "month", "half", "year", "custom"]).nullable().catch(null),
  from: z.string().catch(""),
  to: z.string().catch(""),
  sort: z.enum(["new", "old", "high", "low", "release-new", "release-old"]).catch("new"),
  // Dates saved before there were ranges are a custom one.
}).transform((f) => (f.range === null && (f.from || f.to) ? { ...f, range: "custom" as const } : f));
export type ListFilter = z.infer<typeof listFilterSchema>;

export const EMPTY_FILTER: ListFilter = { types: [], places: [], release: "any", rating: 0, range: null, from: "", to: "", sort: "new" };

export interface Option {
  id: string;
  label: string;
}

const WATCHED_TYPES: Option[] = [
  { id: "Movie", label: "Movies" },
  { id: "TV Show", label: "TV shows" },
  { id: "Concert", label: "Concerts" },
  { id: "Live Event", label: "Live events" },
];

export const TYPE_OPTIONS: Record<FilterPage, Option[]> = {
  watched: [...WATCHED_TYPES, { id: "Completed", label: "Completed" }],
  watchlist: [WATCHED_TYPES[0], WATCHED_TYPES[1], { id: "Collection", label: "Collections" }],
  map: WATCHED_TYPES,
  calendar: WATCHED_TYPES,
};

export const RELEASE_OPTIONS: Option[] = [
  { id: "out", label: "Released" },
  { id: "soon", label: "Coming soon" },
];

/** The kinds of place to offer: the ones you have been to, and any already chosen, in the order a new entry lists them. */
export function placeOptions(used: Iterable<string | null | undefined>, chosen: readonly string[]): Option[] {
  const have = new Set([...used, ...chosen]);
  return VENUE_TYPES.filter((t) => have.has(t.id)).map((t) => ({ id: t.id, label: venueTypeLabel(t.id) }));
}

/** The orders of a page, with its usual one marked. Watched goes by the day watched, the Watchlist by when it was added. */
export function sortOptions(page: FilterPage): { id: ListSort; label: string }[] {
  const own: Partial<Record<ListSort, string>> = page === "watched" ? { new: "Newest watched", old: "Oldest watched" } : {};
  return LIST_SORTS.map(({ id, label }) => ({ id, label: `${own[id] ?? label}${id === EMPTY_FILTER.sort ? " (default)" : ""}` }));
}

export interface Filterable {
  type: string;
  place?: string | null;
  /** The day the date limits look at: a full date, or a month or year alone. */
  date?: string | null;
  released?: string | null;
  score?: number | null;
}

/** Whether an item passes. `today` is YYYY-MM-DD. */
export function passes(filter: ListFilter, item: Filterable, today: string): boolean {
  if (filter.types.length > 0 && !filter.types.includes(item.type)) return false;
  if (filter.places.length > 0 && !(item.place && filter.places.includes(item.place))) return false;
  if (filter.release !== "any" && !(item.released && (item.released <= today) === (filter.release === "out"))) return false;
  if (filter.rating > 0 && (item.score ?? 0) < filter.rating) return false;
  const { from, to } = limitsOf(filter, today);
  if (from || to) {
    if (!item.date) return false;
    // A month or a year alone passes when any day of it does.
    if (from && item.date + "-12-31".slice(item.date.length - 4) < from) return false;
    if (to && item.date + "-01-01".slice(item.date.length - 4) > to) return false;
  }
  return true;
}
