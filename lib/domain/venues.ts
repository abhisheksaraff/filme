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
 * An address reduced to its street part for comparing: capitals and punctuation ignored, St and Street the same, and a city,
 * province or postal code after it left off. A place's own name at the front ("Fancy Theatre, 1 Lane St") is skipped too,
 * by starting at the first part with a street number. Empty when there is nothing to compare.
 */
export function addressKey(address: string | null | undefined): string {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const street = parts.find((p) => /^\d/.test(p)) ?? parts[0] ?? "";
  return street
    .toLowerCase()
    .replace(/[.#'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => STREET_WORDS[w] ?? w)
    .join(" ");
}

/** Whether two addresses are the same place, as far as their street parts go. */
export const sameAddress = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const ka = addressKey(a);
  return ka !== "" && ka === addressKey(b);
};
