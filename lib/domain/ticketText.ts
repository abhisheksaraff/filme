// lib/domain/ticketText.ts
// One way of writing screens and seats, whatever the ticket, the AI or a hand wrote: "AUD 7", "AVX 20", "IMAX" and "F-12",
// "102-D-1", "GA". Anything these rules do not recognise is kept as it was written, so tidying never loses a detail.
import { PRIMARY_FORMATS, type PrimaryFormat } from "./formats";
import type { SeatDetail } from "./sessions";

/** Formats that say nothing about which room it was. */
const PLAIN = new Set<PrimaryFormat>(["Regular", "Standard", "Live", "Unknown", "Drive-In", "Planetarium / Dome", "Archival / Repertory"]);
/** Other ways a format is written, and the short name its screen goes by. */
const SPELLINGS: Partial<Record<PrimaryFormat, { also?: string; short: string }>> = {
  UltraAVX: { also: "ultra\\s*avx|avx", short: "AVX" },
  "Dolby Cinema": { also: "dolby\\s+cinema(?!\\s+atmos)", short: "DOLBY" },
  "ICE Immersive": { also: "ice\\s+immersive|ice", short: "ICE" },
  ScreenX: { also: "screen\\s*x", short: "SCREENX" },
  "4DX": { also: "4\\s*dx", short: "4DX" },
  "Cineplex Clubhouse": { also: "cineplex\\s+clubhouse|clubhouse", short: "CLUBHOUSE" },
  "Cinemark XD": { also: "cinemark\\s+xd|xd", short: "XD" },
  "Laser ULTRA": { also: "laser\\s+ultra", short: "LASER ULTRA" },
};
/** A plain "AUD" on a ticket for one of these is the room of that name. */
const OWN_ROOM = new Set<PrimaryFormat>(["IMAX", "UltraAVX", "VIP", "Dolby Cinema", "4DX", "ScreenX"]);

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&").replace(/\s+/g, "\\s+");
const FORMATS = PRIMARY_FORMATS.filter((f) => !PLAIN.has(f))
  .map((format) => ({ format, short: SPELLINGS[format]?.short ?? format.toUpperCase(), pattern: new RegExp(`(?<![\\p{L}\\p{N}])(?:${SPELLINGS[format]?.also ?? escaped(format)})(?![\\p{L}])`, "iu") }))
  // The longest name first, so "Laser ULTRA" is not taken for a shorter one inside it.
  .sort((a, b) => b.format.length - a.format.length);

/** The screen format named in a text, however it is spelt; null when there is none. */
export function formatIn(text: string | null | undefined): PrimaryFormat | null {
  return (text && FORMATS.find((f) => f.pattern.test(text))?.format) || null;
}

/** Words that only say "a room follows". */
const ROOM = /(?<![\p{L}\p{N}])(auditorium|auditoria|audi|aud|screen|scrn|scr|theatre|theater|cinema|hall|house|room|salle|saal|sala)(?![\p{L}])\.?/giu;
/** Words that can stand beside a room's number without being part of its name. */
const EXTRAS = /(?<![\p{L}\p{N}])(number|num|no|nr|with|laser|digital|experience|the|in|3d|2d|4k|d[\s-]?box|dolby\s+atmos|atmos|recliners?)(?![\p{L}\p{N}])\.?/giu;

/**
 * A screen in the app's own form: capitals, a space and the number without leading zeros. `format` is the viewing's screen format,
 * which names the room when the ticket only says "Aud 4". Null only when there was nothing, or nothing but "AUD".
 */
