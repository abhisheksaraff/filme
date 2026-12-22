// components/ListFilterPanel.tsx
// The filter of Watched, the Watchlist, the Map and the Calendar: a floating panel of drop-downs whose choices open underneath as
// pills. Every field can be put back by itself, and everything at once with Clear all. The button that opens it is grey, and
// black only while the panel is open.
"use client";

import { useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import DateField from "@/components/ui/DateField";
import PickSelect from "@/components/ui/PickSelect";
import RatingSlider from "@/components/ui/RatingSlider";
import { EMPTY_FILTER, placeOptions, RELEASE_OPTIONS, sortOptions, TYPE_OPTIONS, type FilterPage, type ListFilter, type Option } from "@/lib/domain/listFilter";
import type { ListSort } from "@/lib/domain/listSort";

const LABEL = "px-1 text-xs text-neutral-500";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-1"><span className={LABEL}>{label}</span>{children}</div>;
}

interface DropProps {
  label: string;
  options: Option[];
  chosen: string[];
  onChange: (ids: string[]) => void;
  /** Only one can be chosen at a time. */
  single?: boolean;
  open: boolean;
  onToggle: () => void;
}

/** A drop-down that is grey on All and black once something is chosen, with its choices underneath while it is open. */
function DropPills({ label, options, chosen, onChange, single = false, open, onToggle }: DropProps) {
  const on = chosen.length > 0;
  const tap = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : single ? [id] : [...chosen, id]);
  return (
    <div className="flex flex-col gap-2">
      <Field label={label}>
        <div className="flex min-w-0 items-center gap-1">
          <button type="button" aria-expanded={open} aria-label={label} onClick={onToggle}
            className={`flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-full px-4 ${on ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`}>
            <span className="truncate">{on ? options.filter((o) => chosen.includes(o.id)).map((o) => o.label).join(", ") : "All"}</span>
            <span className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`}><Icon name="chevronDown" size={16} /></span>
          </button>
          {on && (
            <button type="button" aria-label={`Clear ${label}`} onClick={() => onChange([])} className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-500/15 text-neutral-500 before:absolute before:-inset-1.5 before:content-['']">
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      </Field>
      {open && (
        <div className="flex flex-wrap gap-2">
          {[null, ...options].map((option) => {
            const picked = option === null ? !on : chosen.includes(option.id);
            return (
              <button key={option?.id ?? "all"} type="button" aria-pressed={picked} onClick={() => (option === null ? onChange([]) : tap(option.id))}
                className={`rounded-full px-3 py-1 ${picked ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`}>
                {option?.label ?? "All"}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** In half a row a date only just fits beside its x, so its box has less room around it, and on a computer smaller text and no calendar icon (the whole box opens the calendar). */
const DATES = "grid grid-cols-2 gap-2 [&_input]:!pl-3 [&_input]:!pr-2 [&_input+span]:!left-3 [@media(pointer:fine)]:[&_input]:!text-sm " +
  "[&_input::-webkit-calendar-picker-indicator]:absolute [&_input::-webkit-calendar-picker-indicator]:inset-0 [&_input::-webkit-calendar-picker-indicator]:h-full [&_input::-webkit-calendar-picker-indicator]:w-full [&_input::-webkit-calendar-picker-indicator]:cursor-pointer [&_input::-webkit-calendar-picker-indicator]:opacity-0";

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
  const [open, setOpen] = useState<"types" | "places" | "release" | null>(null);
  const set = (part: Partial<ListFilter>) => onChange({ ...filter, ...part });
  const toggle = (which: "types" | "places" | "release") => () => setOpen((now) => (now === which ? null : which));
  const dates = page === "watchlist" ? "Released" : page === "calendar" ? null : "Watched";
  const sorts = page === "watched" || page === "watchlist";

  return (
    <div className={`absolute flex flex-col gap-3 overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 text-sm shadow-[0_14px_36px_-8px_rgba(0,0,0,0.4),0_2px_8px_rgba(0,0,0,0.12)] dark:bg-neutral-900 ${className}`}>
      <DropPills label="Type" options={TYPE_OPTIONS[page]} chosen={filter.types} onChange={(types) => set({ types })} open={open === "types"} onToggle={toggle("types")} />
      {places && <DropPills label="Location" options={placeOptions(places, filter.places)} chosen={filter.places} onChange={(ids) => set({ places: ids })} open={open === "places"} onToggle={toggle("places")} />}
      {page === "watchlist" && (
        <DropPills label="Release" single options={RELEASE_OPTIONS} chosen={filter.release === "any" ? [] : [filter.release]} open={open === "release"} onToggle={toggle("release")}
          onChange={([id]) => set({ release: id === "out" || id === "soon" ? id : "any" })} />
      )}
      {dates && (
        <div className={DATES}>
          <Field label={`${dates} from`}><DateField value={filter.from} onChange={(from) => set({ from })} label={`${dates} from`} hint="yearAgo" /></Field>
          <Field label={`${dates} to`}><DateField value={filter.to} onChange={(to) => set({ to })} label={`${dates} to`} /></Field>
        </div>
      )}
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

/** Lies over the rest of the page while the panel is open, so a tap anywhere outside closes it. */
export function FilterShade({ onClose, className = "z-[45]" }: { onClose: () => void; className?: string }) {
  return <button type="button" aria-label="Close filter" onClick={onClose} className={`fixed inset-0 cursor-default ${className}`} />;
}
