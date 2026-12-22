// lib/domain/storyExtras.ts
// Extra story slides in the spirit of a year-end "wrapped": time in a fun comparison, your era, your favourite day, your
// longest streak, the person you saw most, a quick quiz and night owl or early bird. A few are picked at random each time
// a story is built, only from the ones your log has enough for, so stories differ. Month and year stories end on a
// summary card made for saving and sharing.
import { computeStats, formatDuration, type StatRow } from "./stats";
import { spokenDay } from "./dates";
import { nounFor, whenOf, type Slide, type StoryKind } from "./stories";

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

/** Ordinary things to measure the time against: how long one takes, in minutes, and the sentence for several. */
const COMPARISONS: [number, (n: number) => string][] = [
  [45, (n) => `You could have done ${n} loads of laundry in this time frame.`],
  [90, (n) => `You could have watched ${n} football matches in this time frame.`],
  [270, (n) => `You could have run ${n} marathons in this time frame.`],
  [420, (n) => `You could have flown from Toronto to London ${n} times in this time frame.`],
  [1440, (n) => `You could have stayed up for ${n} whole days.`],
];

/** A slow wall of posters behind a slide with no picture of its own; nothing when there are too few to fill it. */
function backdrop(rows: StatRow[]): Slide["design"] {
  const posters = postersOf(rows, 12);
  return posters.length >= 3 ? { type: "busy", posters } : undefined;
}

function timeSlide(rows: StatRow[], kind: StoryKind, period: string, random: () => number): Slide | null {
  const minutes = computeStats(rows, null).minutes;
  if (minutes < 60) return null;
  const fits = COMPARISONS.map(([each, say]) => ({ n: Math.round(minutes / each), say })).filter((c) => c.n >= 2 && c.n <= 40);
  if (fits.length === 0) return null;
  const pick = fits[Math.floor(random() * fits.length)];
  const time = minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`;
  return {
    heading: "Time watching",
    topic: "time",
    big: time,
    say: `You spent ${time} watching${whenOf(kind, period)}`,
    fact: pick.say(pick.n),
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
    say: `Your titles come from around ${average} on average`,
    fact: oldest.year < average ? `The oldest was ${oldest.title}, from ${oldest.year}.` : null,
    posterPath: oldest.posterPath,
    sessionIds: oldest.rows.map((r) => r.id),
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
    fact: `You watched ${most} of your ${dated.length} ${nounFor(dated, dated.length)} on a ${DAY_NAMES[top]}.`,
    posterPath: null,
    sessionIds: dated.filter((r) => new Date(`${r.watchedOn}T12:00`).getDay() === top).map((r) => r.id),
    design: { type: "week", counts: week, top: (top + 6) % 7 },
  };
}

/** The month that holds most of the streak, with the days something was watched and the days of the streak. */
function calendarOf(days: string[], start: string, end: string): Slide["design"] {
  const inStreak = days.filter((d) => d >= start && d <= end);
  const months = [...new Set(inStreak.map((d) => d.slice(0, 7)))];
  const count = (m: string) => inStreak.filter((d) => d.startsWith(m)).length;
  const month = months.sort((a, b) => count(b) - count(a))[0];
  const numbers = (list: string[]) => list.filter((d) => d.startsWith(month)).map((d) => Number(d.slice(8, 10)));
  return { type: "calendar", year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)), seen: numbers(days), streak: numbers(inStreak) };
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
    fact: `You kept it going from ${shortDay(start)} to ${shortDay(end)}.`,
    posterPath: null,
    sessionIds: during.map((r) => r.id),
    design: calendarOf(days, start, end),
  };
}

function personSlide(rows: StatRow[]): Slide | null {
  const titles = new Map<string, Set<string>>();
  for (const row of rows) for (const name of new Set([...row.directors, ...row.actors])) titles.set(name, (titles.get(name) ?? new Set()).add(row.mediaId));
  const [top, second] = [...titles].sort((a, b) => b[1].size - a[1].size);
  if (!top || top[1].size < 2 || (second && second[1].size === top[1].size)) return null;
  const theirs = rows.filter((r) => top[1].has(r.mediaId));
  const names = byTitle(theirs).map((t) => t.title);
  return {
    heading: "Seen the most of",
    topic: "person",
    big: top[0],
    say: `${top[0]} was part of ${top[1].size} of your titles`,
    fact: `You saw their work in ${names[0]} and ${names[1]}.`,
    posterPath: null,
    sessionIds: theirs.map((r) => r.id),
    design: { type: "person", name: top[0], posters: postersOf(theirs, 5) },
  };
}

function quizSlide(rows: StatRow[], random: () => number): Slide | null {
  const titles = byTitle(rows).filter((t) => t.posterPath !== null);
  const questions: Slide[] = [];

  // Which did you watch first? The first one, against two watched later.
  const dated = titles.filter((t) => isDay(t.rows[0].watchedOn));
  if (dated.length >= 3 && dated[0].rows[0].watchedOn !== dated[1].rows[0].watchedOn) {
    const choices = shuffled([dated[0], ...shuffled(dated.slice(1), random).slice(0, 2)], random);
    questions.push({
      heading: "Quick quiz",
      big: "Which did you watch first?",
      say: "Which did you watch first?",
      fact: null,
      posterPath: null,
      design: { type: "quiz", answer: choices.indexOf(dated[0]), choices: choices.map((t) => ({ title: t.title, posterPath: t.posterPath, note: shortDay(t.rows[0].watchedOn as string) })) },
    });
  }

  // Which did you rate highest? Only when one clearly comes top.
  const rated = titles
    .map((t) => ({ ...t, rating: Math.max(...t.rows.map((r) => r.rating ?? -1)) }))
    .filter((t) => t.rating >= 0)
    .sort((a, b) => b.rating - a.rating);
  if (rated.length >= 3 && rated[0].rating > rated[1].rating) {
    const choices = shuffled([rated[0], ...shuffled(rated.slice(1), random).slice(0, 2)], random);
    questions.push({
      heading: "Quick quiz",
      big: "Which did you rate highest?",
      say: "Which did you rate highest?",
      fact: null,
      posterPath: null,
      design: { type: "quiz", answer: choices.indexOf(rated[0]), choices: choices.map((t) => ({ title: t.title, posterPath: t.posterPath, note: `${t.rating}/10` })) },
    });
  }
  return questions.length ? questions[Math.floor(random() * questions.length)] : null;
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
    fact: `You started ${top.count} of your ${timed.length} ${nounFor(timed.map((t) => t.row), timed.length)} ${top.when}.`,
    posterPath: null,
    sessionIds: timed.filter((t) => top.has(t.hour)).map((t) => t.row.id),
    design: backdrop(rows),
  };
}

/** The last slide of a month or year: the top three posters, big, and the total time. */
export function summarySlide(rows: StatRow[], label: string, when: string): Slide | null {
  const stats = computeStats(rows, null);
  if (stats.viewings < 2) return null;
  const posters = stats.topTitles.map((t) => rows.find((r) => r.title === t.label)?.posterPath ?? null).filter((p): p is string => p !== null);
  return {
    heading: label,
    big: "That's a wrap",
    say: `That's a wrap${when.replace(" in ", " on ")}`,
    fact: stats.minutes > 0 ? `You spent ${formatDuration(stats.minutes)} watching.` : null,
    posterPath: null,
    sessionIds: rows.map((r) => r.id),
    design: { type: "summary", posters: [...new Set(posters)].slice(0, 3) },
  };
}

