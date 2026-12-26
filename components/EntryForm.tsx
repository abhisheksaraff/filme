// components/EntryForm.tsx
// Editable fields for one viewing. The parent owns the draft; this only edits it.
"use client";

import RatingSlider from "@/components/ui/RatingSlider";
import { AREA, FIELD_SM_FULL } from "@/components/ui/fields";
import { useEffect, useRef, useState } from "react";
import { FORMAT_ADDONS, PRIMARY_FORMATS, type FormatAddon, type PrimaryFormat } from "@/lib/domain/formats";
import { MEDIA_CATEGORIES, type MediaCategory } from "@/lib/domain/media";
import { useShowData } from "@/hooks/useShowData";
import type { GeoPoint, PlaceHit } from "@/lib/ports/geo";
import { services } from "@/lib/services";
import { defaultVenueType, normalizeVenueType, venueIcon, venueTypeLabel, VENUE_TYPES, type VenueType } from "@/lib/domain/venueTypes";
import Icon from "./Icon";
import PeopleInput from "./PeopleInput";
import TagInput from "./TagInput";
import { parseSeatTag, rolesFor, ROLE_LABEL, seatLabel, type DraftSeat, type EntryDraft } from "./entryDraft";
import DateField from "@/components/ui/DateField";
import Labeled from "@/components/ui/Labeled";
import SuggestionList, { SUGGESTION_NOTE, SuggestionItem } from "@/components/ui/SuggestionList";
import { tidyScreen } from "@/lib/domain/ticketText";
import { yearChoices } from "@/lib/domain/years";

const field = FIELD_SM_FULL;

interface Props {
  draft: EntryDraft;
  onChange: (next: EntryDraft) => void;
  /** Called after the user changes the title or type, so the parent can search TMDB. */
  onUserEdit?: (field: "title" | "category", next: EntryDraft) => void;
  /** Shown under the title box, such as a list of matching TMDB titles. */
  titleExtra?: React.ReactNode;
  /** Hides the type and title, for editing a viewing of a title that is already saved. */
  lockTitle?: boolean;
  /** Hides Season, Episode and the episode's name, for a completion card whose scope is fixed. */
  hideScope?: boolean;
  /** A round button kept at the right of the type choices, such as ticket upload. */
  typeAction?: React.ReactNode;
  /** One more choice after the types, such as Collection on the new entry page. */
  extraType?: React.ReactNode;
  disabled?: boolean;
  /** The matched show on TMDB; when set, Season and Episode become lists of its real seasons and episodes. */
  showTmdbId?: number | null;
  /** How many times a ticket has filled the form in, so the extra details open to show what it found. */
  scans?: number;
  /** The TMDB title this entry is linked to; shown as a read-only id with a chip whose x unlinks it. */
  link?: { tmdbId: number; label: string; onClear: () => void } | null;
}

// Shown A–Z; the lists in formats.ts stay in their own order.
const byName = (a: string, b: string) => a.localeCompare(b);
const FORMATS_SORTED = [...PRIMARY_FORMATS].sort(byName);
const ADDONS_SORTED = [...FORMAT_ADDONS].sort(byName);

interface VenueSuggestion {
  key: string;
  name: string;
  address: string;
  own: boolean;
  /** The kind of place, for own venues: what it was the last time it was used. */
  type: string | null;
  /** The day it was last used, for own venues. */
  lastOn: string | null;
  /** The exact position, for places from the map services. */
  spot: GeoPoint | null;
}

/** The list under the venue or address box. */
interface Suggestions {
  field: "location" | "address";
  /** What was typed when the search ran, so "See more" looks for the same thing. */
  text: string;
  items: VenueSuggestion[];
  loading: boolean;
  /** The backup service has not been asked yet, so "See more" is offered. */
  more: boolean;
  /** Said at the bottom when a search came back with nothing. */
  note: string | null;
}

const keyOf = (v: { name: string; address: string }) => `${v.name}|${v.address}`.toLowerCase();

