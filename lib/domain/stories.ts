// lib/domain/stories.ts
// Short recaps of a day, month or year, built from the log. Nothing is stored; they are
// recalculated each time so they always match the current log.
import { MONTH_NAMES, computeStats, type StatRow } from "./stats";
import { spokenDay } from "./dates";
import { funFacts, pickFact, type FunFact, type PublicHours } from "./publicFacts";
import { everyExtraSlide, extraSlides, summarySlide } from "./storyExtras";

export type StoryKind = "day" | "month" | "year";

/** How a slide is laid out beyond its plain poster, heading and number. */
export type SlideDesign =
  /** The favourite title big, with the runners-up smaller behind it, marked #2 and #3. */
  | { type: "podium"; ranked: { title: string; posterPath: string | null }[] }
  /** A map of the venue and a mosaic of posters from there. */
  | { type: "place"; name: string; posters: string[]; }
  /** The posters of what was watched in that format, fanned out. */
  | { type: "format"; posters: string[] }
  /** A tilted, slowly scrolling wall of posters; for a show watched the most, its season posters and episode pictures join in. */
  | { type: "busy"; posters: string[]; stills?: string[] }
  /** Every ticket you collected: your own stubs, and a drawn one for each you have no picture of. `ratio` is the shape to draw, height by width. */
  | { type: "tickets"; outings: { id: string; title: string; venue: string | null; date: string | null; count: number; ratio?: number }[] }
  /** A bar for each day of the week, Monday first, the favourite one lit. */
  | { type: "week"; counts: number[]; top: number }
  /** A small calendar, Monday first: a check on each day something was watched, a flame on the days of the streak. Null is an empty place. */
  | { type: "calendar"; title: string; days: ({ day: number; seen: boolean; streak: boolean } | null)[] }
  /** A gold frame round what you watched of a collection; what is left of it follows, faded. */
  | { type: "collection"; name: string; posters: string[]; left: string[]; total: number }
  /** Their photo, with posters of their titles fanned behind it. */
  | { type: "person"; name: string; posters: string[] }
  /** The last card: the top three posters, big. */
  | { type: "summary"; posters: string[] };

/** One thing a slide counts, with its poster if it has one. */
export interface SlidePicture {
  title: string;
  posterPath: string | null;
}

export interface Slide {
  heading: string;
  /** Which part of the log this slide is about, so the AI's wording finds its slide. Left out where the AI writes nothing. */
  topic?: string;
  /** The key part of the sentence, set large: a number, a title, a place. */
  big: string;
  /** The slide's sentence in plain words, always true to the log; it contains `big`. */
  say: string;
  posterPath: string | null;
  /** The viewings this slide talks about, so their ticket stubs and photos can decorate it. */
  sessionIds?: string[];
  design?: SlideDesign;
  /** For a slide that names a number: one picture for each thing counted, so the number can be seen. */
  pictures?: SlidePicture[];
  /** How many times the title in front was watched, marked on its poster. */
  times?: number;
  /** One more full sentence from your own log, shown small under the main one. Null when there is none. */
  fact?: string | null;
  /** The part of that sentence set large when it has a screen of its own. */
  factKey?: string | null;
  /** A fun fact about the time or the number of visits, different every time the story opens. */
  fun?: FunFact | null;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The period a story covers for the given date: 2026-11-14, 2026-11 or 2026. */
export function periodFor(kind: StoryKind, date: Date): string {
  const year = String(date.getFullYear());
  if (kind === "year") return year;
  const month = `${year}-${pad(date.getMonth() + 1)}`;
  return kind === "month" ? month : `${month}-${pad(date.getDate())}`;
}

/** The most recent finished month or year, for the recap that appears once a period is over. */
export function previousPeriod(kind: "month" | "year", date: Date): string {
  return kind === "year"
    ? String(date.getFullYear() - 1)
    : periodFor("month", new Date(date.getFullYear(), date.getMonth() - 1, 1));
}

/** Whether a period string has the right shape for its kind. */
export function validPeriod(kind: StoryKind, period: string): boolean {
  const shape = { day: /^\d{4}-\d{2}-\d{2}$/, month: /^\d{4}-\d{2}$/, year: /^\d{4}$/ }[kind];
  return shape.test(period);
}

export function storyTitle(kind: StoryKind, period: string): string {
  if (kind === "day") return "On this day";
  if (kind === "year") return `Your ${period}`;
  return `${MONTH_NAMES[Number(period.slice(5, 7)) - 1] ?? period} ${period.slice(0, 4)}`;
}

/** Poster paths of the given viewings, each once, at most `max`. */
const postersOf = (rows: StatRow[], max: number): string[] => [...new Set(rows.map((r) => r.posterPath).filter((p): p is string => p !== null))].slice(0, max);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Oct 28": a full date without its year, since the story already says which month or year it is. */
const shortDay = (date: string | null) => (date && date.length === 10 ? spokenDay(date, false) : null);

/** " in November" or " in 2026", for the end of a sentence; nothing for "On this day". */
export function whenOf(kind: StoryKind, period: string): string {
  if (kind === "day") return "";
  return ` in ${kind === "year" ? period : MONTH_NAMES[Number(period.slice(5, 7)) - 1] ?? period}`;
}

/** One picture for each viewing, or for each title when `each` is "title". */
export function picturesOf(rows: StatRow[], each: "viewing" | "title" = "viewing"): SlidePicture[] {
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (each === "title" && seen.has(row.mediaId)) return [];
    seen.add(row.mediaId);
    return [{ title: row.title, posterPath: row.posterPath }];
  });
}

