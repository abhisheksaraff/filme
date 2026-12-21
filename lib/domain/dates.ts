// lib/domain/dates.ts
// Today's date as your device shows it. Taking it from toISOString() gives the UTC date, which in Toronto turns over at 7pm,
// so a viewing logged in the evening would be dated tomorrow.

/** The day of `at` (now by default) in your own time zone, as YYYY-MM-DD. */
export function localDay(at: Date = new Date()): string {
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