/** Places from a map service as suggestions, leaving out any already listed. */
function fromMap(places: PlaceHit[], listed: VenueSuggestion[], prefix: string): VenueSuggestion[] {
  const seen = new Set(listed.map(keyOf));
  return places
    .filter((p) => !seen.has(keyOf(p)))
    .map((p, i) => ({
      key: `${prefix}-${i}`, name: p.name, address: p.address, own: false, type: null, lastOn: null,
      spot: { latitude: p.latitude, longitude: p.longitude, city: p.city, country: p.country },
    }));
}

/** The backup service's places that are not listed yet, and what to say when there are none. */
async function findMore(query: string, listed: VenueSuggestion[]): Promise<Pick<Suggestions, "items" | "more" | "note">> {
  const res = await services.geo.searchMore(query);
  const found = res.ok ? fromMap(res.value, listed, "more") : [];
  const none = listed.length > 0 ? "No more places found." : "No places found.";
  return { items: [...listed, ...found], more: false, note: !res.ok ? res.error : found.length === 0 ? none : null };
}

/** Past venues first (matching name or address, the most recently visited first), then places from the map service; the backup service is asked when that has none. */
async function findVenues(query: string): Promise<Pick<Suggestions, "items" | "more" | "note">> {
  const [own, places] = await Promise.all([services.browse.searchVenues(query), services.geo.search(query)]);
  const mine: VenueSuggestion[] = own.ok ? own.value.map((v) => ({ key: `own-${v.id}`, name: v.name, address: v.address ?? "", own: true, type: v.lastType ?? v.type, lastOn: v.lastWatchedOn, spot: null })) : [];
  if (!places.ok || places.value.length === 0) return findMore(query, mine);
  return { items: [...mine, ...fromMap(places.value, mine, "map")], more: true, note: null };
}

