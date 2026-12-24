// lib/domain/storyExtras.ts
// Extra story slides in the spirit of a year-end "wrapped": time in a fun comparison, your era, your favourite day, your
// longest streak, the person you saw most and night owl or early bird. A few are picked at random each time
// a story is built, only from the ones your log has enough for, so stories differ. Month and year stories end on a
// summary card made for saving and sharing.
import { shareOf, weightOf } from "./credit";
import { MONTH_NAMES, computeStats, type StatRow } from "./stats";
import { spokenDay } from "./dates";
import { nounFor, picturesOf, spokenTime, thingsIn, whenOf, type Slide, type StoryKind } from "./stories";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const shortDay = (date: string) => spokenDay(date, false);
const isDay = (date: string | null): date is string => !!date && date.length === 10;
const postersOf = (rows: StatRow[], max: number): string[] => [...new Set(rows.map((r) => r.posterPath).filter((p): p is string => p !== null))].slice(0, max);
const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Each title once, with its viewings, in the order first watched. */
function byTitle(rows: StatRow[]): { title: string; posterPath: string | null; rows: StatRow[] }[] {
  const map = new Map<string, { title: string; posterPath: string | null; rows: StatRow[] }>();
  for (const row of [...rows].sort((a, b) => (a.watchedOn ?? "").localeCompare(b.watchedOn ?? ""))) {
    const found = map.get(row.mediaId);
    if (found) found.rows.push(row);
    else map.set(row.mediaId, { title: row.title, posterPath: row.posterPath, rows: [row] });
  }
  return [...map.values()];
}

/** A slow wall of posters behind a slide with no picture of its own; nothing when there are too few to fill it. */
function backdrop(rows: StatRow[]): Slide["design"] {
  const posters = postersOf(rows, 12);
  return posters.length >= 3 ? { type: "busy", posters } : undefined;
}

/** The time watched; buildStory gives it a fun fact. */
function timeSlide(rows: StatRow[], kind: StoryKind, period: string): Slide | null {
  const minutes = computeStats(rows, null).minutes;
  if (minutes < 60) return null;
  const time = spokenTime(minutes);
  return {
    heading: "Time watching",
    topic: "time",
    big: time,
    say: `You spent ${time} watching ${thingsIn(rows)}${whenOf(kind, period)}`,
    fact: null,
    posterPath: null,
    sessionIds: rows.map((r) => r.id),
    design: backdrop(rows),
  };
}

function eraSlide(rows: StatRow[]): Slide | null {
  const titles = byTitle(rows).map((t) => ({ ...t, year: t.rows[0].releaseYear })).filter((t): t is typeof t & { year: number } => t.year !== null);
  if (titles.length < 3) return null;
  const average = Math.round(titles.reduce((sum, t) => sum + t.year, 0) / titles.length);
  const oldest = [...titles].sort((a, b) => a.year - b.year)[0];
  return {
    heading: "Your era",
    topic: "era",
    big: String(average),
    say: `Your ${titles.every((t) => t.rows[0].category === "Movie") ? "movies" : titles.every((t) => t.rows[0].category === "TV Show") ? "shows" : "movies and shows"} came out around ${average} on average`,
    factKey: oldest.title,
    fact: oldest.year < average ? `The oldest was ${oldest.title}, from ${oldest.year}.` : null,
    posterPath: oldest.posterPath,
    sessionIds: [oldest, ...titles.filter((t) => t !== oldest)].map((t) => t.rows[0].id),
  };
}

function weekSlide(rows: StatRow[]): Slide | null {
  const dated = rows.filter((r) => isDay(r.watchedOn));
  if (dated.length < 4) return null;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const row of dated) {
    const d = row.watchedOn as string;
    counts[new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))).getDay()]++;
  }
  // Monday first, as a week is usually drawn.
  const week = [...counts.slice(1), counts[0]];
  const most = Math.max(...counts);
  if (most < 2 || counts.filter((c) => c === most).length > 1) return null;
  const top = counts.indexOf(most);
  return {
    heading: "Favourite day",
    topic: "week",
    big: `${DAY_NAMES[top]}s`,
    say: `${DAY_NAMES[top]}s are your favourite day to watch`,
    factKey: `${most} of your ${dated.length}`,
    fact: `You watched ${most} of your ${dated.length} ${nounFor(dated, dated.length)} on a ${DAY_NAMES[top]}.`,
    posterPath: null,
    sessionIds: dated.filter((r) => new Date(`${r.watchedOn}T12:00`).getDay() === top).map((r) => r.id),
    design: { type: "week", counts: week, top: (top + 6) % 7 },
  };
}

