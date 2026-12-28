// lib/venueMatch.ts
// After a scan: puts your own place, with your name and address for it, in the form when the ticket is for one of them.
import type { EntryDraft } from "@/components/entryDraft";
import { matchPlace, shownAddress } from "@/lib/domain/venueMatch";
import { normalizeVenueType } from "@/lib/domain/venueTypes";
import { devLog } from "@/lib/devLog";
import { services } from "@/lib/services";

/** Puts the place in the form, unless its name or address was changed by hand since the ticket was read. */
export function withPlace(current: EntryDraft, read: { location: string; address: string }, place: Partial<EntryDraft>): EntryDraft {
  const untouched = (now: string, was: string) => was === "" || now === was;
  return untouched(current.location, read.location) && untouched(current.address, read.address) ? { ...current, ...place } : current;
}

/** What to change in the form for the place the AI read as `location` and `address` in the ticket's text. */
export async function placeFromTicket(location: string, address: string, ticket: string): Promise<Partial<EntryDraft>> {
  if (!location.trim() && !address.trim()) return {};
  // Only an address that is on the ticket counts; one the AI filled in by itself is dropped.
  const shown = shownAddress(address, ticket);
  const own = await services.browse.usedVenues();
  if (!own.ok) return shown === address ? {} : { address: shown };
  const { sure, maybe } = matchPlace(location, shown, own.value);
  let mine = sure;
  if (!mine && maybe.length > 0) {
    const chosen = await services.ai.pickPlace(ticket, maybe.map((p) => ({ name: p.name, address: p.address })));
    if (chosen.ok && chosen.value !== null) mine = maybe[chosen.value] ?? null;
  }
  devLog("scan", `place "${location}": ${mine ? `your "${mine.name}"` : "a new one"}${sure ? "" : `, ${maybe.length} looked alike`}`);
  if (!mine) return shown === address ? {} : { address: shown };
  return { location: mine.name, address: mine.address ?? shown, venueType: normalizeVenueType(mine.lastType ?? mine.type), spot: null };
}