export default function EntryForm({ draft, onChange, onUserEdit, titleExtra, lockTitle, hideScope, typeAction, extraType, disabled, showTmdbId = null, scans = 0, link = null }: Props) {
  const show = useShowData(showTmdbId, showTmdbId !== null);
  const seasonList = show?.seasons ?? [];
  const episodeList = seasonList.find((x) => String(x.season) === draft.season)?.episodes ?? [];
  // How much of the date is known: the whole day, the month, only the year, or nothing.
  const [when, setWhen] = useState<"day" | "month" | "year" | "none">(() => (draft.date.length === 7 ? "month" : draft.date.length === 4 ? "year" : "day"));
  const shownWhen = draft.date ? (draft.date.length === 7 ? "month" : draft.date.length === 4 ? "year" : "day") : when;
  const set = <K extends keyof EntryDraft>(key: K, value: EntryDraft[K]) => onChange({ ...draft, [key]: value });
  // Rarely used fields stay tucked away unless they hold something. They open by themselves when a scan fills one in: as soon as
  // the first of them holds something, and again after every later scan.
  const holds = !!(draft.auditorium || draft.totalTickets || draft.notes || draft.seats.length || draft.addons.length);
  const [more, setMore] = useState(holds);
  const [seen, setSeen] = useState({ holds, scans });
  if (seen.holds !== holds || seen.scans !== scans) {
    setSeen({ holds, scans });
    if (holds && !more) setMore(true);
  }
  const [suggest, setSuggest] = useState<Suggestions | null>(null);
  const [typed, setTyped] = useState<{ field: "location" | "address"; text: string } | null>(null);
  // Counts searches, so an answer that arrives after the list was closed or a newer search began is ignored.
  const searchNo = useRef(0);
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  });

  // Suggestions follow the venue or address box a moment after typing stops.
  useEffect(() => {
    if (!typed) return;
    const no = ++searchNo.current;
    const { field, text } = typed;
    const timer = setTimeout(async () => {
      if (text.trim().length < 2) return setSuggest(null);
      setSuggest({ field, text, items: [], loading: true, more: false, note: null });
      const found = await findVenues(text);
      if (searchNo.current === no) setSuggest({ field, text, ...found, loading: false });
    }, 600);
    return () => clearTimeout(timer);
  }, [typed]);

  // The list stays open while you move between the venue and address boxes or tap a suggestion; a tap anywhere else closes it.
  const listOpen = suggest !== null;
  useEffect(() => {
    if (!listOpen) return;
    const away = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-venue-suggest]")) return;
      searchNo.current++;
      setSuggest(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [listOpen]);

  function typeVenue(field: "location" | "address", text: string) {
    setTyped({ field, text });
    // An address changed by hand is no longer the one whose position was picked.
    onChange({ ...draft, [field]: text, spot: field === "address" ? null : draft.spot });
  }

  function closeSuggestions() {
    searchNo.current++;
    setTyped(null);
    setSuggest(null);
  }

  /** Adds the backup service's places under the ones already listed. */
  async function seeMore() {
    if (!suggest) return;
    const no = ++searchNo.current;
    setTyped(null);
    setSuggest({ ...suggest, loading: true, more: false });
    const found = await findMore(suggest.text, suggest.items);
    if (searchNo.current === no) setSuggest({ ...suggest, ...found, loading: false });
  }

  /** Picking a suggestion fills the name and the address together. */
  function chooseVenue(item: VenueSuggestion) {
    const fromAddress = suggest?.field === "address";
    closeSuggestions();
    // The position belongs to the address, so it only comes along when the address does.
    const spot = item.address ? item.spot : draft.spot;
    if (fromAddress) {
      // Choosing from the address box fills only the address; the name you typed stays, and is only filled when it was empty.
      onChange({
        ...draft,
        location: draft.location.trim() ? draft.location : item.name,
        address: item.address || draft.address,
        spot,
        venueType: draft.venueType ?? (item.own ? normalizeVenueType(item.type) : null),
      });
      return;
    }
    // Choosing from the venue box fills the name and the address together; an own venue brings back the kind of place it was last used as.
    onChange({ ...draft, location: item.name, address: item.address || draft.address, spot, venueType: item.own ? normalizeVenueType(item.type) : draft.venueType });
  }

  /** "Home" with no address reuses the last home's name and address. */
  async function typeScreen(text: string) {
    set("auditorium", text);
    if (text.trim().toLowerCase() !== "home" || latest.current.address.trim()) return;
    const home = await services.browse.lastHome();
    if (!home.ok || !home.value) return;
    const now = latest.current;
    if (now.address.trim() || now.auditorium.trim().toLowerCase() !== "home") return;
    onChange({ ...now, location: now.location.trim() || home.value.name, address: home.value.address ?? "", spot: null });
  }

  /** Enter keeps exactly what was typed (it may be a name no map knows, like "Home") and never submits the form. */
  function keepAsTyped(e: React.KeyboardEvent) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    closeSuggestions();
  }

  const [typeMenu, setTypeMenu] = useState(false);
  // Until a kind is picked, it follows the name (Home is a home) and the kind of thing being logged.
  const autoType: VenueType = draft.location.trim().toLowerCase() === "home" ? "home" : defaultVenueType(draft.category);
  const shownType = draft.venueType ?? autoType;

  const suggestionList = (fieldName: "location" | "address") =>
    suggest?.field === fieldName ? (
      <SuggestionList data-venue-suggest scroll aria-busy={suggest.loading}>
        {suggest.items.map((item) => (
          <SuggestionItem key={item.key}>
            <button type="button" onClick={() => chooseVenue(item)} className="press flex w-full items-center gap-3 px-3 py-2 text-left text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950">
                <Icon name={item.own ? venueIcon(item.type) : "map"} size={15} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{item.name}</span>
                {item.address && <span className={`line-clamp-2 ${SUGGESTION_NOTE}`}>{item.address}</span>}
                {item.lastOn && <span className={SUGGESTION_NOTE}>last {item.lastOn}</span>}
              </span>
            </button>
          </SuggestionItem>
        ))}
        {suggest.loading && Array.from({ length: 3 }, (_, i) => (
          <SuggestionItem key={`loading-${i}`}>
            <div aria-hidden className="flex items-center gap-3 px-3 py-2">
              <span className="skeleton h-8 w-8 shrink-0 rounded-full" />
              <span className="flex flex-1 flex-col gap-1.5">
                <span className="skeleton h-4 w-1/2 rounded" />
                <span className="skeleton h-3 w-4/5 rounded" />
              </span>
            </div>
          </SuggestionItem>
        ))}
        {suggest.more && (
          <SuggestionItem>
            <button type="button" onClick={() => void seeMore()} className="press w-full px-3 py-3 text-center text-sm font-medium text-black dark:text-white">See more</button>
          </SuggestionItem>
        )}
        {suggest.note && (
          <SuggestionItem><p role="status" className={`px-3 py-3 text-center ${SUGGESTION_NOTE}`}>{suggest.note}</p></SuggestionItem>
        )}
      </SuggestionList>
    ) : null;

  const edit = (field: "title" | "category", next: EntryDraft) => {
    onChange(next);
    onUserEdit?.(field, next);
  };

  return (
    <fieldset disabled={disabled} className="flex flex-col gap-4">
      {!lockTitle && (
        <>
        {/* The button keeps its own column, top-aligned with the first row of choices however many rows they take. */}
        <div className="flex items-start gap-2">
        <div className="flex flex-1 flex-wrap gap-2" role="radiogroup" aria-label="Type">
          {MEDIA_CATEGORIES.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={draft.category === c}
              onClick={() => edit("category", { ...draft, category: c as MediaCategory })}
              className={`rounded-full px-4 py-2 text-sm ${draft.category === c ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`}>
              {c}
            </button>
          ))}
          {extraType}
        </div>
        {typeAction && <div className="shrink-0">{typeAction}</div>}
        </div>

        <div className="flex flex-col gap-2">
          <Labeled label="Title">
            <input className={field} placeholder="Title of the movie, show or event" value={draft.title} onChange={(e) => edit("title", { ...draft, title: e.target.value })} />
          </Labeled>
          {titleExtra}
          {link && (
            <div className="flex">
              <span className="flex items-center gap-1 rounded-full bg-neutral-950 py-1 pl-3 pr-1 text-xs text-white dark:bg-white dark:text-neutral-950">
                <span>{link.label}</span>
                <button type="button" aria-label={`Unlink ${link.label}`} onClick={link.onClear} className="relative flex h-5 w-5 items-center justify-center rounded-full bg-white/20 before:absolute before:-inset-2 before:content-[''] dark:bg-black/15"><Icon name="close" size={11} /></button>
              </span>
            </div>
          )}
        </div>
        {rolesFor(draft.category).map((role) => (
          <PeopleInput key={role} label={ROLE_LABEL[role]} artists={draft.category === "Concert"} people={draft.people[role]} onChange={(next) => set("people", { ...draft.people, [role]: next })} disabled={disabled} />
        ))}
        </>
      )}

      {draft.category === "TV Show" && !hideScope && (
        <div className="grid grid-cols-2 gap-3">
          {seasonList.length > 0 ? (
            <>
              <Labeled label="Season">
                <select className={field} value={draft.season} onChange={(e) => onChange({ ...draft, season: e.target.value, episode: "" })}>
                  <option value="">Whole series</option>
                  {seasonList.map((x) => <option key={x.season} value={String(x.season)}>Season {x.season}</option>)}
                </select>
              </Labeled>
              <Labeled label="Episode">
                <select className={field} value={draft.episode} disabled={!draft.season} onChange={(e) => set("episode", e.target.value)}>
                  <option value="">Whole season</option>
                  {episodeList.map((x) => <option key={x.episode} value={String(x.episode)}>E{x.episode}{x.name ? ` · ${x.name}` : ""}</option>)}
                </select>
              </Labeled>
            </>
          ) : (
            <>
              <Labeled label="Season">
                <input className={field} inputMode="numeric" placeholder="Season number" value={draft.season} onChange={(e) => set("season", e.target.value)} />
              </Labeled>
              <Labeled label="Episode">
                <input className={field} inputMode="numeric" placeholder="Episode number" value={draft.episode} onChange={(e) => set("episode", e.target.value)} />
              </Labeled>
              <p className="col-span-2 -mt-1 text-xs text-neutral-500">Leave both empty to log the whole series, or the episode empty to log the whole season.</p>
            </>
          )}
          <div className="col-span-2">
            <Labeled label="Episode title">
              <input className={field} placeholder="Name of the episode" value={draft.episodeTitle} onChange={(e) => set("episodeTitle", e.target.value)} />
            </Labeled>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <span className="px-1 text-xs text-neutral-500">Venue</span>
        {/* One pill: a small menu for the kind of place on the left, a thin grey line, then the name to type. */}
        <div className="relative flex h-10 items-center rounded-full bg-neutral-100 dark:bg-neutral-800">
          <button type="button" aria-haspopup="menu" aria-expanded={typeMenu} aria-label={`Kind of place: ${venueTypeLabel(shownType)}`} onClick={() => setTypeMenu((o) => !o)} className="flex h-full shrink-0 items-center gap-1 pl-4 pr-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-950 text-white"><Icon name={venueIcon(shownType)} size={16} /></span>
            <Icon name="chevronDown" size={13} />
          </button>
          <span aria-hidden className="h-5 w-px shrink-0 bg-neutral-300 dark:bg-neutral-600" />
          <input className="h-full min-w-0 flex-1 bg-transparent px-4 text-base outline-none placeholder:text-sm" data-venue-suggest placeholder="Theatre, venue or place" value={draft.location} onKeyDown={keepAsTyped} onChange={(e) => typeVenue("location", e.target.value)} />
          {typeMenu && (
            <>
              <button type="button" data-nopress aria-label="Close" onClick={() => setTypeMenu(false)} className="fixed inset-0 z-30 cursor-default" />
              <ul role="menu" className="absolute left-0 top-full z-40 mt-2 max-h-80 w-52 overflow-y-auto overscroll-contain rounded-3xl bg-white p-1.5 shadow-[0_14px_36px_-8px_rgba(0,0,0,0.4),0_2px_8px_rgba(0,0,0,0.12)] dark:bg-neutral-900">
                {VENUE_TYPES.map((t) => (
                  <li key={t.id} role="none">
                    <button type="button" role="menuitemradio" aria-checked={shownType === t.id} onClick={() => { set("venueType", t.id); setTypeMenu(false); }} className={`press flex w-full items-center gap-3 px-3 py-3 text-left text-base ${shownType === t.id ? "bg-neutral-100 dark:bg-neutral-800" : ""}`}>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-950 text-white"><Icon name={t.icon} size={18} /></span>
                      <span className="flex-1">{t.label}</span>
                      {shownType === t.id && <Icon name="check" size={18} />}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
      {suggestionList("location")}
      {/* Always shown under the venue: a venue is its name and its address together, which is how two homes stay apart. */}
      <Labeled label="Address">
        <input className={field} data-venue-suggest placeholder="Street address" value={draft.address} onKeyDown={keepAsTyped} onChange={(e) => typeVenue("address", e.target.value)} />
      </Labeled>
      {suggestionList("address")}

      {/* Each on its own row: a phone draws date fields wider than their box and they overlapped the rating. */}
      <Labeled label="When">
        <select className={field} value={shownWhen} onChange={(e) => {
          const next = e.target.value as "day" | "month" | "year" | "none";
          setWhen(next);
          // Keep what is already known: the year of a full date stays when switching to month or year.
          const keep = draft.date.slice(0, next === "year" ? 4 : next === "month" ? 7 : 10);
          set("date", next === "none" ? "" : keep.length === (next === "year" ? 4 : next === "month" ? 7 : 10) ? keep : "");
        }}>
          <option value="day">Exact date</option>
          <option value="month">Month and year</option>
          <option value="year">Year only</option>
          <option value="none">I don&apos;t remember</option>
        </select>
      </Labeled>
      {/* A phone shows no hint text inside a date field, so each one has its name written above it. */}
      {shownWhen === "day" && <Labeled label="Date" plain><DateField label="Date" value={draft.date} onChange={(v) => set("date", v)} /></Labeled>}
      {shownWhen === "month" && <Labeled label="Month and year" plain><DateField type="month" label="Month and year" value={draft.date} onChange={(v) => set("date", v)} /></Labeled>}
      {shownWhen === "year" && (
        <Labeled label="Year">
          <select className={field} aria-label="Year" value={draft.date} onChange={(e) => set("date", e.target.value)}>
            <option value="">Choose a year</option>
            {yearChoices().map((y) => <option key={y} value={String(y)}>{y}</option>)}
          </select>
        </Labeled>
      )}
      {/* The time of day goes right after the date, since the two belong together. */}
      {shownWhen !== "none" && (
        <Labeled label="Time" plain>
          <DateField type="time" label="Time" value={draft.time} onChange={(v) => set("time", v)} />
        </Labeled>
      )}
      <Labeled label="Rating" plain>
        <RatingSlider value={draft.rating === "" ? null : Number(draft.rating)} onChange={(v) => set("rating", v === null ? "" : String(v))} />
      </Labeled>

      <Labeled label="Format">
        <select className={field} value={draft.primaryFormat ?? ""} onChange={(e) => set("primaryFormat", e.target.value === "" ? null : (e.target.value as PrimaryFormat))}>
          {/* Left empty unless a format is chosen or a ticket shows one. */}
          <option value="">Choose a format</option>
          {FORMATS_SORTED.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </Labeled>

      <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more}
        className={`self-start rounded-full px-4 py-2 text-sm transition-colors ${more ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`}>
        {more ? "Fewer details" : "Add more details"}
      </button>

      {more && (
        <div className="flex flex-col gap-4 rounded-3xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_8px_24px_-8px_rgba(0,0,0,0.2),0_2px_6px_rgba(0,0,0,0.06)] dark:bg-neutral-900 dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)]">
          <Labeled label="Screen or hall">
            <input className={field} placeholder="Screen or hall, such as Screen 4" value={draft.auditorium} onChange={(e) => void typeScreen(e.target.value)}
              // Shown the way it will be saved as soon as you leave the box.
              onBlur={() => { const tidy = tidyScreen(draft.auditorium, draft.primaryFormat, draft.category) ?? ""; if (tidy && tidy !== draft.auditorium) set("auditorium", tidy); }} />
          </Labeled>
          <Labeled label="Tickets">
            <input className={field} inputMode="numeric" pattern="[0-9]*" placeholder="How many tickets" value={draft.totalTickets} onChange={(e) => set("totalTickets", e.target.value.replace(/\D/g, "").slice(0, 3))} />
          </Labeled>
          <TagInput
            label="Add-ons"
            tags={draft.addons}
            options={ADDONS_SORTED}
            placeholder="Type to filter, Enter to add"
            onAdd={(texts) => {
              const fresh = (texts as FormatAddon[]).filter((t) => !draft.addons.includes(t));
              if (fresh.length > 0) set("addons", [...draft.addons, ...fresh]);
            }}
            onRemove={(index) => set("addons", draft.addons.filter((_, i) => i !== index))}
          />
          <TagInput
            label="Seats"
            tags={draft.seats.map(seatLabel)}
            placeholder="Like F12 or 102-F-12"
            onAdd={(texts) => {
              const seats = texts.map((typed) => parseSeatTag(typed, draft.category)).filter((seat): seat is DraftSeat => seat !== null);
              if (seats.length > 0) set("seats", [...draft.seats, ...seats]);
            }}
            onRemove={(index) => set("seats", draft.seats.filter((_, i) => i !== index))}
          />
          <Labeled label="Notes">
            <textarea className={AREA} rows={3} placeholder="Anything you want to remember about it" value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
          </Labeled>
        </div>
      )}
    </fieldset>
  );
}
