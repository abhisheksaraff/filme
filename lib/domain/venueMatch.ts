// lib/domain/venueMatch.ts
// Finds which of your own places a ticket is for, whatever way it writes the name and address. Clear matches are settled here;
// the ones that only look alike are handed back as a short list for the AI to choose from.
import { addressKey } from "./venues";

export interface KnownPlace {
  name: string;
  address: string | null;
  type: string;
}

/** Words that say what kind of place it is, not which one. */
const FILLER = new Set(["the", "a", "an", "and", "at", "of", "in", "cinema", "cinemas", "theatre", "theatres", "theater", "theaters", "movies", "movie", "multiplex", "vip", "imax", "ultraavx", "avx", "le", "la", "les", "et"]);
/** The most places the AI is asked to choose from. */
const SHORT_LIST = 6;

const wordsOf = (text: string): string[] =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** The words that tell a place apart; all of them when nothing else would be left. */
export function nameWords(name: string): Set<string> {
  const all = wordsOf(name);
  const telling = all.filter((w) => !FILLER.has(w));
  return new Set(telling.length > 0 ? telling : all);
}

const streetNumber = (address: string | null | undefined): string | null => /^\d+/.exec(addressKey(address))?.[0] ?? null;

/** The address when the ticket really shows it, otherwise "": an AI may fill in one it only believes to be right. */
export function shownAddress(address: string, ticket: string): string {
  const key = addressKey(address);
  if (!key) return "";
  const shown = new Set(wordsOf(ticket));
  const proof = streetNumber(address) ?? key.split(" ").sort((a, b) => b.length - a.length)[0];
  return shown.has(proof) ? address : "";
}

/** `sure` is the place it is; `maybe` the ones worth asking about, likeliest first. `places` come most recently used first. */
export function matchPlace<T extends KnownPlace>(name: string, address: string, places: readonly T[]): { sure: T | null; maybe: T[] } {
  const key = addressKey(address);
  const words = nameWords(name);
  const shared = (p: T) => {
    const own = nameWords(p.name);
    const same = [...own].filter((w) => words.has(w)).length;
    return { same, all: same === own.size && same === words.size, share: same / Math.max(1, Math.min(own.size, words.size)) };
  };
  if (key) {
    const here = places.filter((p) => addressKey(p.address) === key);
    // Several of yours at one address: the one with the ticket's name, or else the one used last.
    if (here.length > 0) return { sure: here.find((p) => shared(p).all) ?? here[0], maybe: [] };
  }
  if (words.size === 0) return { sure: null, maybe: [] };

  // A home is only ever known by its address.
  const out = places.filter((p) => p.type !== "home");
  const number = streetNumber(address);
  const elsewhere = (p: T) => number !== null && streetNumber(p.address) !== null && streetNumber(p.address) !== number;
  const named = out.filter((p) => shared(p).all);
  const fits = named.filter((p) => !elsewhere(p));
  if (fits.length === 1 && named.length === 1) return { sure: fits[0], maybe: [] };
  const maybe = out
    .map((p) => ({ p, ...shared(p), away: elsewhere(p), near: number !== null && streetNumber(p.address) === number }))
    .filter((c) => c.near || c.share >= 0.5)
    .sort((a, b) => Number(b.near) - Number(a.near) || Number(b.all) - Number(a.all) || Number(a.away) - Number(b.away) || b.share - a.share)
    .slice(0, SHORT_LIST)
    .map((c) => c.p);
  return { sure: null, maybe };
}