/** The most weeks a calendar shows. */
const MAX_WEEKS = 6;

/**
 * A calendar with every day of the streak on it: its month when it lies within one, otherwise the weeks it runs through, up to the
 * last six.
 */
function calendarOf(days: string[], start: string, end: string): Slide["design"] {
  const seen = new Set(days);
  const iso = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
  // Day 0 was a Thursday; this makes Monday 0.
  const weekday = (day: number) => (((day + 3) % 7) + 7) % 7;
  const month = (date: string) => MONTH_NAMES[Number(date.slice(5, 7)) - 1];
  const cell = (day: number) => {
    const date = iso(day);
    return { day: Number(date.slice(8, 10)), seen: seen.has(date), streak: date >= start && date <= end };
  };
  if (start.slice(0, 7) === end.slice(0, 7)) {
    const first = dayNumber(`${start.slice(0, 7)}-01`);
    const count = new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)), 0).getDate();
    return { type: "calendar", title: month(start), days: [...Array.from({ length: weekday(first) }, () => null), ...Array.from({ length: count }, (_, i) => cell(first + i))] };
  }
  const last = dayNumber(end) + 6 - weekday(dayNumber(end));
  const from = dayNumber(start) - weekday(dayNumber(start));
  const first = Math.max(from, last - MAX_WEEKS * 7 + 1);
  return { type: "calendar", title: first > from ? `The last ${MAX_WEEKS} weeks` : `${month(start)} and ${month(end)}`, days: Array.from({ length: last - first + 1 }, (_, i) => cell(first + i)) };
}

function streakSlide(rows: StatRow[]): Slide | null {
  const days = [...new Set(rows.map((r) => r.watchedOn).filter(isDay))].sort();
  let best = { from: 0, length: 1 };
  let run = { from: 0, length: 1 };
  for (let i = 1; i < days.length; i++) {
    run = dayNumber(days[i]) - dayNumber(days[i - 1]) === 1 ? { from: run.from, length: run.length + 1 } : { from: i, length: 1 };
    if (run.length > best.length) best = run;
  }
  if (best.length < 2) return null;
  const start = days[best.from];
  const end = days[best.from + best.length - 1];
  const during = rows.filter((r) => isDay(r.watchedOn) && r.watchedOn >= start && r.watchedOn <= end);
  return {
    heading: "Longest streak",
    big: `${best.length} days in a row`,
    topic: "streak",
    say: `You watched something ${best.length} days in a row`,
    factKey: `${shortDay(start)} to ${shortDay(end)}`,
    fact: `You kept it going from ${shortDay(start)} to ${shortDay(end)}.`,
    posterPath: null,
    sessionIds: during.map((r) => r.id),
    design: calendarOf(days, start, end),
  };
}

function personSlide(rows: StatRow[]): Slide | null {
  // A title counts for someone who was in at least half of what you watched of it, so a guest in one episode does not make the show theirs.
  const watched = new Map<string, number>();
  const parts = new Map<string, Map<string, number>>();
  for (const row of rows) {
    watched.set(row.mediaId, (watched.get(row.mediaId) ?? 0) + weightOf(row));
    for (const name of new Set([...row.directors, ...row.actors])) {
      const theirs = parts.get(name) ?? parts.set(name, new Map()).get(name)!;
      const share = Math.max(row.directors.includes(name) ? shareOf(row, "directors", name) : 0, row.actors.includes(name) ? shareOf(row, "actors", name) : 0);
      theirs.set(row.mediaId, (theirs.get(row.mediaId) ?? 0) + share);
    }
  }
  const titles = new Map([...parts].map(([name, theirs]) => [name, new Set([...theirs].filter(([id, share]) => share > 0 && share * 2 >= (watched.get(id) ?? 0) - 0.001).map(([id]) => id))] as const));
  const [top, second] = [...titles].sort((a, b) => b[1].size - a[1].size);
  if (!top || top[1].size < 2 || (second && second[1].size === top[1].size)) return null;
  const theirs = rows.filter((r) => top[1].has(r.mediaId));
  const names = byTitle(theirs).map((t) => t.title);
  return {
    heading: "Seen the most of",
    topic: "person",
    big: top[0],
    say: `${top[0]} was part of ${top[1].size} of your ${theirs.every((r) => r.category === "Movie") ? "movies" : theirs.every((r) => r.category === "TV Show") ? "shows" : "titles"}`,
    fact: `You saw their work in ${names[0]} and ${names[1]}.`,
    posterPath: null,
    sessionIds: theirs.map((r) => r.id),
    pictures: picturesOf(theirs, "title"),
    design: { type: "person", name: top[0], posters: postersOf(theirs, 5) },
  };
}

