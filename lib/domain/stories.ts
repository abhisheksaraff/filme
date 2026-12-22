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
  /** The movie watched most often, big, with the next two small under it; each is marked with how many times. */
  | { type: "podium"; ranked: { title: string; posterPath: string | null; times: number }[] }
  /** A map of the venue. */
  | { type: "place"; name: string }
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
  | { type: "summary"; posters: string[] }
  /** Who was seen live, or the places it was at: a round picture for each with its name under it. */
  | { type: "named" };

/** One thing a slide counts, with its poster if it has one. */
export interface SlidePicture {
  title: string;
  posterPath: string | null;
  /** The title is a person or a band, whose photo is looked for. */
  person?: boolean;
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
  /** `big` in parts, each set on a line of its own; joined with spaces they are the same words. */
  bigLines?: string[];
  /** The fact is so short that it always stays on the slide's own screen. */
  factStays?: boolean;
  /** Belongs right after the slide before it, so no other may come between. */
  follows?: boolean;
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

/** "1 movie", "1,200 movies". */
export const plural = (n: number, word: string): string => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;

/** "a, b and c". */
const listed = (parts: string[]): string => (parts.length < 2 ? parts[0] ?? "" : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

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
  return listed(here) || "things";
}

/** A length of time in full words: "95 minutes", "12 hours". */
export const spokenTime = (minutes: number): string => (minutes < 120 ? plural(minutes, "minute") : `${Math.round(minutes / 60).toLocaleString("en")} hours`);

/** Screen types that are nothing to tell. */
const PLAIN_FORMATS = new Set(["Regular", "Standard", "Unknown", "Live"]);

/** How a screen type reads in a sentence, where it is not simply "in IMAX". */
const SCREENS: Record<string, { lead: string; name: string }> = {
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
  return listed(parts);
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

/** Movies and shows, as opposed to concerts and other live events. */
const isScreen = (row: StatRow): boolean => row.category === "Movie" || row.category === "TV Show";
const isHome = (row: StatRow): boolean => row.place === "home" || row.venue?.trim().toLowerCase() === "home";
const newestFirst = (rows: StatRow[]): StatRow[] => [...rows].sort((a, b) => (b.watchedOn ?? "").localeCompare(a.watchedOn ?? ""));

/** The theatre gone to the most and what was seen there, on two slides that stay together; a single visit is told on one. */
function placeSlides(rows: StatRow[]): Slide[] {
  const out = rows.filter((row) => row.venue && !isHome(row));
  const visits = new Map<string, StatRow[]>();
  for (const row of out) visits.set(row.venue as string, [...(visits.get(row.venue as string) ?? []), row]);
  const [first, second] = [...visits.entries()].sort((a, b) => b[1].length - a[1].length);
  if (!first) return [];
  const [name, there] = first;
  const theatre = there.some((row) => row.place === "cinema") ? "theatre" : "place to watch";
  // A favourite is somewhere gone back to, and more than anywhere else.
  const favourite = (!second || second[1].length < there.length);
  const titles = picturesOf(newestFirst(there), "title");
  const ids = there.map((row) => row.id);
  const one = titles[0];
  const single: Slide = { heading: "Seen there", topic: "place-seen", follows: there.length > 1, big: one.title, say: `You saw ${one.title} at ${name}`, posterPath: one.posterPath, sessionIds: ids, pictures: titles };
  if (there.length === 1) return [single];
  // When everything was seen there, the first slide has already counted and shown it.
  const everything = there.length === rows.length;
  return [
    {
      heading: "Favourite place", topic: "place", big: name, posterPath: null, sessionIds: ids, design: { type: "place", name },
      say: favourite ? `Your favourite ${theatre} is ${name}` : `You went to ${name}`,
      fact: `You went ${there.length.toLocaleString("en")} times.`, factStays: true,
    },
    ...(everything ? [] : titles.length === 1 ? [single]
      : [{ ...single, big: `${titles.length} ${wordFor(there)}`, say: `You saw ${titles.length} ${wordFor(there)} at ${name}`, posterPath: null }]),
  ];
}

/** "movies" when that is all they are, "shows" when they are all shows, otherwise "titles". */
const wordFor = (rows: StatRow[]): string => (rows.every((r) => r.category === "Movie") ? "movies" : rows.every((r) => r.category === "TV Show") ? "shows" : "titles");

/** What was watched at home, counted in movies, seasons and episodes, and the last thing that was. */
function homeSlides(rows: StatRow[]): Slide[] {
  const home = newestFirst(rows.filter(isHome));
  if (home.length === 0) return [];
  const last = home[0];
  const lastly: Slide = { heading: "Last at home", topic: "home-last", big: last.title, posterPath: last.posterPath, sessionIds: [last.id], say: `${last.title} was the last ${last.category === "Movie" ? "movie" : "show"} you watched at home` };
  if (home.length === 1 && last.category === "Movie") return [{ ...lastly, say: `You watched ${last.title} at home` }];
  // Whole seasons are seasons and single episodes are episodes; neither is counted again as the other.
  const tvRows = home.filter((r) => r.category === "TV Show");
  const seasons = tvRows.reduce((sum, r) => sum + r.seasons, 0);
  const episodes = tvRows.filter((r) => r.seasons === 0).reduce((sum, r) => sum + r.episodes, 0);
  const counts = [[home.length - tvRows.length, "movie"], [seasons, "season"], [episodes, "episode"]] as const;
  const parts = counts.flatMap(([n, word]) => (n > 0 ? [plural(n, word)] : []));
  if (parts.length === 0) return [lastly];
  const tv = seasons + episodes > 0 ? " of TV" : "";
  // Only movies, and all of them at home: the first slide has counted them, so this one just says where.
  if (!tv && home.length === rows.length) return [{ heading: "At home", topic: "home", big: "at home", say: home.length === 2 ? "You watched both movies at home" : "You watched every movie at home", posterPath: null, sessionIds: home.map((r) => r.id), pictures: picturesOf(home, "title") }];
  return [
    {
      heading: "At home", topic: "home", big: listed(parts), say: `At home you watched ${listed(parts)}${tv}`, posterPath: null, sessionIds: home.map((r) => r.id), pictures: picturesOf(home, "title"),
      bigLines: parts.map((p, i) => (i === parts.length - 1 && i > 0 ? `and ${p}` : i < parts.length - 2 ? `${p},` : p)),
    },
    // With only a couple of things, the last of them is no news.
    ...(home.length > 2 ? [{ ...lastly, follows: true }] : []),
  ];
}

/** Concerts on one slide and other live events on another: who was seen when that is known, otherwise where it was. */
function liveSlides(rows: StatRow[], kind: StoryKind, period: string): Slide[] {
  const make = (category: string, one: string, topic: string): Slide[] => {
    const these = rows.filter((row) => row.category === category);
    if (these.length === 0) return [];
    const base = { heading: `${one[0].toUpperCase()}${one.slice(1)}s`, topic, posterPath: null, sessionIds: these.map((r) => r.id), design: { type: "named" } as const };
    const by = (names: (row: StatRow) => string[], person: boolean): SlidePicture[] => {
      const seen = new Map<string, SlidePicture>();
      for (const row of these) for (const title of names(row)) if (!seen.has(title)) seen.set(title, { title, posterPath: row.posterPath, person });
      return [...seen.values()];
    };
    const when = whenOf(kind, period);
    const artists = by((row) => row.performers, true);
    if (artists.length === 1) return [{ ...base, big: artists[0].title, say: `You saw ${artists[0].title} live${these.length > 1 ? ` ${these.length} times` : ""}`, pictures: artists }];
    if (artists.length > 1) return [{ ...base, big: plural(artists.length, category === "Concert" ? "artist" : "performer"), say: `You saw ${plural(artists.length, category === "Concert" ? "artist" : "performer")} live${when}`, pictures: artists }];
    const venues = by((row) => (row.venue ? [row.venue] : []), false);
    if (these.length === 1) return [{ ...base, big: these[0].title, say: `You went to see ${these[0].title}${venues[0] ? ` at ${venues[0].title}` : ""}`, pictures: [{ title: these[0].title, posterPath: these[0].posterPath }] }];
    if (venues.length > 1) return [{ ...base, big: `${venues.length} places`, say: `You went to ${venues.length} places for ${one}s`, pictures: venues }];
    return [{ ...base, big: plural(these.length, one), say: `You went to ${plural(these.length, one)}${venues[0] ? ` at ${venues[0].title}` : when}`, pictures: picturesOf(these) }];
  };
  return [...make("Concert", "concert", "concerts"), ...make("Live Event", "live event", "events")];
}

/** The movie watched three times or more, with the next two that were seen again. */
function mostSlide(rows: StatRow[]): Slide | null {
  const times = new Map<string, StatRow[]>();
  for (const row of rows) if (row.category === "Movie") times.set(row.mediaId, [...(times.get(row.mediaId) ?? []), row]);
  const ranked = [...times.values()].filter((list) => list.length > 1).sort((a, b) => b.length - a.length).slice(0, 3);
  const top = ranked[0];
  if (!top || top.length < 3) return null;
  return {
    heading: "Watched the most", topic: "most", big: top[0].title, say: `You watched ${top[0].title} ${top.length.toLocaleString("en")} times`, posterPath: null, sessionIds: top.map((r) => r.id),
    design: { type: "podium", ranked: ranked.map((list) => ({ title: list[0].title, posterPath: list[0].posterPath, times: list.length })) },
  };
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
        say: `${plural(ago, "year")} ago today you ${isScreen(row) ? "watched" : "saw"} ${row.title}`,
        posterPath: row.posterPath,
        sessionIds: [row.id],
        factKey: row.venue && row.place !== "home" ? row.venue : times === 1 ? null : `${times} times`,
        fact: row.venue && row.place !== "home" ? `You saw it at ${row.venue}.` : !isScreen(row) ? null : times === 1 ? "You have not watched it since." : `You have watched it ${times} times so far.`,
      };
    });
}