export function tidyScreen(text: string | null | undefined, format: PrimaryFormat | null = null, category = "Movie"): string | null {
  const written = text?.replace(/\s+/g, " ").trim();
  if (!written) return null;
  // Home is a word the app itself uses, and a concert's hall or stage is a name.
  if (/^home$/i.test(written)) return "Home";
  const cinema = category !== "Concert" && category !== "Live Event";

  const plain = written.replace(/\([^)]*\)/g, " ").replace(/[#:,_/\\-]+/g, " ");
  const found = FORMATS.find((f) => f.pattern.test(plain));
  const unnamed = found ? plain.replace(found.pattern, " ") : plain;
  const saysRoom = unnamed.search(ROOM) >= 0;
  const rest = unnamed.replace(ROOM, " ").replace(EXTRAS, " ").replace(/\s+/g, " ").trim();
  // What is left is a number, perhaps with a letter ("7", "12A"), or the letter of a lettered room ("Screen B").
  const room = /^0*(\d{1,3})\s?([a-z]?)$/i.exec(rest);
  const id = room && Number(room[1]) > 0 ? `${Number(room[1])}${room[2].toUpperCase()}` : saysRoom && /^[a-z]$/i.test(rest) ? rest.toUpperCase() : null;

  if (rest !== "" && id === null) return written;
  if (found) return id ? `${found.short} ${id}` : found.short;
  if (!cinema && !/(?<![\p{L}])aud/iu.test(written)) return written;
  // A bare number is a screen; a bare letter, or no room word at all, was handled above.
  const name = format && OWN_ROOM.has(format) ? FORMATS.find((f) => f.format === format)?.short : undefined;
  if (id) return `${name ?? "AUD"} ${id}`;
  return name ?? null;
}

const LABELS = /(?<![\p{L}\p{N}])(sections?|sect?|rows?|rangée|seats?|siège|numbers?|no)(?![\p{L}])[.:]?/giu;
const GENERAL = /(?<![\p{L}\p{N}])(g\.?a\.?\d?|general\s+admission|gen\.?\s+adm(ission)?|unreserved|standing(\s+room(\s+only)?)?|open\s+seating|free\s+seating)(?![\p{L}])/iu;
/** The most seats one range such as "5-9" can stand for. */
const MOST = 20;

const part = (value: unknown): string => (value === null || value === undefined ? "" : String(value)).replace(LABELS, " ").replace(/[#:]/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
const noZeros = (text: string) => text.replace(/^0+(?=\d)/, "");
const isNumber = (text: string) => /^\d{1,4}[A-Z]?$/.test(text);
type Seat = { section: string | null; row: string | null; seat: string | null };
const seatOf = (section: string, row: string, seat: string): Seat => ({ section: noZeros(section) || null, row: noZeros(row) || null, seat: noZeros(seat) || null });

/** "F12", "F-12", "102-D-1" or "CC-G5" as its parts; null when it does not read as a seat. */
function split(text: string): [string, string, string] | null {
  const parts = text.split(/[\s\-–—/]+/).filter(Boolean).flatMap((p) => {
    // A row's letters and its number written together.
    const joined = /^([A-Z]{1,3})(\d{1,4}[A-Z]?)$/.exec(p);
    return joined ? [joined[1], joined[2]] : [p];
  });
  if (parts.length === 1) return isNumber(parts[0]) || /^[A-Z]{1,3}$/.test(parts[0]) ? ["", "", parts[0]] : null;
  if (parts.length === 2 && isNumber(parts[1])) return ["", parts[0], parts[1]];
  if (parts.length === 3 && isNumber(parts[2])) return [parts[0], parts[1], parts[2]];
  return null;
}

/** One entry, which can hold several seats ("G5,G6,G7", or seats "5-9" when that many tickets were bought). */
function readSeat(raw: SeatDetail | string, tickets: number | null, cinema: boolean): Seat[] {
  const given = typeof raw === "string" ? { section: "", row: "", seat: raw } : raw;
  const section = part(given.section), row = part(given.row), seat = part(given.seat);
  if (!section && !row && !seat) return [];

  // A cinema prints "General Admission" as the kind of ticket, so there it only counts when no real seat is given.
  const general = [given.section, given.row, given.seat].some((p) => GENERAL.test(String(p ?? "")));
  if (general) {
    const real = !GENERAL.test(row) && !GENERAL.test(seat) && row !== "" && isNumber(seat);
    if (cinema && real) return [seatOf("", row, seat)];
    const area = section.replace(GENERAL, " ").replace(/\s+/g, " ").trim();
    return [{ section: area || null, row: null, seat: "GA" }];
  }

  const list = seat.split(/\s*(?:,|;|&|\+|\bAND\b)\s*/).filter(Boolean);
  if (list.length === 0) return [seatOf(section, row, "")];

  const out: Seat[] = [];
  // A row or a section named once ("CC-G5,6,7") goes for the seats after it.
  let lastSection = section, lastRow = row;
  for (const item of list) {
    const range = /^([A-Z]{0,3})\s?(\d{1,4})\s*(?:-|–|—|TO)\s*([A-Z]{0,3})\s?(\d{1,4})$/.exec(item);
    if (range && (row || range[1]) && (range[3] === "" || range[3] === range[1])) {
      const from = Number(range[2]), to = Number(range[4]), count = to - from + 1;
      // Only a range that fits the tickets bought is one; "102-12" otherwise is a row and a seat.
      if (count > 1 && count <= MOST && (tickets === null ? row !== "" : count === tickets || count === tickets - list.length + 1)) {
        for (let n = from; n <= to; n++) out.push(seatOf(section, range[1] || row, String(n)));
        lastRow = range[1] || row;
        continue;
      }
    }
    const read = split(item);
    // It cannot be read as a seat, so it is kept whole.
    if (!read) out.push(seatOf(section, row, item));
    else {
      const [s, r, n] = read;
      // The seat box repeats the row ("F" and "F12"), or names one of its own.
      lastRow = r || lastRow;
      lastSection = s || lastSection;
      out.push(seatOf(lastSection, lastRow, n));
    }
  }
  return out;
}

const order = new Intl.Collator("en", { numeric: true }).compare;

/** Seats in the app's own form, each once and in order. `tickets` helps tell a range of seats from a row and a seat. */
export function tidySeats(seats: readonly (SeatDetail | string)[], tickets: number | null = null, category = "Movie"): Seat[] {
  const cinema = category !== "Concert" && category !== "Live Event";
  const all = seats.flatMap((s) => readSeat(s, tickets, cinema));
  const once = [...new Map(all.map((s) => [`${s.section}|${s.row}|${s.seat}`, s])).values()];
  return once.sort((a, b) => order(a.section ?? "", b.section ?? "") || order(a.row ?? "", b.row ?? "") || order(a.seat ?? "", b.seat ?? ""));
}

/** The screen printed in a ticket's text, for when the AI gave none. Only a room with its number is taken, never a guess. */
export function screenInText(text: string): string | null {
  const m = /(?<![\p{L}\p{N}])((?:ultra\s*avx|avx|imax|vip)\s*(?:aud(?:i|itorium)?\s*)?|aud(?:i|itorium)?\s*|screen\s*)[.:#\s]*(\d{1,2})(?![\p{L}\p{N}+:/.])/iu.exec(text);
  return m ? `${m[1]} ${m[2]}` : null;
}

/** The seats printed in a ticket's text, for when the AI gave none. */
export function seatsInText(text: string): Seat[] {
  const found: SeatDetail[] = [];
  for (const m of text.matchAll(/(?<![\p{L}])row[\s:#]*([A-Z]{1,3}|\d{1,3})[\s,|-]*seats?[\s:#]*(\d{1,3})(?![\p{L}\p{N}])/giu)) found.push({ row: m[1], seat: m[2] });
  if (found.length === 0) for (const m of text.matchAll(/(?<![\p{L}])(?:[Ss]eats?|SEATS?)[\s:#]*([A-Z]{1,2})\s?-?\s?(\d{1,3})(?![\p{L}\p{N}])/gu)) found.push({ row: m[1], seat: m[2] });
  return tidySeats(found);
}

interface Visit {
  category?: string;
  auditorium?: string | null;
  seats?: SeatDetail[];
  primaryFormat?: PrimaryFormat | null;
  totalTickets?: number | null;
}

/** A viewing with its screen and seats in the app's own form. Everything that is saved passes through here, whoever filled it in. */
export function tidyVisit<T extends Visit>(visit: T, category = visit.category ?? "Movie"): T {
  return {
    ...visit,
    ...(visit.auditorium !== undefined ? { auditorium: tidyScreen(visit.auditorium, visit.primaryFormat ?? null, category) } : {}),
    ...(visit.seats !== undefined ? { seats: tidySeats(visit.seats, visit.totalTickets ?? null, category) } : {}),
  };
}