/** Every kind of extra slide for a month or year, or the few that suit "On this day". */
function makersFor(rows: StatRow[], kind: StoryKind, period: string, random: () => number): (() => Slide | null)[] {
  const time = () => timeSlide(rows, kind, period, random);
  const clock = () => clockSlide(rows);
  if (kind === "day") return [time, () => eraSlide(rows), () => personSlide(rows), clock];
  return [time, () => eraSlide(rows), () => weekSlide(rows), () => streakSlide(rows), () => personSlide(rows), () => quizSlide(rows, random), clock];
}

/** All the extra slides the log has enough for, whether or not they are picked this time. */
export const everyExtraSlide = (rows: StatRow[], kind: StoryKind, period: string): Slide[] =>
  makersFor(rows, kind, period, Math.random).flatMap((make) => make() ?? []);

/**
 * Two or three extra slides picked at random for a month or year, one at most for "On this day", from the ones the log
 * has enough for. Each build picks again, so opening or refreshing a story gives a different mix.
 */
export function extraSlides(rows: StatRow[], kind: StoryKind, period: string, random: () => number = Math.random): Slide[] {
  const want = kind === "day" ? 1 : 2 + (random() < 0.5 ? 1 : 0);
  const out: Slide[] = [];
  for (const make of shuffled(makersFor(rows, kind, period, random), random)) {
    if (out.length >= want) break;
    const slide = make();
    if (slide) out.push(slide);
  }
  return out;
}