/** What these viewings are, for "You spent 6 hours watching …": "movies", "movies and shows". */
export function thingsIn(rows: StatRow[]): string {
  const names = [["Movie", "movies"], ["TV Show", "shows"], ["Concert", "concerts"], ["Live Event", "live events"]] as const;
  const here = names.filter(([category]) => rows.some((row) => row.category === category)).map(([, word]) => word as string);
  return here.length < 2 ? here[0] ?? "things" : `${here.slice(0, -1).join(", ")} and ${here[here.length - 1]}`;
}

/** A length of time in full words: "95 minutes", "12 hours". */
export const spokenTime = (minutes: number): string => (minutes < 120 ? plural(minutes, "minute") : `${Math.round(minutes / 60)} hours`);

/** How a screen type reads in a sentence. The ones that name nothing special are left out by formatSlide. */
const SCREENS: Record<string, { lead: string; name: string }> = {
  Regular: { lead: "on", name: "a regular screen" },
  Standard: { lead: "on", name: "a standard screen" },
  "Drive-In": { lead: "at", name: "a drive-in" },
  "Planetarium / Dome": { lead: "in", name: "a dome" },
  "Archival / Repertory": { lead: "at", name: "a repertory cinema" },
  "Cineplex Clubhouse": { lead: "at", name: "Cineplex Clubhouse" },
};

