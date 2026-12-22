// lib/publicStats.ts
// The public averages behind the fun facts in stories: fetched the first time the app is opened each year, or when none are
// saved, and kept on the device. Until then, and whenever the service does not answer, the ones built in are used.
import { callFunction } from "@/lib/adapters/supabase/functions";
import { BUILT_IN_HOURS, type PublicHours } from "@/lib/domain/publicFacts";

const KEY = "filme-public-stats";

interface Saved {
  /** The year they were fetched in, which is later than the year they describe. */
  fetchedIn: number;
  hours: PublicHours;
}

const isHours = (v: unknown): v is PublicHours => {
  const o = v as Record<string, unknown> | null;
  return !!o && ["year", "tv", "sleep", "eating", "leisure"].every((k) => typeof o[k] === "number" && (o[k] as number) > 0);
};

function saved(): Saved | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    return value && typeof value.fetchedIn === "number" && isHours(value.hours) ? value : null;
  } catch {
    return null;
  }
}

/** The newest averages at hand. */
export function publicHours(): PublicHours {
  const mine = saved()?.hours;
  return mine && mine.year >= BUILT_IN_HOURS.year ? mine : BUILT_IN_HOURS;
}

/** Fetches this year's averages if that has not been done yet. A failure changes nothing, and the next opening tries again. */
export async function refreshPublicStats(): Promise<void> {
  const thisYear = new Date().getFullYear();
  if (saved()?.fetchedIn === thisYear) return;
  const res = await callFunction<PublicHours>("public-stats", {});
  if (!res.ok || !isHours(res.value)) return;
  const { year, tv, sleep, eating, leisure } = res.value;
  try {
    localStorage.setItem(KEY, JSON.stringify({ fetchedIn: thisYear, hours: { year, tv, sleep, eating, leisure } } satisfies Saved));
  } catch {
    // Not saved; the built-in ones do.
  }
}
