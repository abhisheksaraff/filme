// components/entryDraft.ts
// The entry form's working copy: every field is a string, because that is what inputs hold.
import { fromTimeInput, toTimeInput } from "@/lib/domain/time";
import { logEntrySchema, type EntryMedia, type LogEntry } from "@/lib/domain/entry";
import type { ExtractedData } from "@/lib/domain/extraction";
import type { FormatAddon, PrimaryFormat } from "@/lib/domain/formats";
import type { MediaCategory } from "@/lib/domain/media";
import type { CatalogCredit, CatalogDetails } from "@/lib/ports/catalog";
import type { PeopleChange, PersonRole, StarringPick } from "@/lib/adapters/supabase/credits";
import type { GeoPoint } from "@/lib/ports/geo";
import { fail, ok, type Result } from "@/lib/ports/result";
import { tidySeats } from "@/lib/domain/ticketText";
import type { VenueType } from "@/lib/domain/venueTypes";

export interface DraftSeat {
  section: string;
  row: string;
  seat: string;
}

export interface EntryDraft {
  category: MediaCategory;
  title: string;
  season: string;
  episode: string;
  episodeTitle: string;
  location: string;
  address: string;
  /** Where the address is, when it was picked from the suggestions; dropped as soon as the address is changed by hand. */
  spot: GeoPoint | null;
  /** The kind of place when chosen by hand; null follows the venue name and the kind of thing logged. */
  venueType: VenueType | null;
  auditorium: string;
  date: string;
  time: string;
  /** A time that was saved as words ("evening") and cannot go in the time box; kept so saving does not lose it. */
  timeKept: string;
  totalTickets: string;
  primaryFormat: PrimaryFormat | null;
  addons: FormatAddon[];
  seats: DraftSeat[];
  rating: string;
  notes: string;
  /** Cast and crew rows; saved with the title, or with the season or episode of a show, not with this one viewing. */
  people: PeopleDraft;
}

export const PERSON_ROLES: readonly PersonRole[] = ["actor", "director", "producer", "writer", "creator", "performer"];
export type PeopleDraft = Record<PersonRole, StarringPick[]>;
export const emptyPeople = (): PeopleDraft => ({ actor: [], director: [], producer: [], writer: [], creator: [], performer: [] });

export const ROLE_LABEL: Record<PersonRole, string> = { actor: "Starring", director: "Director", producer: "Producer", writer: "Writer", creator: "Creator", performer: "Starring" };

/** The rows shown for a kind of title. A concert's openers are on its own page. */
export function rolesFor(category: string): PersonRole[] {
  if (category === "Movie") return ["actor", "director", "producer", "writer"];
  if (category === "TV Show") return ["actor", "director", "producer", "writer", "creator"];
  if (category === "Concert" || category === "Live Event") return ["performer"];
  return [];
}

/** True when two picks are the same person: same row, same catalogue id, or the same typed name. */
export const samePick = (a: StarringPick, b: StarringPick) =>
  (!!a.personId && a.personId === b.personId) ||
  (a.tmdbId !== null && a.tmdbId === b.tmdbId) ||
  (!a.personId && a.tmdbId === null && !b.personId && b.tmdbId === null && a.name.toLowerCase() === b.name.toLowerCase());

/** The people a TMDB title brings to the rows. A show brings only its creators: everyone else belongs to a season or an episode. */
export function titleCredits(details: Pick<CatalogDetails, "credits" | "category">): CatalogCredit[] {
  return details.category === "TV Show" ? details.credits.filter((c) => c.role === "creator") : details.credits;
}

/** Fills every row from a matched title, keeping anyone the user added by hand and replacing the previous match. */
export function peopleFromMatch(current: PeopleDraft, details: Pick<CatalogDetails, "credits">): PeopleDraft {
  const next = emptyPeople();
  for (const role of PERSON_ROLES) {
    const fromMatch = [...new Map(details.credits.filter((c) => c.role === role).map((c) => [c.tmdbId, c])).values()]
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      .map((c): StarringPick => ({ personId: null, tmdbId: c.tmdbId, name: c.name, profilePath: c.profilePath, order: c.order, character: c.character, fromMatch: true }));
    const manual = current[role].filter((p) => !p.fromMatch && !fromMatch.some((m) => samePick(m, p)));
    next[role] = [...fromMatch, ...manual];
  }
  return next;
}

/** Drops everyone a match filled in, when the user changes the title and the match no longer applies. */
export function withoutMatchPeople(current: PeopleDraft): PeopleDraft {
  const next = emptyPeople();
  for (const role of PERSON_ROLES) next[role] = current[role].filter((p) => !p.fromMatch);
  return next;
}

/**
 * What to save for a new viewing: people added by hand are linked, and catalogue people the user
 * took out of a row are removed (the catalogue fill itself is saved by the usual credits refresh).
 */
