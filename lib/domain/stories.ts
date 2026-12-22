// lib/domain/stories.ts
// Short recaps of a day, month or year, built from the log. Nothing is stored; they are
// recalculated each time so they always match the current log.
import { MONTH_NAMES, computeStats, formatDuration, type StatRow } from "./stats";
import { spokenDay } from "./dates";
import { everyExtraSlide, extraSlides, summarySlide } from "./storyExtras";

export type StoryKind = "day" | "month" | "year";

/** How a slide is laid out beyond its plain poster, heading and number. */
export type SlideDesign =
  /** The favourite title big, with the runners-up smaller behind it, marked #2 and #3. */
  | { type: "podium"; ranked: { title: string; posterPath: string | null }[] }
  /** A map of the venue and a mosaic of posters from there. */
  | { type: "place"; name: string; posters: string[]; }
  /** Drawn symbols. */
  | { type: "format" }
  /** A tilted, slowly scrolling grid of everything from a busy stretch. */
  | { type: "busy"; posters: string[] }
  /** Stubs and posters scattered in a spiral round the number. */
  | { type: "tickets"; posters: string[] }
  /** A bar for each day of the week, Monday first, the favourite one lit. */
  | { type: "week"; counts: number[]; top: number }
  /** A row of lit days with the posters watched during them fanned out above. */
  | { type: "streak"; days: number; posters: string[] }
  /** Their photo, with posters of their titles fanned behind it. */
  | { type: "person"; name: string; posters: string[] }
  /** Three posters to tap; the right one is revealed with each one's answer under it. */
  | { type: "quiz"; choices: { title: string; posterPath: string | null; note: string }[]; answer: number }
  /** The whole story on one card: the top three with their posters, and the time, genre and place in one line. */
  | { type: "summary"; top: string[]; posters: string[]; details: string[] };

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
  /** One short extra fact from your own log, shown small under the sentence. Null when there is none. */
  fact?: string | null;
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

/** The period before: last month for "2026-11", last year for "2026". */
function periodBefore(kind: "month" | "year", period: string): string {
  const year = Number(period.slice(0, 4));
  if (kind === "year") return String(year - 1);
  const month = Number(period.slice(5, 7));
  return month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`;
}

/** "Oct 28": a full date without its year, since the story already says which month or year it is. */
const shortDay = (date: string | null) => (date && date.length === 10 ? spokenDay(date, false) : null);

/** " in November" or " in 2026", for the end of a sentence; nothing for "On this day". */
export function whenOf(kind: StoryKind, period: string): string {
  if (kind === "day") return "";
  return ` in ${kind === "year" ? period : MONTH_NAMES[Number(period.slice(5, 7)) - 1] ?? period}`;
}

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

/** The time it all took, and how this period compares with the one before. */
function overviewFact(all: StatRow[], rows: StatRow[], kind: "month" | "year", period: string, minutes: number): string | null {
  const time = minutes > 0 ? `About ${formatDuration(minutes)} in all` : null;
  const before = all.filter((row) => row.watchedOn?.startsWith(periodBefore(kind, period))).length;
  const last = kind === "month" ? "last month" : "last year";
  if (before > 0) {
    const diff = rows.length - before;
    const change = diff === 0 ? `the same number as ${last}` : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than ${last}`;
    return time ? `${time}, ${change}` : change[0].toUpperCase() + change.slice(1);
  }
  return time;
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
        fact: row.venue ? `At ${row.venue}` : times === 1 ? "Your only viewing of it so far" : `One of the ${times} times you have seen it`,
      };
    });
}

