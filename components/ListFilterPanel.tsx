// components/ListFilterPanel.tsx
// The filter of Watched, the Watchlist, the Map and the Calendar: a floating panel of drop-downs whose choices open underneath as
// pills. Every field can be put back by itself, and everything at once with Clear all. The button that opens it is grey, and
// black only while the panel is open.
"use client";

import { useState } from "react";
import DateRangePick from "@/components/ui/DateRangePick";
import DropPills, { Field } from "@/components/ui/DropPills";
import PickSelect from "@/components/ui/PickSelect";
import RatingSlider from "@/components/ui/RatingSlider";
import { EMPTY_FILTER, placeOptions, RELEASE_OPTIONS, sortOptions, TYPE_OPTIONS, type FilterPage, type ListFilter } from "@/lib/domain/listFilter";
import type { ListSort } from "@/lib/domain/listSort";

const LABEL = "px-1 text-xs text-neutral-500";

type Drop = "types" | "places" | "release" | "dates";

interface Props {
  page: FilterPage;
  filter: ListFilter;
  onChange: (next: ListFilter) => void;
  /** How many items pass, of how many. */
  shown: number;
  total: number;
  /** The kinds of place in the whole list; the Watchlist has none. */
  places?: Iterable<string | null | undefined>;
  /** Where it sits and how tall it may grow; longer, it scrolls by itself. */
  className?: string;
}

export default function ListFilterPanel({ page, filter, onChange, shown, total, places, className = "" }: Props) {
  const [open, setOpen] = useState<Drop | null>(null);
  const set = (part: Partial<ListFilter>) => onChange({ ...filter, ...part });
  const toggle = (which: Drop) => () => setOpen((now) => (now === which ? null : which));
  const dates = page === "watchlist" ? "Released" : page === "calendar" ? null : "Watched";
  const sorts = page === "watched" || page === "watchlist";

  return (
    <div data-filter-part className={`absolute flex flex-col gap-3 overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 text-sm shadow-[0_14px_36px_-8px_rgba(0,0,0,0.4),0_2px_8px_rgba(0,0,0,0.12)] dark:bg-neutral-900 ${className}`}>
      <DropPills label="Type" options={TYPE_OPTIONS[page]} chosen={filter.types} onChange={(types) => set({ types })} open={open === "types"} onToggle={toggle("types")} />
      {places && <DropPills label="Location" options={placeOptions(places, filter.places)} chosen={filter.places} onChange={(ids) => set({ places: ids })} open={open === "places"} onToggle={toggle("places")} />}
      {page === "watchlist" && (
        <DropPills label="Release" single options={RELEASE_OPTIONS} chosen={filter.release === "any" ? [] : [filter.release]} open={open === "release"} onToggle={toggle("release")}
          onChange={([id]) => set({ release: id === "out" || id === "soon" ? id : "any" })} />
      )}
      {dates && <DateRangePick what={dates} value={{ range: filter.range, from: filter.from, to: filter.to }} onChange={set} open={open === "dates"} onToggle={toggle("dates")} />}
      <Field label="IMDb rating at least">
        <RatingSlider label="IMDb rating at least" value={filter.rating > 0 ? filter.rating : null} onChange={(rating) => set({ rating: rating ?? 0 })} />
      </Field>
      {sorts && (
        <Field label="Sort by">
          <PickSelect label="Sort by" clearable idle={EMPTY_FILTER.sort} value={filter.sort} onChange={(sort) => set({ sort: sort as ListSort })} options={sortOptions(page).map((s) => ({ value: s.id, label: s.label }))} />
        </Field>
      )}
      <div className="flex items-center justify-between gap-3 pt-1">
        <span className={LABEL} aria-live="polite">Showing {shown.toLocaleString("en")} of {total.toLocaleString("en")}</span>
        {/* The Map's order is chosen in a place's pop-up, not here, so it stays. */}
        <button type="button" onClick={() => onChange(sorts ? EMPTY_FILTER : { ...EMPTY_FILTER, sort: filter.sort })} className="shrink-0 rounded-full bg-neutral-100 px-4 py-1.5 dark:bg-neutral-800">Clear all</button>
      </div>
    </div>
  );
}

/** Its place under a page's title: the full width on a phone, a column at the right on anything wider, and never behind the bottom bar. */
export const PANEL = "inset-x-0 top-0 max-h-[calc(100dvh_-_max(0.75rem,env(safe-area-inset-top))_-_10.5rem)] md:left-auto md:w-96";