export function changesFromMatch(people: PeopleDraft, details: Pick<CatalogDetails, "credits"> | null, category: string): { added: PeopleChange[]; removed: PeopleChange[] } {
  const roles = rolesFor(category);
  const added = roles.flatMap((role) => people[role].filter((p) => !p.fromMatch).map((pick) => ({ role, pick })));
  const removed = details
    ? details.credits
        .filter((c) => roles.includes(c.role) && !people[c.role].some((p) => p.tmdbId === c.tmdbId))
        .map((c) => ({ role: c.role, pick: { personId: null, tmdbId: c.tmdbId, name: c.name, profilePath: c.profilePath } }))
    : [];
  return { added, removed };
}

/** The rows for people already saved or looked up: billed cast first in billing order, then those added by hand (order -1) and crew. */
export function peopleFromSaved(list: { personId: string | null; tmdbId: number | null; name: string; role: string; character: string | null; profilePath: string | null; order: number | null }[]): PeopleDraft {
  const people = emptyPeople();
  const rank = (order: number | null) => (order === null || order < 0 ? 999 : order);
  for (const p of [...list].sort((a, b) => rank(a.order) - rank(b.order))) {
    const role = PERSON_ROLES.find((r) => r === p.role);
    if (role) people[role].push({ personId: p.personId, tmdbId: p.tmdbId, name: p.name, profilePath: p.profilePath, character: p.character, fromMatch: role !== "performer" && p.tmdbId !== null && (p.order === null || p.order >= 0) });
  }
  return people;
}

/** The rows of another season or episode, keeping whoever was added in this form (not among those `loaded` for the one before). */
export function keepAdded(next: PeopleDraft, current: PeopleDraft, loaded: PeopleDraft): PeopleDraft {
  const out = emptyPeople();
  for (const role of PERSON_ROLES) {
    const added = current[role].filter((p) => !p.fromMatch && !loaded[role].some((b) => samePick(b, p)) && !next[role].some((n) => samePick(n, p)));
    out[role] = [...next[role], ...added];
  }
  return out;
}

/** What changed in the rows of a saved title, compared with what was loaded. */
export function changesFromEdit(before: PeopleDraft, after: PeopleDraft, category: string): { added: PeopleChange[]; removed: PeopleChange[] } {
  const roles = rolesFor(category);
  return {
    added: roles.flatMap((role) => after[role].filter((p) => !before[role].some((b) => samePick(b, p))).map((pick) => ({ role, pick }))),
    removed: roles.flatMap((role) => before[role].filter((b) => !after[role].some((p) => samePick(b, p))).map((pick) => ({ role, pick }))),
  };
}

export const EMPTY_DRAFT: EntryDraft = {
  category: "Movie",
  title: "",
  season: "",
  episode: "",
  episodeTitle: "",
  location: "",
  address: "",
  spot: null,
  venueType: null,
  auditorium: "",
  date: "",
  time: "",
  timeKept: "",
  totalTickets: "",
  primaryFormat: null,
  addons: [],
  seats: [],
  rating: "",
  notes: "",
  people: emptyPeople(),
};

const text = (value: string | null | undefined) => value ?? "";
const numberText = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));

/** Fills the form from what the AI read; the date input only accepts a full YYYY-MM-DD. */
export function draftFromExtraction(data: ExtractedData): EntryDraft {
  return {
    ...EMPTY_DRAFT,
    category: data.category ?? "Movie",
    title: text(data.title),
    season: numberText(data.season),
    episode: numberText(data.episode),
    episodeTitle: text(data.episodeTitle),
    location: text(data.location),
    address: text(data.address),
    auditorium: text(data.auditorium),
    date: /^\d{4}-\d{2}-\d{2}$/.test(data.date ?? "") ? (data.date as string) : "",
    time: toTimeInput(data.time),
    timeKept: toTimeInput(data.time) ? "" : text(data.time),
    totalTickets: String(data.totalTickets),
    primaryFormat: data.primaryFormat,
    addons: data.addons,
    seats: data.seats.map((s) => ({ section: text(s.section), row: text(s.row), seat: text(s.seat) })),
  };
}

export function mediaFromCatalog(details: CatalogDetails): EntryMedia {
  return {
    tmdbId: details.tmdbId,
    imdbId: details.imdbId,
    title: details.title,
    originalTitle: details.originalTitle,
    originalLanguage: details.originalLanguage,
    releaseDate: details.releaseDate,
    runtime: details.runtime,
    overview: details.overview,
    voteAverage: details.voteAverage,
    voteCount: details.voteCount,
    posterPath: details.posterPath,
    backdropPath: details.backdropPath,
    collectionId: details.category === "Movie" ? (details.collection?.id ?? null) : undefined,
    collectionName: details.category === "Movie" ? (details.collection?.name ?? null) : undefined,
  };
}

