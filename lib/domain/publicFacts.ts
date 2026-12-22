// lib/domain/publicFacts.ts
// Fun facts that set your watching beside everyone else's, on top of the ones in factLibrary.ts. Every number is from the source
// named beside it, and the sums are done here.
import type { StatRow } from "./stats";
import type { StoryKind } from "./stories";
import { timeFacts, type FunFact } from "./factLibrary";

export type { FunFact } from "./factLibrary";

/** Average hours a day in one year, everyone aged 15 and over, from the American Time Use Survey (bls.gov/tus). */
export interface PublicHours {
  year: number;
  tv: number;
  sleep: number;
  eating: number;
  leisure: number;
}

/** The survey's 2025 results, used until newer ones have been fetched. */
export const BUILT_IN_HOURS: PublicHours = { year: 2025, tv: 2.61, sleep: 9.03, eating: 1.21, leisure: 5.16 };

/** American Time Use Survey, 2025: bls.gov/opub/ted/2026 (reading for personal interest). */
const READING = { year: 2025, minutes: 16 };
/** Telefilm Canada, "Moviegoing in Canada in 2024": Canadians aged 13 and over. */
const MOVIEGOING = { year: 2024, ticketsEach: 1.6, wentPercent: 62, tenOrMorePercent: 12 };
/** Statistics Canada, "Motion picture theatres, 2024". */
const TICKET_PRICE = { year: 2024, dollars: 12.57 };
/** Pew Research Center, March 2026: American adults who saw a movie in a theatre in the past year, asked in summer 2025. */
const AMERICANS = { year: 2025, wentPercent: 53 };

/** A number of days, in years once there are too many to picture. */
const daysOf = (n: number) => (n >= 730 ? `${Math.round(n / 365).toLocaleString("en")} years` : `${n} days`);

/** Where a fact about other people comes from, for the credits; the others are plain sums. */
export const factSource = (id: string): string | null =>
  !id.startsWith("fact-") ? null
    : ["fact-tv", "fact-sleep", "fact-eating", "fact-leisure", "fact-reading"].includes(id) ? "Averages: US Bureau of Labor Statistics"
    : id === "fact-americans" ? "Survey: Pew Research Center"
    : id === "fact-price" ? "Ticket price: Statistics Canada"
    : "Moviegoing: Telefilm Canada";

/** The facts that make sense for these viewings, each only when its numbers say something. Each is one short, complete thought. */
export function funFacts(rows: StatRow[], minutes: number, kind: StoryKind, hours: PublicHours): FunFact[] {
  const movies = rows.filter((row) => row.category === "Movie").reduce((sum, row) => sum + (row.minutes ?? (row.runtime ?? 0) * row.episodes), 0);
  const out: FunFact[] = timeFacts(minutes, movies);
  const add = (id: string, key: string, say: string) => out.push({ id: `fact-${id}`, group: "people", key, say });
  const watched = minutes / 60;
  const time = minutes < 120 ? `${minutes} minutes` : `${Math.round(watched).toLocaleString("en")} hours`;
  const visits = rows.filter((row) => row.category === "Movie" && row.place === "cinema").length;

  const tv = Math.round(watched / hours.tv);
  if (tv >= 2) add("tv", daysOf(tv), `The average person takes ${daysOf(tv)} to watch ${time} of TV.`);
  const sleep = Math.round(watched / hours.sleep);
  if (sleep >= 2) add("sleep", `${sleep.toLocaleString("en")} nights`, `The average person sleeps ${time} in ${sleep.toLocaleString("en")} nights.`);
  const eating = Math.round(watched / hours.eating);
  if (eating >= 3) add("eating", daysOf(eating), `The average person takes ${daysOf(eating)} to spend ${time} eating.`);
  const leisure = Math.round(watched / hours.leisure);
  if (leisure >= 2) add("leisure", daysOf(leisure), `The average person takes ${daysOf(leisure)} to get ${time} of free time.`);
  const reading = Math.round(minutes / READING.minutes);
  if (reading >= 10) add("reading", daysOf(reading), `The average person takes ${daysOf(reading)} to read for ${time}.`);

  if (kind === "day" || visits < 3) return out;
  const went = `${visits.toLocaleString("en")} times`;
  add("tickets", went, `The average Canadian buys about ${Math.round(MOVIEGOING.ticketsEach)} movie tickets a year. You went ${went}.`);
  add("stayed-home", went, `${100 - MOVIEGOING.wentPercent}% of Canadians did not go to the movies all year. You went ${went}.`);
  add("americans", went, `Only ${AMERICANS.wentPercent}% of Americans go to the movies in a year. You went ${went}.`);
  const dollars = `$${Math.round(visits * TICKET_PRICE.dollars).toLocaleString("en")}`;
  add("price", dollars, `Your trips to the movies cost about ${dollars} at the average ticket price.`);
  if (kind === "year" && visits >= 10) add("top", `${MOVIEGOING.tenOrMorePercent}%`, `You are in the ${MOVIEGOING.tenOrMorePercent}% of Canadians who go to the movies 10 or more times a year.`);
  return out;
}

const SHOWN_KEY = "filme-story-facts-shown";

/** When each fact was last on screen, by its id. */
function lastShown(): Record<string, number> {
  try {
    const all = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "{}") as unknown;
    return all && typeof all === "object" ? (all as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * The story's own fact when it already has one that still fits. Otherwise one at random from those not seen yet, or, once all have
 * been, from the ones not seen for the longest.
 */
export function pickFact(facts: FunFact[], own: string | null = null): FunFact | null {
  if (facts.length === 0) return null;
  const kept = facts.find((f) => f.id === own);
  if (kept) return kept;
  const shown = lastShown();
  const unseen = facts.filter((f) => !(f.id in shown));
  const from = unseen.length > 0 ? unseen : [...facts].sort((a, b) => shown[a.id] - shown[b.id]).slice(0, Math.max(3, Math.ceil(facts.length / 4)));
  // First a sort of fact, then one of that sort, so the long lists do not crowd out the short ones.
  const groups = [...new Set(from.map((f) => f.group))];
  const group = groups[Math.floor(Math.random() * groups.length)];
  const same = from.filter((f) => f.group === group);
  return same[Math.floor(Math.random() * same.length)];
}

/** Notes that a fact was on screen just now. */
export function noteFact(id: string): void {
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify({ ...lastShown(), [id]: Date.now() }));
  } catch {
    // It may come up again sooner.
  }
}