function periodSlides(all: StatRow[], kind: "month" | "year", period: string): Slide[] {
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
      fact: overviewFact(all, rows, kind, period, stats.minutes),
      // The most watched titles, if any have a poster; otherwise the slide stays plain.
      design: stats.topTitles.some((t) => posterOf(t.label))
        ? { type: "podium", ranked: stats.topTitles.slice(0, 3).map((t) => ({ title: t.label, posterPath: posterOf(t.label) })) }
        : undefined,
    },
  ];

  const again = stats.topTitles[0];
  if (again && again.value > 1) {
    const days = rows.filter((row) => row.title === again.label).map((row) => row.watchedOn).filter((d): d is string => !!d && d.length === 10).sort();
    const span = days.length > 1 && days[0] !== days[days.length - 1] ? `First on ${shortDay(days[0])}, last on ${shortDay(days[days.length - 1])}` : null;
    slides.push({ heading: "Watched the most", topic: "most", big: again.label, say: `You watched ${again.label} ${again.value} times`, fact: span, posterPath: posterOf(again.label), sessionIds: rows.filter((row) => row.title === again.label).map((row) => row.id), design: { type: "podium", ranked: stats.topTitles.slice(0, 3).map((t) => ({ title: t.label, posterPath: posterOf(t.label) })) } });
  }

  if (stats.venues[0]) {
    const there = rows.filter((row) => row.venue === stats.venues[0].label);
    const latest = [...there].sort((a, b) => (b.watchedOn ?? "").localeCompare(a.watchedOn ?? ""))[0];
    const place = stats.venues[0];
    const home = place.label.trim().toLowerCase() === "home";
    const often = place.value > 1 ? ` ${place.value} times` : "";
    slides.push({
      fact: `Most recently for ${latest.title}`,
      heading: "Favourite place",
      topic: "place",
      big: place.label,
      say: home ? `You watched at home${often}` : `You went to ${place.label}${often}`,
      posterPath: null,
      sessionIds: there.map((row) => row.id),
      design: { type: "place", name: stats.venues[0].label, posters: postersOf(there, 6) },
    });
  }
  if (stats.formats[0]) {
    slides.push({
      heading: "Favourite format",
      big: stats.formats[0].label,
      topic: "format",
      say: `You chose ${stats.formats[0].label}${stats.formats[0].value > 1 ? ` ${stats.formats[0].value} times` : ""}`,
      fact: `That's ${Math.round((stats.formats[0].value / rows.length) * 100)}% of your viewings`,
      posterPath: null,
      sessionIds: rows.filter((row) => row.format === stats.formats[0].label).map((row) => row.id),
      design: { type: "format" },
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
      const busiestDay = topDay && topCount > 1 ? `Your busiest day was ${shortDay(topDay)}, with ${plural(topCount, "viewing")}` : null;
      slides.push({ heading: "Busiest month", topic: "busy", big: name, say: `${name} was your biggest month, with ${plural(busiest.value, "viewing")}`, fact: busiestDay, posterPath: null, sessionIds: inMonth.map((row) => row.id), design: { type: "busy", posters: postersOf(inMonth, 12) } });
    }
  }

  if (stats.tickets > 0) {
    const withTickets = rows.filter((row) => (row.tickets ?? 0) > 0);
    const byVenue = new Map<string, number>();
    for (const row of withTickets) if (row.venue) byVenue.set(row.venue, (byVenue.get(row.venue) ?? 0) + (row.tickets ?? 0));
    const topVenue = [...byVenue].sort((a, b) => b[1] - a[1])[0];
    slides.push({ heading: "Tickets", topic: "tickets", big: plural(stats.tickets, "ticket"), say: `You collected ${plural(stats.tickets, "ticket")}${whenOf(kind, period)}`, fact: topVenue && byVenue.size > 1 ? `Most from ${topVenue[0]}` : null, posterPath: null, sessionIds: withTickets.map((row) => row.id), design: { type: "tickets", posters: postersOf(withTickets, 8) } });
  }
  return slides;
}

/** The viewings a story covers: that date in earlier years for "On this day", otherwise the month or year. */
function storyRows(rows: StatRow[], kind: StoryKind, period: string): StatRow[] {
  if (kind !== "day") return rows.filter((row) => row.watchedOn?.startsWith(period));
  const year = Number(period.slice(0, 4));
  return rows.filter((row) => row.watchedOn?.length === 10 && row.watchedOn.slice(5) === period.slice(5) && Number(row.watchedOn.slice(0, 4)) < year);
}

/**
 * The slides for one story; empty when the log has nothing for that period. The usual slides come first and stay in
 * order; a few extra ones picked at random are slotted in among them, and a month or year ends on its summary card.
 */
export function buildStory(rows: StatRow[], kind: StoryKind, period: string, random: () => number = Math.random): Slide[] {
  const core = kind === "day" ? daySlides(rows, period) : periodSlides(rows, kind, period);
  if (core.length === 0) return core;
  const these = storyRows(rows, kind, period);
  const slides = [...core];
  for (const extra of extraSlides(these, kind, period, random)) slides.splice(1 + Math.floor(random() * slides.length), 0, extra);
  const summary = kind === "day" ? null : summarySlide(these, storyTitle(kind, period), whenOf(kind, period));
  return summary ? [...slides, summary] : slides;
}

/**
 * Every sentence a story could show, whichever extra slides are picked this time, for the AI to word. Each has the key part
 * that must stay in it.
 */
export function storyFacts(rows: StatRow[], kind: StoryKind, period: string): { id: string; key: string; say: string }[] {
  const core = kind === "day" ? daySlides(rows, period) : periodSlides(rows, kind, period);
  if (core.length === 0) return [];
  const seen = new Set<string>();
  return [...core, ...everyExtraSlide(storyRows(rows, kind, period), kind, period)].flatMap((slide) => {
    if (!slide.topic || seen.has(slide.topic)) return [];
    seen.add(slide.topic);
    return [{ id: slide.topic, key: slide.big, say: slide.say }];
  }).slice(0, 20);
}