/** Turns the form into a validated entry, or a short message about what to fix. */
export function entryFromDraft(draft: EntryDraft, media: EntryMedia | null): Result<LogEntry> {
  if (!draft.title.trim()) return fail("Enter a title.");

  const orNull = (value: string) => value.trim() || null;
  const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));
  const isShow = draft.category === "TV Show";

  const parsed = logEntrySchema.safeParse({
    category: draft.category,
    title: draft.title,
    season: isShow ? toNumber(draft.season) : null,
    episode: isShow ? toNumber(draft.episode) : null,
    episodeTitle: isShow ? orNull(draft.episodeTitle) : null,
    location: orNull(draft.location),
    address: orNull(draft.address),
    spot: draft.address.trim() ? draft.spot : null,
    venueType: draft.location.trim() ? draft.venueType : null,
    auditorium: orNull(draft.auditorium),
    date: orNull(draft.date),
    time: draft.time ? fromTimeInput(draft.time) : orNull(draft.timeKept),
    seats: draft.seats
      .map((s) => ({ section: orNull(s.section), row: orNull(s.row), seat: orNull(s.seat) }))
      .filter((s) => s.section || s.row || s.seat),
    totalTickets: toNumber(draft.totalTickets),
    primaryFormat: draft.primaryFormat,
    addons: draft.addons,
    rating: toNumber(draft.rating),
    notes: orNull(draft.notes),
    media,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(`Check "${issue.path.join(" ")}": ${issue.message}`);
  }
  return ok(parsed.data);
}

/** The short text shown on a seat bubble, such as "F-12" or "102-F-12". */
export function seatLabel(seat: { section?: string | null; row?: string | null; seat?: string | null }): string {
  return [seat.section, seat.row, seat.seat].filter(Boolean).join("-");
}

/** Typed seat text as a seat: "F12" and "F-12" mean row F, seat 12, and "102-F-12" section, row and seat. */
export function parseSeatTag(raw: string, category: string): DraftSeat | null {
  if (!raw.trim()) return null;
  const seats = tidySeats([raw], null, category);
  // Anything that is not one seat is kept as it was typed.
  const [seat] = seats.length === 1 ? seats : [{ section: null, row: null, seat: raw.trim() }];
  return { section: text(seat.section), row: text(seat.row), seat: text(seat.seat) };
}

/**
 * The form after a scan: what the ticket says replaces what was there, and whatever the scan did not find is left as it was, so a
 * poor reading never empties a field. The rating, the notes and the people are not the ticket's to change.
 */
export function fillFromScan(current: EntryDraft, data: ExtractedData): EntryDraft {
  const read = draftFromExtraction(data);
  const next: EntryDraft = { ...current };
  const take = <K extends keyof EntryDraft>(...keys: K[]) => {
    for (const key of keys) {
      const value = read[key];
      if (Array.isArray(value) ? value.length > 0 : value !== "" && value !== null) next[key] = value;
    }
  };
  if (data.category) next.category = data.category;
  // "Regular" may only mean that the ticket named no format, so it never replaces one already chosen, and is for movies alone.
  if (read.primaryFormat === "Regular" && (current.primaryFormat || next.category !== "Movie")) read.primaryFormat = null;
  take("title", "season", "episode", "episodeTitle", "auditorium", "date", "primaryFormat", "addons", "seats");
  // A venue goes with its address, and a time in words with the time box.
  if (read.location || read.address) Object.assign(next, { location: read.location || current.location, address: read.address || (read.location === current.location ? current.address : ""), spot: null, venueType: null });
  if (read.time || read.timeKept) Object.assign(next, { time: read.time, timeKept: read.timeKept });
  // "1" is only an assumption when the ticket gave no seats, so it does not replace a number already there.
  if (data.seats.length > 0 || data.totalTickets > 1 || !current.totalTickets) next.totalTickets = read.totalTickets;
  return next;
}

/** Fills the edit form from a saved viewing. */
export function draftFromEntry(entry: LogEntry): EntryDraft {
  return {
    category: entry.category,
    title: entry.title,
    season: numberText(entry.season),
    episode: numberText(entry.episode),
    episodeTitle: text(entry.episodeTitle),
    location: text(entry.location),
    address: text(entry.address),
    spot: null,
    venueType: (entry.venueType as VenueType | null | undefined) ?? null,
    auditorium: text(entry.auditorium),
    date: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(entry.date ?? "") ? (entry.date as string) : "",
    time: toTimeInput(entry.time),
    timeKept: toTimeInput(entry.time) ? "" : text(entry.time),
    totalTickets: numberText(entry.totalTickets),
    primaryFormat: entry.primaryFormat,
    addons: entry.addons,
    seats: entry.seats.map((s) => ({ section: text(s.section), row: text(s.row), seat: text(s.seat) })),
    rating: numberText(entry.rating),
    notes: text(entry.notes),
    people: emptyPeople(),
  };
}

/** What the title box says after a TMDB title is picked: what was typed stays when it already contains that title ("Fight Club 4K"), else it becomes the TMDB title. */
export function titleAfterPick(typed: string, tmdbTitle: string): string {
  const fold = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return fold(typed).includes(fold(tmdbTitle)) ? typed : tmdbTitle;
}
