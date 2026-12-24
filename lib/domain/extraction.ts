// lib/domain/extraction.ts
// What the AI reads off a ticket, and the cleaning that turns its reply into trustworthy data.
import { z } from "zod";
import { FORMAT_ADDONS, PRIMARY_FORMATS, type FormatAddon, type PrimaryFormat } from "./formats";
import { formatIn, screenInText, seatsInText, tidyScreen, tidySeats } from "./ticketText";

const CATEGORIES = ["Movie", "TV Show", "Concert", "Live Event"] as const;

const seatSchema = z.object({
  section: z.string().nullable().default(null),
  row: z.string().nullable().default(null),
  seat: z.string().nullable().default(null),
});

export const extractedDataSchema = z.object({
  category: z.enum(CATEGORIES).nullable(),
  /** The title as printed on the ticket, format words and all. */
  title: z.string().nullable(),
  /** Only the film or show's own name, for finding it on TMDB. */
  tmdbTitle: z.string().nullable().default(null),
  season: z.number().int().nullable(),
  episode: z.number().int().nullable(),
  episodeTitle: z.string().nullable(),
  location: z.string().nullable(),
  address: z.string().nullable(),
  auditorium: z.string().nullable(),
  date: z.string().nullable(),
  time: z.string().nullable(),
  seats: z.array(seatSchema),
  totalTickets: z.number().int(),
  primaryFormat: z.enum(PRIMARY_FORMATS).nullable(),
  addons: z.array(z.enum(FORMAT_ADDONS)),
});

export type ExtractedData = z.infer<typeof extractedDataSchema>;

export const DEFAULT_EXTRACTED_DATA: ExtractedData = {
  category: null,
  title: null,
  tmdbTitle: null,
  season: null,
  episode: null,
  episodeTitle: null,
  location: null,
  address: null,
  auditorium: null,
  date: null,
  time: null,
  seats: [],
  totalTickets: 1,
  primaryFormat: null,
  addons: [],
};

const NULL_WORDS = new Set(["unknown", "n/a", "na", "none", "null", "nil", "tbd", "not found", "not available", "not specified", "undefined", "-", "--", "\u2014"]);

/** Models often answer "Unknown" or "N/A" instead of null; treat those as missing. A number is as good as text: some send seat 12 as one. */
function cleanText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || NULL_WORDS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

function cleanInt(value: unknown): number | null {
  const n = typeof value === "string" && /^\s*\d{1,6}\s*$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) ? n : null;
}

/** "movie", "Film" or "TV series" as one of the app's own types. */
function cleanCategory(value: unknown): ExtractedData["category"] {
  const text = cleanText(value)?.toLowerCase();
  if (!text) return null;
  return CATEGORIES.find((c) => c.toLowerCase() === text)
    ?? (/movie|film|cinema/.test(text) ? "Movie" : /\btv\b|television|series|show|episode/.test(text) && !/live/.test(text) ? "TV Show" : /concert|music|gig/.test(text) ? "Concert" : /live|event|theat|play|comedy|sport/.test(text) ? "Live Event" : null);
}

/** Formats an AI also gives when it did not find one. */
const PLAIN_FORMATS = new Set<PrimaryFormat>(["Regular", "Standard", "Unknown"]);

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** A format as the app writes it, however the AI spelt it. */
function cleanFormat(value: unknown): PrimaryFormat | null {
  const text = cleanText(value);
  if (!text) return null;
  return PRIMARY_FORMATS.find((f) => plain(f) === plain(text)) ?? formatIn(text) ?? (/^(regular|standard)\b/i.test(text) ? "Regular" : null);
}

/** A date as YYYY-MM-DD; one written another way ("Dec 24, 2026", "2026/12/24") is turned into it, and anything else is kept as it is. */
function cleanDate(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(text);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  if (!/[a-z]/i.test(text) || !/\b\d{4}\b/.test(text)) return text;
  const read = new Date(text);
  return Number.isNaN(read.getTime()) ? text : `${read.getFullYear()}-${String(read.getMonth() + 1).padStart(2, "0")}-${String(read.getDate()).padStart(2, "0")}`;
}

/**
 * Turns an untrusted AI reply into a valid ExtractedData. Anything missing or malformed falls
 * back to a safe default instead of failing, so one odd field never loses the whole scan. Screens and seats come out in the
 * app's own form; when the AI left them out, `ticket` (the text it was given) is looked through for them.
 */
export function normalizeExtraction(raw: unknown, ticket = ""): ExtractedData {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const category = cleanCategory(obj.category);
  const kind = category ?? "Movie";
  const tickets = cleanInt(obj.totalTickets);

  const givenSeats: unknown[] = Array.isArray(obj.seats) ? obj.seats : typeof obj.seats === "string" ? [obj.seats] : [];
  const listed = givenSeats.flatMap((s): Parameters<typeof tidySeats>[0][number][] => {
    if (typeof s === "string" || typeof s === "number") {
      const typed = cleanText(s);
      return typed ? [typed] : [];
    }
    const seat = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    return [{ section: cleanText(seat.section), row: cleanText(seat.row), seat: cleanText(seat.seat) }];
  });
  const given = tidySeats(listed, tickets, kind);
  const seats = given.length > 0 ? given : seatsInText(ticket);

  const screen = cleanText(obj.auditorium) ?? screenInText(ticket);
  // The screen's name says more than "Regular" or nothing: "AVX 6" is UltraAVX. A movie ticket that names no format is a regular one.
  const named = cleanFormat(obj.primaryFormat);
  const primaryFormat = named && !PLAIN_FORMATS.has(named) ? named : (kind === "Movie" ? formatIn(screen) : null) ?? (named === "Unknown" ? null : named) ?? (kind === "Movie" ? "Regular" : null);

  const addons = [...new Set((Array.isArray(obj.addons) ? obj.addons : []).flatMap((a): FormatAddon[] => {
    const text = cleanText(a);
    const known = text && FORMAT_ADDONS.find((f) => plain(f) === plain(text));
    return known ? [known] : [];
  }))];

  return {
    category,
    title: cleanText(obj.title),
    tmdbTitle: cleanText(obj.tmdbTitle),
    season: cleanInt(obj.season),
    episode: cleanInt(obj.episode),
    episodeTitle: cleanText(obj.episodeTitle),
    location: cleanText(obj.location),
    address: cleanText(obj.address),
    auditorium: tidyScreen(screen, primaryFormat, kind),
    date: cleanDate(obj.date),
    time: cleanText(obj.time),
    seats,
    totalTickets: Math.max(1, tickets ?? (seats.length || 1)),
    primaryFormat,
    addons,
  };
}

/** True when nothing about the visit was read, so there is nothing worth filling in. */
export const isBlankTicket = (data: ExtractedData): boolean =>
  !data.title && !data.tmdbTitle && !data.location && !data.date && !data.time && !data.auditorium && data.seats.length === 0;
