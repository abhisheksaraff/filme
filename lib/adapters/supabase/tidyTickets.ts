// lib/adapters/supabase/tidyTickets.ts
// Puts the screens and seats of older viewings into the app's own form. New ones are tidied as they are saved.
import { tidyVisit } from "@/lib/domain/ticketText";
import { getSupabase } from "./client";
import { allRows } from "./scopePeople";

/** How many records were changed, or null when some could not be, so it is tried again next time. Running it twice changes nothing more. */
export async function tidyOldTickets(): Promise<number | null> {
  const db = getSupabase();
  let changed = 0;
  let failed = false;

  const viewings = await allRows<Record<string, unknown>>((from, to) =>
    db.from("watch_sessions").select("id, auditorium, seats, primary_format, total_tickets, media:media_items(category)").order("id").range(from, to));
  if (!viewings) return null;
  for (const row of viewings) {
    const media = (Array.isArray(row.media) ? row.media[0] : row.media) as { category: string } | null;
    const before = { auditorium: row.auditorium as string | null, seats: (row.seats ?? []) as Parameters<typeof tidyVisit>[0]["seats"] };
    const { auditorium, seats } = tidyVisit({ ...before, primaryFormat: row.primary_format as never, totalTickets: row.total_tickets as number | null }, media?.category ?? "Movie");
    if (sameTicket(before, { auditorium, seats })) continue;
    const { error } = await db.from("watch_sessions").update({ auditorium, seats }).eq("id", row.id as string);
    if (error) failed = true;
    else changed++;
  }

  // The details you typed on completion cards.
  const cards = await allRows<Record<string, unknown>>((from, to) => db.from("tv_stack_edits").select("*").order("pass_key").range(from, to));
  for (const row of cards ?? []) {
    const fields = (row.fields ?? {}) as Parameters<typeof tidyVisit>[0];
    const tidy = tidyVisit(fields, row.collection_id ? "Movie" : "TV Show");
    if (sameTicket(fields, tidy)) continue;
    const col = row.collection_id ? "collection_id" : "media_id";
    const { error } = await db.from("tv_stack_edits").update({ fields: tidy }).eq(col, row[col] as string).eq("season", row.season as number).eq("pass_key", row.pass_key as string);
    if (error) failed = true;
    else changed++;
  }
  return failed || !cards ? null : changed;
}

/** Compared by what they say: the database gives a seat's fields back in its own order, and leaves out the empty ones. */
function sameTicket(a: Pick<Parameters<typeof tidyVisit>[0], "auditorium" | "seats">, b: typeof a): boolean {
  const seats = (t: typeof a) => (t.seats ?? []).map((s) => [s.section ?? "", s.row ?? "", s.seat ?? ""].join("|")).join(",");
  return (a.auditorium ?? null) === (b.auditorium ?? null) && seats(a) === seats(b);
}
