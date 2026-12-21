// lib/domain/storyExtras.ts
// Extra story slides in the spirit of a year-end "wrapped": time in a fun comparison, your era, your favourite day, your
// longest streak, the person you saw most, a quick quiz and night owl or early bird. A few are picked at random each time
// a story is built, only from the ones your log has enough for, so stories differ. Month and year stories end on a
// summary card made for saving and sharing.
import { computeStats, formatDuration, type StatRow } from "./stats";
import { spokenDay } from "./dates";
import type { Slide } from "./stories";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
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

/** Ordinary things to measure the time against: how long one takes, in minutes, and what several are called. */
const COMPARISONS: [number, string][] = [
  [45, "loads of laundry"],
  [90, "football matches"],
  [270, "marathons at an easy pace"],
  [420, "flights from Toronto to London"],
  [480, "full nights of sleep"],
  [1440, "whole days"],
  [10080, "whole weeks"],
];

/** How many days the period has: 30 or so for a month, 365 or 366 for a year. */
function daysIn(period: string): number {
  const year = Number(period.slice(0, 4));
  if (period.length === 7) return new Date(year, Number(period.slice(5, 7)), 0).getDate();
  return new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
}

function timeSlide(rows: StatRow[], period: string, random: () => number): Slide | null {
  const minutes = computeStats(rows, null).minutes;
  if (minutes < 60) return null;
  const fits = COMPARISONS.map(([each, what]) => ({ n: Math.round(minutes / each), what })).filter((c) => c.n >= 2 && c.n <= 40);
  if (fits.length === 0) return null;
  const pick = fits[Math.floor(random() * fits.length)];
  const perDay = period.length === 10 ? 0 : Math.round(minutes / daysIn(period));
  return {
    heading: "Time watching",
    big: minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`,
    caption: `As long as ${pick.n} ${pick.what}`,
    fact: perDay >= 1 ? `About ${formatDuration(perDay)} a day` : null,
    posterPath: null,
    sessionIds: rows.map((r) => r.id),
  };
}

function eraSlide(rows: StatRow[]): Slide | null {
  const titles = byTitle(rows).map((t) => ({ ...t, year: t.rows[0].releaseYear })).filter((t): t is typeof t & { year: number } => t.year !== null);
  if (titles.length < 3) return null;
  const average = Math.round(titles.reduce((sum, t) => sum + t.year, 0) / titles.length);
  const oldest = [...titles].sort((a, b) => a.year - b.year)[0];
  return {
    heading: "Your era",
    big: String(average),
    caption: "The average year your titles came out",
    fact: oldest.year < average ? `The oldest was ${oldest.title}, from ${oldest.year}` : null,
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
  const none = DAY_NAMES.filter((_, i) => counts[i] === 0);
  const fewest = DAY_NAMES[counts.indexOf(Math.min(...counts))];
  return {
    heading: "Favourite day",
    big: `${DAY_NAMES[top]}s`,
    caption: `${most} of your ${dated.length} viewings`,
    fact: none.length === 1 ? `None on a ${none[0]}` : none.length === 0 ? `Fewest on ${fewest}s` : null,
    posterPath: null,
    sessionIds: dated.filter((r) => new Date(`${r.watchedOn}T12:00`).getDay() === top).map((r) => r.id),
    design: { type: "week", counts: week, top: (top + 6) % 7 },
  };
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
    caption: `${shortDay(start)} to ${shortDay(end)}`,
    fact: `${plural(during.length, "viewing")} during it`,
    posterPath: null,
    sessionIds: during.map((r) => r.id),
    design: { type: "streak", days: best.length, posters: postersOf(during, 7) },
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
    big: top[0],
    caption: `In ${top[1].size} of your titles`,
    fact: names.length === 2 ? `${names[0]} and ${names[1]}` : `Including ${names[0]} and ${names[1]}`,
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
      caption: null,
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
      caption: null,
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
    { name: "Night owl", when: "after 9 PM", has: (h: number) => h >= 21 || h < 4 },
    { name: "Evening regular", when: "between 5 and 9 PM", has: (h: number) => h >= 17 && h < 21 },
    { name: "Afternoon watcher", when: "between noon and 5 PM", has: (h: number) => h >= 12 && h < 17 },
    { name: "Early bird", when: "before noon", has: (h: number) => h >= 4 && h < 12 },
  ].map((g) => ({ ...g, count: timed.filter((t) => g.has(t.hour)).length }));
  const top = [...groups].sort((a, b) => b.count - a.count)[0];
  if (top.count / timed.length < 0.4) return null;
  // The latest start counts the small hours as later than the evening.
  const latest = [...timed].sort((a, b) => ((b.hour + 20) % 24) - ((a.hour + 20) % 24))[0];
  return {
    heading: "Night owl or early bird",
    big: top.name,
    caption: `${top.count} of ${timed.length} started ${top.when}`,
    fact: `Your latest start was ${latest.row.time?.trim()}, for ${latest.row.title}`,
    posterPath: null,
    sessionIds: timed.filter((t) => top.has(t.hour)).map((t) => t.row.id),
  };
}

/** The last slide of a month or year: the top five, the time, the top genre and place on one card. */
export function summarySlide(rows: StatRow[], label: string): Slide | null {
  const stats = computeStats(rows, null);
  if (stats.viewings < 2) return null;
  const top = stats.topTitles.slice(0, 5).map((t) => t.label);
  return {
    heading: label,
    big: "That's a wrap",
    caption: null,
    fact: null,
    posterPath: null,
    sessionIds: rows.map((r) => r.id),
    design: {
      type: "summary",
      top,
      posters: top.map((title) => rows.find((r) => r.title === title)?.posterPath ?? null).filter((p): p is string => p !== null).slice(0, 3),
      time: formatDuration(stats.minutes),
      viewings: stats.viewings,
      genre: stats.genres[0]?.label ?? null,
      place: stats.venues[0]?.label ?? null,
    },
  };
}

/**
 * Two or three extra slides picked at random for a month or year, one at most for "On this day", from the ones the log
 * has enough for. Each build picks again, so opening or refreshing a story gives a different mix.
 */
export function extraSlides(rows: StatRow[], kind: "day" | "month" | "year", period: string, random: () => number = Math.random): Slide[] {
  const makers: (() => Slide | null)[] =
    kind === "day"
      ? [() => timeSlide(rows, period, random), () => eraSlide(rows), () => personSlide(rows), () => clockSlide(rows)]
      : [
          () => timeSlide(rows, period, random),
          () => eraSlide(rows),
          () => weekSlide(rows),
          () => streakSlide(rows),
          () => personSlide(rows),
          () => quizSlide(rows, random),
          () => clockSlide(rows),
        ];
  const want = kind === "day" ? 1 : 2 + (random() < 0.5 ? 1 : 0);
  const out: Slide[] = [];
  for (const make of shuffled(makers, random)) {
    if (out.length >= want) break;
    const slide = make();
    if (slide) out.push(slide);
  }
  return out;
}
