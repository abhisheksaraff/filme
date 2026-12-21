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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
function ordinal(day: number): string {
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const end = teen ? "th" : day % 10 === 1 ? "st" : day % 10 === 2 ? "nd" : day % 10 === 3 ? "rd" : "th";
  return `${day}${end}`;
}

/** "Oct 6th, 2017"; a date known only to the month is "Oct 2017", only to the year "2017". `withYear` false leaves the year off a full date. */
export function spokenDay(date: string, withYear = true): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!m) return String(y);
  if (!d) return `${MONTHS[m - 1]} ${y}`;
  return withYear ? `${MONTHS[m - 1]} ${ordinal(d)}, ${y}` : `${MONTHS[m - 1]} ${ordinal(d)}`;
}

/** Whether a date (full, month or year) is still to come. */
const ahead = (date: string) => date > localDay().slice(0, date.length);

/**
 * The line under a title's name: "Released Oct 6th, 2017", or "Releases …" while it is still to come. With no words given
 * the date stands alone (a concert). Null when there is no date.
 */
export function dateLine(date: string | null | undefined, past: string, future: string): string | null {
  if (!date) return null;
  const words = ahead(date) ? future : past;
  return words ? `${words} ${spokenDay(date)}` : spokenDay(date);
}

/**
 * A season's run, from its episodes' air dates: "Aired Aug 11th – Sep 29th, 2013" (each year shown when it spans two),
 * "Aired Aug 11th, 2013" for one day, "Airing since …" while episodes are still to come, "Premieres …" before it starts.
 */
export function airedLine(airDates: readonly (string | null)[]): string | null {
  const known = airDates.filter((d): d is string => !!d && d.length === 10).sort();
  if (known.length === 0) return null;
  const first = known[0];
  const last = known[known.length - 1];
  if (ahead(first)) return `Premieres ${spokenDay(first)}`;
  if (ahead(last) || airDates.some((d) => !d)) return `Airing since ${spokenDay(first)}`;
  if (first === last) return `Aired ${spokenDay(first)}`;
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `Aired ${spokenDay(first, !sameYear)} – ${spokenDay(last)}`;
}
