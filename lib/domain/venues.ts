// lib/domain/venues.ts
import { z } from "zod";
import { idSchema } from "./primitives";

export const VENUE_TYPES = ["cinema", "theatre", "arena", "stadium", "club", "festival", "home", "other"] as const;
export const venueTypeSchema = z.enum(VENUE_TYPES);

/** A place the user watched something; coordinates feed the venue globe. */
export const venueSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  type: venueTypeSchema,
  address: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
});
export type Venue = z.infer<typeof venueSchema>;

/**
 * How to search for a venue's position, most exact first: the address alone (the way the suggestion
 * list showed it), then the name with the address, then the name alone. Repeating the name inside
 * the address made a search that found nothing.
 */
export function placeQueries(name: string, address: string | null): { addresses: string[]; name: string } {
  const text = (address ?? "").trim();
  if (!text) return { addresses: [], name };
  const withName = text.toLowerCase().startsWith(name.trim().toLowerCase()) ? text : `${name}, ${text}`;
  return { addresses: [...new Set([text, withName])], name };
}

/** Long and short forms in street addresses, so "1 Lane Street" and "1 Lane St." are read as the same. */
const STREET_WORDS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", road: "rd", boulevard: "blvd", drive: "dr", lane: "ln", court: "ct", place: "pl",
  crescent: "cres", parkway: "pkwy", highway: "hwy", square: "sq", terrace: "ter", circle: "cir", trail: "trl",
  east: "e", west: "w", north: "n", south: "s",
};

/**
 * The street part of an address with its number, without the city, province or postal code after it. The map services put the
 * place's own name first and may write the number by itself ("Fancy Theatre, 1, Lane Street, Toronto"): that gives "1 Lane Street".
 */
export function streetOf(address: string | null | undefined, name?: string | null): string {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  // A number by itself only counts near the front; further on it is a postal code.
  const at = parts.findIndex((p, i) => (/^\d+[a-z]?([-–/]\d+[a-z]?)?$/i.test(p) ? i < 2 && i + 1 < parts.length : /^\d/.test(p)));
  if (at >= 0) return /\s/.test(parts[at]) ? parts[at] : `${parts[at]} ${parts[at + 1] ?? ""}`.trim();
  const named = name && parts.length > 1 && parts[0].toLowerCase() === name.trim().toLowerCase();
  return parts[named ? 1 : 0] ?? "";
}

/**
 * An address reduced to its street part for comparing: capitals and punctuation ignored, and St and Street the same.
 * Empty when there is nothing to compare.
 */
export function addressKey(address: string | null | undefined): string {
  return streetOf(address)
    .toLowerCase()
    .replace(/[.#'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => STREET_WORDS[w] ?? w)
    .join(" ");
}
