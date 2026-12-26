// lib/domain/dateRange.ts
// The choices of a Date Range filter. All but the custom one are counted back from today, so a saved "Past Week" is always the last seven days.

export const DATE_RANGES = [
  { id: "week", label: "Past Week" },
  { id: "month", label: "Past Month" },
  { id: "half", label: "Past 6 Months" },
  { id: "year", label: "Past Year" },
  { id: "custom", label: "Custom Range" },
] as const;

export type DateRange = (typeof DATE_RANGES)[number]["id"];

export interface DateChoice {
  /** Null for all dates. */
  range: DateRange | null;
  /** The custom dates, YYYY-MM-DD, or "" for no limit. */
  from: string;
  to: string;
}

export const ANY_DATE: DateChoice = { range: null, from: "", to: "" };

const MONTHS_BACK = { month: 1, half: 6, year: 12 } as const;
const pad = (n: number) => String(n).padStart(2, "0");

/** The first and last day a choice lets through, "" for no limit. `today` is YYYY-MM-DD. */
export function limitsOf({ range, from, to }: DateChoice, today: string): { from: string; to: string } {
  if (range === null) return { from: "", to: "" };
  if (range === "custom") return { from, to };
  const [y, m, d] = today.split("-").map(Number);
  if (range === "week") return { from: new Date(Date.UTC(y, m - 1, d - 6)).toISOString().slice(0, 10), to: today };
  const index = y * 12 + m - 1 - MONTHS_BACK[range];
  const [year, month] = [Math.floor(index / 12), index % 12];
  // The same day of that month, or its last day when it is shorter.
  return { from: `${year}-${pad(month + 1)}-${pad(Math.min(d, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))}`, to: today };
}

/** Which choice two plain dates amount to. */
export function rangeOf(from: string, to: string, today: string): DateRange | null {
  if (!from && !to) return null;
  return DATE_RANGES.find(({ id }) => {
    const limits = limitsOf({ range: id, from: "", to: "" }, today);
    return id !== "custom" && limits.from === from && limits.to === to;
  })?.id ?? "custom";
}