/** What was watched, counted by kind: "3 movies, 2 shows and 1 concert". */
function countsOf(rows: StatRow[]): string {
  const of = (category: string) => rows.filter((row) => row.category === category);
  const parts = [
    [of("Movie").length, "movie"],
    [new Set(of("TV Show").map((row) => row.mediaId)).size, "show"],
    [of("Concert").length, "concert"],
    [of("Live Event").length, "live event"],
  ].flatMap(([n, word]) => ((n as number) > 0 ? [plural(n as number, word as string)] : []));
  if (parts.length === 0) return plural(rows.length, "viewing");
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** What to call these viewings: "movies" when they all are, "viewings" when they are a mix. */
export function nounFor(rows: StatRow[], n: number): string {
  const one = { Movie: "movie", "TV Show": "episode", Concert: "concert", "Live Event": "show" } as Record<string, string>;
  const kinds = new Set(rows.map((row) => row.category));
  const allEpisodes = rows.every((row) => row.scope === "episode");
  const word = kinds.size === 1 && (rows[0].category !== "TV Show" || allEpisodes) ? one[rows[0].category] ?? "viewing" : "viewing";
  return `${word}${n === 1 ? "" : "s"}`;
}

/** One picture for each movie, concert and event, and one for each show however many episodes; the most watched first. */
function countedPictures(rows: StatRow[]): SlidePicture[] {
  const times = new Map<string, number>();
  for (const row of rows) times.set(row.mediaId, (times.get(row.mediaId) ?? 0) + 1);
  const order = [...rows].sort((a, b) => (times.get(b.mediaId) ?? 0) - (times.get(a.mediaId) ?? 0));
  // Each title once before any of them again, so the first few are all different.
  const first = new Set<string>();
  const firsts = order.filter((row) => !first.has(row.mediaId) && first.add(row.mediaId));
  const again = order.filter((row) => row.category !== "TV Show" && !firsts.includes(row));
  return picturesOf([...firsts, ...again]);
}

/** Every slide this log has enough for, with nothing left to chance, for the sample story. */
export function everySlide(rows: StatRow[], kind: StoryKind, period: string, hours: PublicHours): Slide[] {
  const core = kind === "day" ? daySlides(rows, period) : periodSlides(rows, kind, period, hours);
  if (kind === "day") return core;
  const summary = summarySlide(rows, storyTitle(kind, period), whenOf(kind, period));
  return [...core, ...everyExtraSlide(rows, kind, period), ...(summary ? [summary] : [])];
}

function daySlides(rows: StatRow[], period: string): Slide[] {
  const thisYear = Number(period.slice(0, 4));
  const monthDay = period.slice(5);
  return rows
    .filter((row) => row.watchedOn?.length === 10 && row.watchedOn.slice(5) === monthDay && Number(row.watchedOn.slice(0, 4)) < thisYear)
    .sort((a, b) => (b.watchedOn ?? "").localeCompare(a.watchedOn ?? ""))
    .map((row) => {
      const ago = thisYear - Number(row.watchedOn?.slice(0, 4));
      const times = rows.filter((r) => r.mediaId === row.mediaId).length;
      return {
        heading: `${plural(ago, "year")} ago today`,
        topic: `day-${row.id}`,
        big: row.title,
        say: `${plural(ago, "year")} ago today you watched ${row.title}`,
        posterPath: row.posterPath,
        sessionIds: [row.id],
        factKey: row.venue && row.place !== "home" ? row.venue : times === 1 ? null : `${times} times`,
        fact: row.venue && row.place !== "home" ? `You saw it at ${row.venue}.` : times === 1 ? "You have not watched it since." : `You have watched it ${times} times so far.`,
      };
    });
}

function periodSlides(all: StatRow[], kind: "month" | "year", period: string, hours?: PublicHours): Slide[] {
  const rows = all.filter((row) => row.watchedOn?.startsWith(period));
  if (rows.length === 0) return [];
  const stats = computeStats(rows, null);
  const posterOf = (title: string) => rows.find((row) => row.title === title)?.posterPath ?? null;

  const slides: Slide[] = [
    {
      heading: storyTitle(kind, period),
      topic: "overview",
      big: countsOf(rows),
      say: `You ${rows.every((row) => row.category === "Movie" || row.category === "TV Show") ? "watched" : "saw"} ${countsOf(rows)}${whenOf(kind, period)}`,
      posterPath: null,
      sessionIds: rows.map((row) => row.id),
      fact: stats.minutes > 0 ? `You spent ${spokenTime(stats.minutes)} watching ${thingsIn(rows)}.` : null,
      factKey: spokenTime(stats.minutes),
      pictures: countedPictures(rows),
      fun: hours ? pickFact(funFacts(rows, stats.minutes, kind, hours)) : null,
      // The most watched titles, if any have a poster; otherwise the slide stays plain.
      design: stats.topTitles.some((t) => posterOf(t.label))
        ? { type: "podium", ranked: stats.topTitles.slice(0, 3).map((t) => ({ title: t.label, posterPath: posterOf(t.label) })) }
        : undefined,
    },
  ];

  const again = stats.topTitles[0];
  if (again && again.value > 1) {
    const days = rows.filter((row) => row.title === again.label).map((row) => row.watchedOn).filter((d): d is string => !!d && d.length === 10).sort();
    const span = days.length > 1 && days[0] !== days[days.length - 1] ? `You first watched it on ${shortDay(days[0])} and last on ${shortDay(days[days.length - 1])}.` : null;
    slides.push({ heading: "Watched the most", topic: "most", big: again.label, say: `You watched ${again.label} ${again.value} times`, fact: span, posterPath: posterOf(again.label), times: again.value, sessionIds: rows.filter((row) => row.title === again.label).map((row) => row.id), design: { type: "podium", ranked: stats.topTitles.slice(0, 3).map((t) => ({ title: t.label, posterPath: posterOf(t.label) })) } });
  }

  if (stats.venues[0]) {
    const there = rows.filter((row) => row.venue === stats.venues[0].label);
    const latest = [...there].sort((a, b) => (b.watchedOn ?? "").localeCompare(a.watchedOn ?? ""))[0];
    const place = stats.venues[0];
    const home = place.label.trim().toLowerCase() === "home";
    const often = place.value > 1 ? ` ${place.value} times` : "";
    slides.push({
      factKey: latest.title,
      fact: place.value > 1 ? `You were most recently there to see ${latest.title}.` : `You were there to see ${latest.title}.`,
      heading: "Favourite place",
      topic: "place",
      big: place.label,
      say: home ? `You watched at home${often}` : `You went to ${place.label}${often}`,
      posterPath: null,
      sessionIds: there.map((row) => row.id),
      pictures: picturesOf(there),
      design: { type: "place", name: stats.venues[0].label, posters: postersOf(there, 6) },
    });
  }
  const format = stats.formats.find((f) => f.label !== "Unknown" && f.label !== "Live");
  if (format) {
    const these = rows.filter((row) => row.format === format.label);
    const screen = SCREENS[format.label] ?? { lead: "in", name: format.label };
    const share = `${Math.round((these.length / rows.length) * 100)}%`;
    slides.push({
      heading: "Favourite format",
      big: screen.name,
      topic: "format",
      say: `You watched ${these.length} ${nounFor(these, these.length)} ${screen.lead} ${screen.name}`,
      factKey: share,
      fact: these.length < rows.length ? `That is ${share} of everything you watched.` : null,
      posterPath: null,
      sessionIds: these.map((row) => row.id),
      pictures: picturesOf(these),
      design: { type: "format", posters: postersOf(these, 5) },
    });
  }

  if (kind === "year") {
    const busiest = [...stats.months].sort((a, b) => b.value - a.value)[0];
    if (busiest && busiest.value > 0) {
      const name = MONTH_NAMES.find((m) => m.startsWith(busiest.label)) ?? busiest.label;
      const inMonth = rows.filter((row) => row.watchedOn?.slice(5, 7) === String(MONTH_NAMES.findIndex((m) => m === name) + 1).padStart(2, "0"));
      const perDay = new Map<string, number>();
      for (const row of inMonth) if (row.watchedOn?.length === 10) perDay.set(row.watchedOn, (perDay.get(row.watchedOn) ?? 0) + 1);
      const [topDay, topCount] = [...perDay].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
      const busiestDay = topDay && topCount > 1 ? `Your busiest day was ${shortDay(topDay)}, with ${topCount} ${nounFor(inMonth, topCount)}.` : null;
      slides.push({ heading: "Busiest month", topic: "busy", big: name, say: `${name} was your biggest month, with ${busiest.value} ${nounFor(inMonth, busiest.value)}`, pictures: picturesOf(inMonth), fact: busiestDay, factKey: busiestDay ? `${topCount} ${nounFor(inMonth, topCount)}` : null, posterPath: null, sessionIds: inMonth.map((row) => row.id), design: { type: "busy", posters: postersOf(inMonth, 12) } });
    }
  }

  // Only outings: a ticket count on something watched at home is not a night out.
  const out = rows.filter((row) => (row.tickets ?? 0) > 0 && row.place !== "home");
  const tickets = out.reduce((sum, row) => sum + (row.tickets ?? 0), 0);
  if (tickets > 0) {
    const byVenue = new Map<string, number>();
    for (const row of out) if (row.venue) byVenue.set(row.venue, (byVenue.get(row.venue) ?? 0) + 1);
    const [first, second] = [...byVenue].sort((a, b) => b[1] - a[1]);
    // "Most" only when it is more than half of them.
    const from = !first || byVenue.size < 2 || first[1] === second[1] ? null : first[1] * 2 > out.length ? `Most of your outings came from ${first[0]}.` : `You went to ${first[0]} more than anywhere else.`;
    slides.push({ heading: "Tickets", topic: "tickets", big: plural(tickets, "ticket"), say: `You collected ${plural(tickets, "ticket")}${whenOf(kind, period)}`, fact: from, factKey: first?.[0] ?? null, posterPath: null, sessionIds: out.map((row) => row.id), design: { type: "tickets", outings: out.map((row) => ({ id: row.id, title: row.title, venue: row.venue, date: row.watchedOn, count: row.tickets ?? 0 })) } });
  }
  return slides;
}

/** The viewings a story covers: that date in earlier years for "On this day", otherwise the month or year. */
export function storyRows(rows: StatRow[], kind: StoryKind, period: string): StatRow[] {
  if (kind !== "day") return rows.filter((row) => row.watchedOn?.startsWith(period));
  const year = Number(period.slice(0, 4));
  return rows.filter((row) => row.watchedOn?.length === 10 && row.watchedOn.slice(5) === period.slice(5) && Number(row.watchedOn.slice(0, 4)) < year);
}

/**
 * The slides for one story; empty when the log has nothing for that period. The usual slides come first and stay in
 * order; a few extra ones picked at random are slotted in among them, and a month or year ends on its summary card.
 */
export function buildStory(rows: StatRow[], kind: StoryKind, period: string, random: () => number = Math.random, hours?: PublicHours): Slide[] {
  const core = kind === "day" ? daySlides(rows, period) : periodSlides(rows, kind, period, hours);
  if (core.length === 0) return core;
  const these = storyRows(rows, kind, period);
  const extras = extraSlides(these, kind, period, random);
  const time = extras.find((s) => s.topic === "time");
  // The total time is said once: when it has a slide of its own, the first slide keeps to what was watched.
  const slides = core.map((s): Slide => (time && s.topic === "overview" ? { ...s, fact: null, fun: null } : s));
  if (time && hours) time.fun = core[0].fun ?? pickFact(funFacts(these, computeStats(these, null).minutes, kind, hours));
  for (const extra of extras) slides.splice(1 + Math.floor(random() * slides.length), 0, extra);
  const summary = kind === "day" ? null : summarySlide(these, storyTitle(kind, period), whenOf(kind, period));
  return summary ? [...slides, summary] : slides;
}

/**
 * Every sentence a story could show, whichever extra slides are picked this time, for the AI to word. Each has the key part
 * that must stay in it.
 */
export function storyFacts(rows: StatRow[], kind: StoryKind, period: string, slides: Slide[]): { id: string; key: string; say: string }[] {
  const core = kind === "day" ? daySlides(rows, period) : periodSlides(rows, kind, period);
  if (core.length === 0) return [];
  const these = storyRows(rows, kind, period);
  const seen = new Set<string>();
  // The slides already built come too, as they can hold one the log alone does not give (a collection).
  return [...core, ...everyExtraSlide(these, kind, period), ...slides].flatMap((slide) => {
    if (!slide.topic || seen.has(slide.topic)) return [];
    seen.add(slide.topic);
    return [{ id: slide.topic, key: slide.big, say: slide.say }];
  }).slice(0, 36);
}