/** The hour a viewing started, 0 to 23, from "7:30 PM", "19:30" or "7pm"; null when it cannot be read. */
export function startHour(time: string | null | undefined): number | null {
  const m = time?.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?\s*m?\.?$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const half = m[3]?.toLowerCase();
  if (hour > 23 || (half && (hour < 1 || hour > 12))) return null;
  if (half === "p" && hour < 12) hour += 12;
  if (half === "a" && hour === 12) hour = 0;
  return hour;
}

function clockSlide(rows: StatRow[]): Slide | null {
  const timed = rows.flatMap((r) => {
    const hour = startHour(r.time);
    return hour === null ? [] : [{ row: r, hour }];
  });
  if (timed.length < 3) return null;
  const groups = [
    { name: "a night owl", when: "after 9 PM", has: (h: number) => h >= 21 || h < 4 },
    { name: "an evening regular", when: "between 5 and 9 PM", has: (h: number) => h >= 17 && h < 21 },
    { name: "an afternoon watcher", when: "between noon and 5 PM", has: (h: number) => h >= 12 && h < 17 },
    { name: "an early bird", when: "before noon", has: (h: number) => h >= 4 && h < 12 },
  ].map((g) => ({ ...g, count: timed.filter((t) => g.has(t.hour)).length }));
  const top = [...groups].sort((a, b) => b.count - a.count)[0];
  if (top.count / timed.length < 0.4) return null;
  return {
    heading: "Night owl or early bird",
    topic: "clock",
    big: top.name,
    say: `You're ${top.name}`,
    factKey: top.count === timed.length ? `all ${top.count}` : `${top.count} of your ${timed.length}`,
    fact: `You started ${top.count === timed.length ? `all ${top.count} of your` : `${top.count} of your ${timed.length}`} ${nounFor(timed.map((t) => t.row), timed.length)} ${top.when}.`,
    posterPath: null,
    sessionIds: timed.filter((t) => top.has(t.hour)).map((t) => t.row.id),
    pictures: picturesOf(timed.filter((t) => top.has(t.hour)).map((t) => t.row)),
  };
}

/** The last slide of a month or year: the top three posters, big. */
export function summarySlide(rows: StatRow[], label: string, when: string): Slide | null {
  const stats = computeStats(rows, null);
  if (stats.viewings < 2) return null;
  const posters = stats.topTitles.map((t) => rows.find((r) => r.title === t.label)?.posterPath ?? null).filter((p): p is string => p !== null);
  return {
    heading: label,
    big: "That's a wrap",
    say: `That's a wrap${when.replace(" in ", " on ")}`,
    posterPath: null,
    sessionIds: rows.map((r) => r.id),
    design: { type: "summary", posters: [...new Set(posters)].slice(0, 3) },
  };
}

/** Every kind of extra slide for a month or year, or the few that suit "On this day". */
function makersFor(rows: StatRow[], kind: StoryKind, period: string): (() => Slide | null)[] {
  const time = () => timeSlide(rows, kind, period);
  const clock = () => clockSlide(rows);
  if (kind === "day") return [time, () => eraSlide(rows), () => personSlide(rows), clock];
  return [time, () => eraSlide(rows), () => weekSlide(rows), () => streakSlide(rows), () => personSlide(rows), clock];
}

/** All the extra slides the log has enough for, whether or not they are picked this time. */
export const everyExtraSlide = (rows: StatRow[], kind: StoryKind, period: string): Slide[] =>
  makersFor(rows, kind, period).flatMap((make) => make() ?? []);

/**
 * Two or three extra slides picked at random for a month or year, one at most for "On this day", from the ones the log
 * has enough for. Each build picks again, so opening or refreshing a story gives a different mix.
 */
export function extraSlides(rows: StatRow[], kind: StoryKind, period: string, random: () => number = Math.random): Slide[] {
  const want = kind === "day" ? 1 : 2 + (random() < 0.5 ? 1 : 0);
  const out: Slide[] = [];
  for (const make of shuffled(makersFor(rows, kind, period), random)) {
    if (out.length >= want) break;
    const slide = make();
    if (slide) out.push(slide);
  }
  return out;
}