function periodSlides(every: StatRow[], kind: "month" | "year", period: string, hours?: PublicHours, fact: string | null = null): Slide[] {
  const all = every.filter((row) => row.watchedOn?.startsWith(period));
  if (all.length === 0) return [];
  // Movies and shows are counted by themselves; concerts and events have their own slides, so the numbers stay clean.
  const rows = all.filter(isScreen);
  const stats = computeStats(rows, null);
  const slides: Slide[] = [];
  if (rows.length > 0) {
    slides.push({
      heading: storyTitle(kind, period),
      topic: "overview",
      big: countsOf(rows),
      say: `You watched ${countsOf(rows)}${whenOf(kind, period)}`,
      posterPath: null,
      sessionIds: rows.map((row) => row.id),
      fact: stats.minutes > 0 ? `You spent ${spokenTime(stats.minutes)} watching ${thingsIn(rows)}.` : null,
      factKey: spokenTime(stats.minutes),
      pictures: countedPictures(rows),
      fun: hours ? pickFact(funFacts(rows, stats.minutes, kind, hours), fact) : null,
    });
  }
  const most = mostSlide(rows);
  if (most) slides.push(most);
  slides.push(...placeSlides(rows), ...homeSlides(rows));
  const format = stats.formats.find((f) => !PLAIN_FORMATS.has(f.label));
  const inFormat = format ? rows.filter((row) => row.format === format.label) : [];
  const always = inFormat.length === rows.length;
  // Once is not a favourite.
  if (format && inFormat.length > 1) {
    const screen = SCREENS[format.label] ?? { lead: "in", name: format.label };
    const share = `${Math.round((inFormat.length / rows.length) * 100)}%`;
    slides.push({
      heading: "Favourite format",
      big: screen.name,
      topic: "format",
      say: always ? `Every ${nounFor(rows, 1)} you watched was ${screen.lead} ${screen.name}` : `You watched ${inFormat.length} ${nounFor(inFormat, inFormat.length)} ${screen.lead} ${screen.name}`,
      factKey: share,
      fact: always ? null : `That is ${share} of everything you watched.`,
      posterPath: null,
      sessionIds: inFormat.map((row) => row.id),
      pictures: picturesOf(inFormat),
    });
  }

  if (kind === "year") {
    const busiest = [...stats.months].sort((a, b) => b.value - a.value)[0];
    if (busiest && busiest.value > 1 && busiest.value < rows.length) {
      const name = MONTH_NAMES.find((m) => m.startsWith(busiest.label)) ?? busiest.label;
      const inMonth = rows.filter((row) => row.watchedOn?.slice(5, 7) === String(MONTH_NAMES.findIndex((m) => m === name) + 1).padStart(2, "0"));
      const perDay = new Map<string, number>();
      for (const row of inMonth) if (row.watchedOn?.length === 10) perDay.set(row.watchedOn, (perDay.get(row.watchedOn) ?? 0) + 1);
      const [topDay, topCount] = [...perDay].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
      const busiestDay = topDay && topCount > 1 ? `Your busiest day was ${shortDay(topDay)}, with ${topCount} ${nounFor(inMonth, topCount)}.` : null;
      slides.push({ heading: "Busiest month", topic: "busy", big: name, say: `${name} was your biggest month, with ${busiest.value} ${nounFor(inMonth, busiest.value)}`, pictures: picturesOf(inMonth), fact: busiestDay, factKey: busiestDay ? `${topCount} ${nounFor(inMonth, topCount)}` : null, posterPath: null, sessionIds: inMonth.map((row) => row.id), design: { type: "busy", posters: postersOf(inMonth, 12) } });
    }
  }

  slides.push(...liveSlides(all, kind, period));

  // Only outings: a ticket count on something watched at home is not a night out.
  const out = all.filter((row) => (row.tickets ?? 0) > 0 && !isHome(row));
  const tickets = out.reduce((sum, row) => sum + (row.tickets ?? 0), 0);
  if (tickets > 1) {
    slides.push({ heading: "Tickets", topic: "tickets", big: plural(tickets, "ticket"), say: `You collected ${plural(tickets, "ticket")}${whenOf(kind, period)}`, posterPath: null, sessionIds: out.map((row) => row.id), design: { type: "tickets", outings: out.map((row) => ({ id: row.id, title: row.title, venue: row.venue, date: row.watchedOn, count: row.tickets ?? 0 })) } });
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
export function buildStory(rows: StatRow[], kind: StoryKind, period: string, random: () => number = Math.random, hours?: PublicHours, fact: string | null = null): Slide[] {
  const core = kind === "day" ? daySlides(rows, period) : periodSlides(rows, kind, period, hours, fact);
  if (core.length === 0) return core;
  const these = storyRows(rows, kind, period);
  const extras = extraSlides(these.filter(isScreen), kind, period, random);
  const time = extras.find((s) => s.topic === "time");
  // The total time is said once: when it has a slide of its own, the first slide keeps to what was watched.
  const slides = core.map((s): Slide => (time && s.topic === "overview" ? { ...s, fact: null, fun: null } : s));
  if (time && hours) {
    const watched = these.filter(isScreen);
    time.fun = core[0].fun ?? pickFact(funFacts(watched, computeStats(watched, null).minutes, kind, hours), fact);
  }
  for (const extra of extras) {
    let at = 1 + Math.floor(random() * slides.length);
    // Never between two slides that belong together.
    while (slides[at]?.follows) at++;
    slides.splice(at, 0, extra);
  }
  const summary = kind === "day" ? null : summarySlide(these.some(isScreen) ? these.filter(isScreen) : these, storyTitle(kind, period), whenOf(kind, period));
  return withoutRepeats(summary ? [...slides, summary] : slides);
}

/** Leaves out a slide that makes the same point about the same viewings as one before it. */
function withoutRepeats(slides: Slide[]): Slide[] {
  const made = new Set<string>();
  return slides.filter((slide) => {
    const point = `${slide.big.toLowerCase()}|${[...(slide.sessionIds ?? [])].sort().join()}`;
    if (made.has(point)) return false;
    made.add(point);
    return true;
  });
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
  return [...core, ...everyExtraSlide(these.filter(isScreen), kind, period), ...slides].flatMap((slide) => {
    if (!slide.topic || seen.has(slide.topic)) return [];
    seen.add(slide.topic);
    return [{ id: slide.topic, key: slide.big, say: slide.say }];
  }).slice(0, 36);
}
