// lib/domain/publicFacts.ts
// Fun facts that set your watching beside everyone else's. Every number is from the source named beside it, and the sums are
// done here; the AI only words the sentence. Saved numbers name their year, so they stay true as they age.
import type { StatRow } from "./stats";
import type { StoryKind } from "./stories";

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

export interface FunFact {
  id: string;
  /** The part the AI must keep word for word. */
  key: string;
  say: string;
}

const days = (n: number) => `${n} days`;

/** The facts that make sense for these viewings; each only when its numbers say something. */
export function funFacts(rows: StatRow[], minutes: number, kind: StoryKind, hours: PublicHours): FunFact[] {
  const out: FunFact[] = [];
  const add = (id: string, key: string, say: string) => out.push({ id: `fact-${id}`, key, say });
  const watched = minutes / 60;
  const cinema = rows.filter((row) => row.category === "Movie" && row.place === "cinema");
  const visits = cinema.length;
  const avg = `In ${hours.year}, the average American`;

  const tv = Math.round(watched / hours.tv);
  if (tv >= 2) add("tv", days(tv), `${avg} took ${days(tv)} to watch that much TV.`);
  const sleep = Math.round(watched / hours.sleep);
  if (sleep >= 2) add("sleep", `${sleep} nights`, `${avg} took ${sleep} nights to spend that long asleep.`);
  const eating = Math.round(watched / hours.eating);
  if (eating >= 3) add("eating", days(eating), `${avg} took ${days(eating)} to spend that long eating.`);
  const leisure = Math.round(watched / hours.leisure);
  if (leisure >= 2) add("leisure", days(leisure), `${avg} took ${days(leisure)} to get that much free time.`);
  const reading = Math.round((watched * 60) / READING.minutes);
  if (reading >= 10) add("reading", days(reading), `In ${READING.year}, the average American took ${days(reading)} to spend that long reading.`);

  if (kind === "day") return out;
  const went = `${visits} times`;
  if (visits >= 3) {
    add("tickets", went, `You went to the movies ${went}. The average Canadian bought about ${Math.round(MOVIEGOING.ticketsEach)} tickets in all of ${MOVIEGOING.year}.`);
    add("stayed-home", went, `You went to the movies ${went}. In ${MOVIEGOING.year}, ${100 - MOVIEGOING.wentPercent}% of Canadians did not go once.`);
    add("americans", went, `You went to the movies ${went}. In a ${AMERICANS.year} survey, only ${AMERICANS.wentPercent}% of American adults had gone in the past year.`);
    const dollars = `$${Math.round(visits * TICKET_PRICE.dollars)}`;
    add("price", dollars, `At Canada's average ticket price in ${TICKET_PRICE.year}, your trips to the movies add up to about ${dollars}.`);
  }
  if (kind === "year" && visits >= 10) {
    add("top", `${MOVIEGOING.tenOrMorePercent}%`, `Only ${MOVIEGOING.tenOrMorePercent}% of Canadians went to the movies 10 or more times in ${MOVIEGOING.year}, and you went ${went}.`);
  }
  return out;
}

const RECENT_KEY = "filme-story-facts";
const REMEMBER = 4;

/** One of the facts, not one of the last few shown while there are others. */
export function pickFact(facts: FunFact[]): FunFact | null {
  if (facts.length === 0) return null;
  let recent: string[] = [];
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    if (Array.isArray(list)) recent = list.filter((x): x is string => typeof x === "string");
  } catch {
    // Nothing remembered.
  }
  const fresh = facts.filter((f) => !recent.includes(f.id));
  const from = fresh.length > 0 ? fresh : facts;
  const pick = from[Math.floor(Math.random() * from.length)];
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([pick.id, ...recent.filter((id) => id !== pick.id)].slice(0, REMEMBER)));
  } catch {
    // The same one may come up again sooner.
  }
  return pick;
}
