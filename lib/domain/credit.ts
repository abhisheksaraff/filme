// lib/domain/credit.ts
// How much of a viewing belongs to a person, so one show with many episodes never crowds out the films. A film counts as 1 and so
// does a full season; someone in half of a season's episodes gets half of it, and one episode is its share of the season.

import type { StatRow } from "./stats";

export type CreditRole = "actors" | "directors";

/** A viewing's own size, and the part of it each person was in. */
export interface Credit {
  weight: number;
  actors: Record<string, number>;
  directors: Record<string, number>;
}

/** A season or episode that was watched, with its people. */
export interface WatchedPart {
  /** Episodes in the season. */
  total: number;
  /** `counts` is false for the ones billed too low for the statistics; they can still be found by name. */
  people: { name: string; role: "actor" | "director"; episodes: number; counts: boolean }[];
}

/** An episode of a season whose length is not known yet is taken as one of ten. */
const USUAL_SEASON = 10;

/** The people of a show viewing and their shares: one part for a season or an episode, one per season for a whole series. */
export function creditFor(parts: WatchedPart[], episode: boolean): Pick<StatRow, "actors" | "directors" | "credit"> {
  const credit: Credit = { weight: 0, actors: {}, directors: {} };
  const names = { actors: new Set<string>(), directors: new Set<string>() };
  for (const part of parts) {
    const total = Math.max(1, part.total);
    credit.weight += episode ? 1 / total : 1;
    for (const p of part.people) {
      const role: CreditRole = p.role === "actor" ? "actors" : "directors";
      names[role].add(p.name);
      if (p.counts) credit[role][p.name] = (credit[role][p.name] ?? 0) + Math.min(1, (episode ? 1 : p.episodes) / total);
    }
  }
  return { actors: [...names.actors], directors: [...names.directors], credit };
}

/** What a viewing counts for as a whole. */
export function weightOf(row: StatRow): number {
  if (row.credit) return row.credit.weight;
  return row.category === "TV Show" && row.scope === "episode" ? 1 / USUAL_SEASON : 1;
}

/** What a viewing counts for one of its people. */
export function shareOf(row: StatRow, role: CreditRole, name: string): number {
  return row.credit ? row.credit[role][name] ?? 0 : weightOf(row);
}
