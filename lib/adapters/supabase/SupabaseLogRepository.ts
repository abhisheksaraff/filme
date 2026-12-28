// lib/adapters/supabase/SupabaseLogRepository.ts
// Writes a viewing across media_items, venues, watch_sessions, images and Storage.
import type { SupabaseClient } from "@supabase/supabase-js";
import { logEntrySchema, type LogEntry } from "@/lib/domain/entry";
import type { LastViewing } from "@/lib/domain/lastWatched";
import type { StatRow } from "@/lib/domain/stats";
import type { CatalogMatch } from "@/lib/ports/catalog";
import type { CollectionViewing, DeletedEntry, LogRepository, OwnHit, RecentEntry, TitleDetail, ViewingSummary } from "@/lib/ports/log";
import { fail, ok, type Result } from "@/lib/ports/result";
import { tidyVisit } from "@/lib/domain/ticketText";
import { getSupabase } from "./client";
import { allRows, coveredBy } from "./scopePeople";
import { putWithFallback, storeFor } from "@/lib/files";
import { lastHomeVenue } from "./venues";
import { defaultVenueType, effectiveVenueType, normalizeVenueType, type VenueType } from "@/lib/domain/venueTypes";


/** Escapes % and _ so a venue name is matched literally by ILIKE. */
const literal = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

const EXTENSION: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

/** Finds a title by its catalogue id, or saves it. Shared with the want-to-watch list. */
export async function findOrCreateMedia(
  db: SupabaseClient,
  entry: Pick<LogEntry, "category" | "title" | "media" | "mediaId">,
): Promise<Result<string>> {
  // Another viewing of a title already in your log (a concert, a custom title) goes on that title.
  if (entry.mediaId) return ok(entry.mediaId);
  const media = entry.media;
  if (media) {
    const found = await db
      .from("media_items").select("id").eq("category", entry.category).eq("tmdb_id", media.tmdbId).maybeSingle();
    if (found.error) return fail("Could not look up the title.");
    if (found.data) return ok(found.data.id as string);
  }

  const inserted = await db
    .from("media_items")
    .insert({
      source: media ? "tmdb" : "custom",
      tmdb_id: media?.tmdbId ?? null,
      imdb_id: media?.imdbId ?? null,
      category: entry.category,
      title: media?.title ?? entry.title,
      original_title: media?.originalTitle ?? null,
      original_language: media?.originalLanguage ?? null,
      release_date: media?.releaseDate ?? null,
      runtime: media?.runtime ?? null,
      overview: media?.overview ?? null,
      vote_average: media?.voteAverage ?? null,
      vote_count: media?.voteCount ?? null,
      poster_path: media?.posterPath ?? null,
      backdrop_path: media?.backdropPath ?? null,
      last_synced_at: media ? new Date().toISOString() : null,
      collection_id: media?.collectionId ?? null,
      collection_name: media?.collectionName ?? null,
      collection_checked: media?.collectionId !== undefined,
    })
    .select("id")
    .single();
  if (inserted.error) return fail("Could not save the title.");
  return ok(inserted.data.id as string);
}

/**
 * The title of an edited viewing that is not on TMDB (a concert, a live event, a custom film). It stays the same title, with its
 * pictures and people, and is renamed in place; only when other viewings share it does a renamed one become a title of its own,
 * which takes the pictures and openers along (the form saves everyone else).
 */
async function customTitleOf(db: SupabaseClient, viewingId: string, entry: LogEntry): Promise<Result<string>> {
  const row = await db.from("watch_sessions").select("media_id, media:media_items(tmdb_id, title, category, poster_path, backdrop_path)").eq("id", viewingId).maybeSingle();
  if (row.error || !row.data) return fail("Could not find that viewing.");
  const now = one<{ tmdb_id: number | null; title: string; category: string; poster_path: string | null; backdrop_path: string | null }>(row.data.media as never);
  const current = row.data.media_id as string;
  // Taken off its TMDB title: from here on it is a custom title of its own.
  if (!now || now.tmdb_id !== null) return findOrCreateMedia(db, entry);
  const title = entry.title.trim();
  if (now.title === title && now.category === entry.category) return ok(current);

  const others = await db.from("watch_sessions").select("id", { count: "exact", head: true }).eq("media_id", current).neq("id", viewingId);
  if (others.error) return fail("Could not look up the title.");
  if ((others.count ?? 0) === 0) {
    const renamed = await db.from("media_items").update({ title, category: entry.category }).eq("id", current);
    return renamed.error ? fail("Could not save the title.") : ok(current);
  }
  const made = await findOrCreateMedia(db, entry);
  if (!made.ok) return made;
  await db.from("media_items").update({ poster_path: now.poster_path, backdrop_path: now.backdrop_path }).eq("id", made.value);
  const [pictures, openers] = await Promise.all([
    db.from("images").select("kind, source, path, note, store, is_default").eq("media_id", current),
    db.from("media_people").select("person_id, role, character, billing_order").eq("media_id", current).eq("role", "opener"),
  ]);
  if (pictures.data?.length) await db.from("images").insert(pictures.data.map((p) => ({ ...p, media_id: made.value })));
  if (openers.data?.length) await db.from("media_people").insert(openers.data.map((p) => ({ ...p, media_id: made.value })));
  return made;
}

/** The venue columns for the exact position that came with a picked address; none when the address was typed by hand. */
const spotColumns = ({ spot, address }: LogEntry) =>
  spot && address?.trim() ? { latitude: spot.latitude, longitude: spot.longitude, city: spot.city, country: spot.country } : {};

/** Puts a saved venue at the position picked for its address. Best effort: the Map page looks up any venue without one. */
async function placeVenue(db: SupabaseClient, id: string, entry: LogEntry): Promise<void> {
  const columns = spotColumns(entry);
  if (Object.keys(columns).length > 0) await db.from("venues").update(columns).eq("id", id);
}

/**
 * "Home" in the screen field marks a viewing at home. With an address it uses (or creates) the home
 * at that address, which then becomes the current home; without one it reuses the last home.
 */
async function findOrCreateHome(db: SupabaseClient, entry: LogEntry): Promise<Result<string | null>> {
  const address = entry.address?.trim() || null;
  if (address) {
    const found = await db.from("venues").select("id").eq("type", "home").ilike("address", literal(address)).limit(1).maybeSingle();
    if (found.error) return fail("Could not look up your home.");
    if (found.data) {
      await placeVenue(db, found.data.id as string, entry);
      return ok(found.data.id as string);
    }
  } else {
    const last = await lastHomeVenue(db);
    if (last) return ok(last.id);
  }
  const inserted = await db.from("venues").insert({ name: entry.location?.trim() || "Home", type: "home", address, ...spotColumns(entry) }).select("id").single();
  return inserted.error ? fail("Could not save your home.") : ok(inserted.data.id as string);
}

/**
 * Removes viewings for good: their stored files first (once the rows are gone nothing would remember the paths), then the rows,
 * then any venue no viewing uses any more, so its address and map pin do not linger.
 */
async function removeViewings(db: SupabaseClient, ids: string[]): Promise<Result<void>> {
  const files = await db.from("images").select("path, source, store").in("session_id", ids);
  // A completion card may keep its own copy of a picture; the file stays while the card still uses it.
  const shared = await db.from("images").select("path").not("completion_id", "is", null).in("path", (files.data ?? []).map((f) => f.path as string));
  const kept = new Set((shared.data ?? []).map((r) => r.path as string));
  for (const store of new Set((files.data ?? []).map((f) => f.store as string))) {
    const paths = (files.data ?? []).filter((f) => f.source === "upload" && f.store === store && !kept.has(f.path as string)).map((f) => f.path as string);
    if (paths.length > 0) await storeFor(store).remove(paths);
  }
  const del = await db.from("watch_sessions").delete().in("id", ids);
  if (del.error) return fail("Could not remove the deleted viewing.");
  // Best effort: the weekly job sweeps up anything this misses.
  await db.rpc("cleanup_my_venues");
  return ok(undefined);
}

/** The venue a viewing is saved against, and the kind of place it counts as on that viewing. */
interface ResolvedVenue {
  id: string | null;
  type: VenueType | null;
}

/**
 * A venue is the same one only when its name and address both match, so two homes at two addresses stay two places.
 * Without an address, the venue with that name used most recently is reused. A name typed with no match is kept exactly as typed.
 */
async function findOrCreateVenue(db: SupabaseClient, entry: LogEntry): Promise<Result<ResolvedVenue>> {
  if (entry.auditorium?.trim().toLowerCase() === "home") {
    const home = await findOrCreateHome(db, entry);
    return home.ok ? ok({ id: home.value, type: (entry.venueType as VenueType | null | undefined) ?? "home" }) : home;
  }
  const name = entry.location?.trim();
  if (!name) return ok({ id: null, type: null });
  const address = entry.address?.trim() || null;
  // A venue called Home is a home, unless the kind was chosen by hand.
  const wanted = (entry.venueType as VenueType | null | undefined) ?? (name.toLowerCase() === "home" ? "home" : null);

  let found: { id: string; type: string } | null = null;
  if (address) {
    const exact = await db.from("venues").select("id, type").ilike("name", literal(name)).ilike("address", literal(address)).limit(1).maybeSingle();
    if (exact.error) return fail("Could not look up the venue.");
    found = exact.data as { id: string; type: string } | null;
    if (!found) {
      // The same name saved earlier without an address is the same place: it gains the address instead of a twin being made.
      const bare = await db.from("venues").select("id, type").ilike("name", literal(name)).is("address", null).limit(1).maybeSingle();
      if (bare.error) return fail("Could not look up the venue.");
      if (bare.data) {
        await db.from("venues").update({ address }).eq("id", bare.data.id);
        found = bare.data as { id: string; type: string };
      }
    }
  } else {
    const named = await db.from("venues").select("id, type").ilike("name", literal(name)).limit(20);
    if (named.error) return fail("Could not look up the venue.");
    const list = (named.data ?? []) as { id: string; type: string }[];
    if (list.length === 1) found = list[0];
    else if (list.length > 1) {
      // Several places share the name: the one watched at most recently.
      const latest = await db
        .from("watch_sessions")
        .select("venue_id")
        .in("venue_id", list.map((v) => v.id))
        .is("deleted_at", null)
        .order("watched_on", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(1);
      const id = latest.data?.[0]?.venue_id as string | undefined;
      found = list.find((v) => v.id === id) ?? list[0];
    }
  }
  if (found) {
    await placeVenue(db, found.id, entry);
    return ok({ id: found.id, type: wanted ?? normalizeVenueType(found.type) });
  }

  const type = wanted ?? defaultVenueType(entry.category);
  const inserted = await db.from("venues").insert({ name, type, address, ...spotColumns(entry) }).select("id").single();
  if (inserted.error) return fail("Could not save the venue.");
  return ok({ id: inserted.data.id as string, type });
}

/** YYYY, YYYY-MM or YYYY-MM-DD, with how precise it is. */
function datePrecision(date: string | null): "day" | "month" | "year" | "unknown" {
  if (!date) return "unknown";
  return date.length === 10 ? "day" : date.length === 7 ? "month" : "year";
}

/** The watch_sessions columns that come from the form, shared by saving and editing. */
function sessionColumns(entry: LogEntry) {
  return {
    scope: scopeOf(entry),
    // What was typed as the title, when it differs from the TMDB title the film is filed under.
    display_title: entry.media && entry.title.trim() && entry.title.trim() !== entry.media.title ? entry.title.trim() : null,
    season_number: entry.category === "TV Show" ? entry.season : null,
    episode_number: entry.category === "TV Show" ? entry.episode : null,
    watched_on: entry.date,
    date_precision: datePrecision(entry.date),
    watched_at: entry.time,
    rating: entry.rating,
    notes: entry.notes,
    primary_format: entry.primaryFormat,
    addons: entry.addons,
    auditorium: entry.auditorium,
    seats: entry.seats,
    total_tickets: entry.totalTickets,
    episodes_covered: entry.category === "TV Show" ? entry.episodesCovered ?? null : null,
    seasons_covered: entry.category === "TV Show" ? entry.seasonsCovered ?? null : null,
    minutes: entry.category === "TV Show" ? entry.minutes ?? null : null,
  };
}

/** Joined rows can arrive as an object or a one-item list depending on the relationship. */
function one<T>(value: T | T[] | null | undefined): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

interface MediaRef {
  category: string;
  tmdb_id: number | null;
}

/** Distinct catalogue titles from joined rows, in order, keeping only ones TMDB knows. */
function matchesFrom(rows: { media: unknown }[], limit: number): CatalogMatch[] {
  const seen = new Set<string>();
  const out: CatalogMatch[] = [];
  for (const row of rows) {
    const media = one(row.media as MediaRef | MediaRef[] | null);
    if (!media || media.tmdb_id === null) continue;
    if (media.category !== "Movie" && media.category !== "TV Show") continue;
    const key = `${media.category}:${media.tmdb_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tmdbId: media.tmdb_id, kind: media.category });
    if (out.length >= limit) break;
  }
  return out;
}

function scopeOf(entry: LogEntry): "show" | "season" | "episode" {
  if (entry.category !== "TV Show") return "show";
  if (entry.episode !== null) return "episode";
  return entry.season !== null ? "season" : "show";
}

const COLLECTION_COLUMNS = "id, watched_on, watched_at, auditorium, primary_format, addons, seats, total_tickets, rating, notes, scope, season_number, episode_number, created_at, venue_type, media_id";

/** One viewing row (with its title and venue) as the pages show it. */
function toCollectionViewing(row: Record<string, unknown>): CollectionViewing {
  const media = one<{ title: string; category: string; tmdb_id: number | null; poster_path: string | null }>(row.media as never);
  const venue = one<{ id: string; name: string; address: string | null; type: string; latitude: number | null; longitude: number | null }>(row.venue as never);
  return {
    id: row.id as string,
    mediaId: row.media_id as string,
    tmdbId: media?.tmdb_id ?? null,
    title: media?.title ?? "",
    posterPath: media?.poster_path ?? null,
    category: media?.category ?? "Movie",
    watchedOn: row.watched_on as string | null,
    watchedAt: row.watched_at as string | null,
    venue: venue?.name ?? null,
    venueAddress: venue?.address ?? null,
    venueId: venue?.id ?? null,
    venueLatitude: venue?.latitude ?? null,
    venueLongitude: venue?.longitude ?? null,
    venueType: venue ? effectiveVenueType(row.venue_type as string | null, venue.type, media?.category ?? "Movie") : null,
    auditorium: row.auditorium as string | null,
    primaryFormat: row.primary_format as ViewingSummary["primaryFormat"],
    addons: ((row.addons ?? []) as string[]),
    seats: (row.seats ?? []) as ViewingSummary["seats"],
    totalTickets: row.total_tickets as number | null,
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    notes: row.notes as string | null,
    scope: ((row.scope as ViewingSummary["scope"]) ?? "show"),
    season: (row.season_number as number | null) ?? null,
    episode: (row.episode_number as number | null) ?? null,
    stubUrls: [],
    addedAt: (row.created_at as string) ?? "",
  };
}

/** Gives each show viewing the people of the very season or episode watched, or of every season for a whole-series viewing. */
async function attachScopePeople(rows: StatRow[]): Promise<void> {
  if (!rows.some((r) => r.category === "TV Show")) return;
  const people = await allRows<{ media_id: string; season: number; episode: number; role: string; person: unknown }>((from, to) => getSupabase()
    .from("scope_people")
    .select("media_id, season, episode, person_id, role, person:people(name)")
    .in("role", ["actor", "director"])
    .eq("removed", false)
    .order("media_id").order("season").order("episode").order("person_id").order("role").range(from, to));
  const byShow = new Map<string, { season: number; episode: number; role: string; name: string }[]>();
  for (const p of people ?? []) {
    const name = one<{ name: string }>(p.person as never)?.name;
    if (!name) continue;
    const list = byShow.get(p.media_id) ?? [];
    list.push({ season: p.season, episode: p.episode, role: p.role, name });
    byShow.set(p.media_id, list);
  }
  for (const row of rows) {
    if (row.category !== "TV Show") continue;
    const covers = coveredBy([row]);
    const theirs = (byShow.get(row.mediaId) ?? []).filter((p) => covers({ mediaId: row.mediaId, season: p.season, episode: p.episode }));
    // Beside them, only the people you added to the show yourself.
    row.actors = [...new Set([...row.actors, ...theirs.filter((p) => p.role === "actor").map((p) => p.name)])];
    row.directors = [...new Set([...row.directors, ...theirs.filter((p) => p.role === "director").map((p) => p.name)])];
  }
}

export const supabaseLogRepository: LogRepository = {
  async saveEntry(input, stubs) {
    // Validate again here: the form is not the only thing that could call this.
    const parsed = logEntrySchema.safeParse(input);
    if (!parsed.success) return fail("Some fields are not valid.");
    const entry = tidyVisit(parsed.data);

    const db = getSupabase();
    const { data: auth } = await db.auth.getSession();
    const userId = auth.session?.user.id;
    if (!userId) return fail("Your session has expired. Sign in again.");

    const media = await findOrCreateMedia(db, entry);
    if (!media.ok) return media;
    const venue = await findOrCreateVenue(db, entry);
    if (!venue.ok) return venue;

    const session = await db
      .from("watch_sessions")
      .insert({ media_id: media.value, venue_id: venue.value.id, venue_type: venue.value.type, ...sessionColumns(entry) })
      .select("id")
      .single();
    if (session.error) return fail("Could not save the viewing.");
    const sessionId = session.data.id as string;

    // Watching a title takes it off the Watchlist; it is marked cleared (not deleted) so it can be counted.
    // Logging a series clears the show and every season and episode saved under it; a season clears itself and its
    // episodes; an episode clears only itself.
    let clearing = db.from("want_to_watch").update({ cleared_at: new Date().toISOString() }).eq("media_id", media.value).is("cleared_at", null);
    if (entry.category === "TV Show" && entry.episode !== null) clearing = clearing.eq("season_number", entry.season ?? 1).eq("episode_number", entry.episode);
    else if (entry.category === "TV Show" && entry.season !== null) clearing = clearing.eq("season_number", entry.season);
    const cleared = await clearing.select("id");
    const clearedWatchlist = !cleared.error && (cleared.data?.length ?? 0) > 0;

    // Upload the stubs; if anything goes wrong, undo the viewing and the files already sent.
    const uploaded: { path: string; store: string }[] = [];
    try {
      for (const [index, blob] of stubs.entries()) {
        const path = `${userId}/tickets/${sessionId}/${crypto.randomUUID()}.${EXTENSION[blob.type] ?? "bin"}`;
        const up = await putWithFallback(path, blob);
        if (!up.ok) throw new Error("upload");
        uploaded.push({ path, store: up.value.id });

        const row = await db
          .from("images")
          .insert({ kind: "ticket", source: "upload", path, store: up.value.id, session_id: sessionId, is_default: index === 0 });
        if (row.error) throw new Error("record");
      }
    } catch {
      for (const file of uploaded) await storeFor(file.store).remove([file.path]);
      await db.from("watch_sessions").delete().eq("id", sessionId);
      return fail("Could not upload the ticket images. Nothing was saved.");
    }

    return ok({ sessionId, mediaId: media.value, clearedWatchlist });
  },

  async recent() {
    // Supabase returns at most 1000 rows per request, so the log is read in pages.
    const PAGE = 1000;
    const page = (from: number) => getSupabase()
      .from("watch_sessions")
      .select("id, display_title, media_id, watched_on, watched_at, primary_format, addons, auditorium, seats, total_tickets, rating, notes, scope, season_number, episode_number, created_at, venue_type, media:media_items(title, category, poster_path, tmdb_id, release_date, imdb_rating, vote_average), venue:venues(id, name, address, type, latitude, longitude)")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    const first = await page(0);
    if (first.error) return fail("Could not load your viewings.");
    const data = [...first.data];
    for (let last = first.data.length; last === PAGE; ) {
      const more = await page(data.length);
      if (more.error) return fail("Could not load your viewings.");
      data.push(...more.data);
      last = more.data.length;
    }

    const rows: RecentEntry[] = data.map((row) => {
      const media = (Array.isArray(row.media) ? row.media[0] : row.media) as
        | { title: string; category: string; poster_path: string | null; tmdb_id: number | null; release_date: string | null; imdb_rating: number | null; vote_average: number | null }
        | null;
      const venue = one<{ id: string; name: string; address: string | null; type: string; latitude: number | null; longitude: number | null }>(row.venue);
      return {
        id: row.id,
        mediaId: row.media_id as string,
        tmdbId: media?.tmdb_id ?? null,
        releaseDate: media?.release_date ?? null,
        score: media?.imdb_rating != null ? Number(media.imdb_rating) : media?.vote_average != null ? Number(media.vote_average) : null,
        title: (row.display_title as string | null) ?? media?.title ?? "Untitled",
        category: media?.category ?? "Movie",
        posterPath: media?.poster_path ?? null,
        watchedOn: row.watched_on,
        watchedAt: row.watched_at,
        primaryFormat: row.primary_format,
        addons: row.addons ?? [],
        venueId: venue?.id ?? null,
        venue: venue?.name ?? null,
        venueAddress: venue?.address ?? null,
        venueLatitude: venue?.latitude ?? null,
        venueLongitude: venue?.longitude ?? null,
        venueType: venue ? effectiveVenueType(row.venue_type as string | null, venue.type, media?.category ?? "Movie") : null,
        auditorium: row.auditorium,
        seats: row.seats ?? [],
        totalTickets: row.total_tickets,
        rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
        notes: row.notes ?? null,
        scope: (row.scope as RecentEntry["scope"]) ?? "show",
        season: row.season_number ?? null,
        episode: row.episode_number ?? null,
      };
    });
    return ok(rows);
  },

  async titleDetail(mediaId) {
    const db = getSupabase();
    const media = await db.from("media_items").select("*").eq("id", mediaId).maybeSingle();
    if (media.error || !media.data) return fail("Could not find that title.");

    const sessions = await db
      .from("watch_sessions")
      .select("id, watched_on, watched_at, auditorium, primary_format, addons, seats, total_tickets, rating, notes, scope, season_number, episode_number, created_at, venue_type, venue:venues(id, name, address, type, latitude, longitude)")
      .eq("media_id", mediaId)
      .is("deleted_at", null)
      .order("watched_on", { ascending: false, nullsFirst: false })
      .order("watched_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (sessions.error) return fail("Could not load your viewings.");

    const ids = sessions.data.map((row) => row.id as string);
    const stubsBySession = new Map<string, string[]>();
    if (ids.length > 0) {
      const rows = await db
        .from("images").select("session_id, path, store").eq("kind", "ticket").in("session_id", ids)
        .order("is_default", { ascending: false });
      // Each stub is linked from whichever store holds it.
      const urlByPath = new Map<string, string>();
      for (const store of new Set((rows.data ?? []).map((row) => row.store as string))) {
        const paths = (rows.data ?? []).filter((row) => row.store === store).map((row) => row.path as string);
        const res = await storeFor(store).urls(paths);
        if (res.ok) for (const [path, url] of res.value) urlByPath.set(path, url);
      }
      for (const row of rows.data ?? []) {
        const url = urlByPath.get(row.path as string);
        if (!url) continue;
        stubsBySession.set(row.session_id, [...(stubsBySession.get(row.session_id) ?? []), url]);
      }
    }

        const viewings: ViewingSummary[] = sessions.data.map((row) => ({
      id: row.id,
      watchedOn: row.watched_on,
      watchedAt: row.watched_at,
      venue: one<{ name: string }>(row.venue)?.name ?? null,
      venueAddress: one<{ address: string | null }>(row.venue)?.address ?? null,
      venueId: one<{ id: string }>(row.venue)?.id ?? null,
      venueLatitude: one<{ latitude: number | null }>(row.venue)?.latitude ?? null,
      venueLongitude: one<{ longitude: number | null }>(row.venue)?.longitude ?? null,
      venueType: one<{ id: string }>(row.venue as { id: string } | { id: string }[] | null) ? effectiveVenueType(row.venue_type as string | null, one<{ type: string }>(row.venue as { type: string } | { type: string }[] | null)?.type, media.data.category as string) : null,
      auditorium: row.auditorium,
      primaryFormat: row.primary_format,
      addons: row.addons ?? [],
      seats: row.seats ?? [],
      totalTickets: row.total_tickets,
      rating: row.rating === null ? null : Number(row.rating),
      notes: row.notes,
      scope: (row.scope as ViewingSummary["scope"]) ?? "show",
      season: row.season_number ?? null,
      episode: row.episode_number ?? null,
      stubUrls: stubsBySession.get(row.id) ?? [],
      addedAt: (row.created_at as string) ?? "",
    }));

    const detail: TitleDetail = {
      mediaId,
      tmdbId: media.data.tmdb_id ?? null,
      title: media.data.title,
      category: media.data.category,
      overview: media.data.overview,
      releaseDate: media.data.release_date,
      runtime: media.data.runtime,
      posterPath: media.data.poster_path,
      backdropPath: media.data.backdrop_path,
      viewings,
    };
    return ok(detail);
  },

  async collectionViewings(collectionId) {
    const rows = await getSupabase()
      .from("watch_sessions")
      .select(`${COLLECTION_COLUMNS}, media:media_items!inner(title, category, tmdb_id, poster_path, collection_id), venue:venues(id, name, address, type, latitude, longitude)`)
      .eq("media_items.collection_id", collectionId)
      .is("deleted_at", null)
      .order("watched_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (rows.error) return fail("Could not load your viewings.");
    return ok((rows.data as unknown as Record<string, unknown>[]).map(toCollectionViewing));
  },

  async viewingsOfTitles(titles) {
    const db = getSupabase();
    const tmdbIds = [...new Set(titles.flatMap((t) => (t.kind !== "Custom" && t.tmdbId !== null ? [t.tmdbId] : [])))];
    const mediaIds = [...new Set(titles.flatMap((t) => (t.kind === "Custom" && t.mediaId ? [t.mediaId] : [])))];
    if (tmdbIds.length === 0 && mediaIds.length === 0) return ok([]);
    const wanted = new Set(titles.map((t) => (t.kind === "Custom" ? `id:${t.mediaId}` : `${t.kind}:${t.tmdbId}`)));
    const found: string[] = [];
    // A long collection is asked about a few hundred titles at a time, so the request stays a sensible length.
    for (let i = 0; i < Math.max(tmdbIds.length, mediaIds.length); i += 200) {
      const tm = tmdbIds.slice(i, i + 200);
      const md = mediaIds.slice(i, i + 200);
      const filters = [tm.length ? `tmdb_id.in.(${tm.join(",")})` : null, md.length ? `id.in.(${md.join(",")})` : null].filter(Boolean).join(",");
      const media = await db.from("media_items").select("id, category, tmdb_id").or(filters);
      if (media.error) return fail("Could not load your viewings.");
      for (const m of media.data ?? []) {
        const key = m.tmdb_id !== null && (m.category === "Movie" || m.category === "TV Show") ? `${m.category}:${m.tmdb_id}` : null;
        if ((key && wanted.has(key)) || wanted.has(`id:${m.id}`)) found.push(m.id as string);
      }
    }
    if (found.length === 0) return ok([]);
    const out: CollectionViewing[] = [];
    for (let i = 0; i < found.length; i += 200) {
      const rows = await db
        .from("watch_sessions")
        .select(`${COLLECTION_COLUMNS}, media:media_items(title, category, tmdb_id, poster_path), venue:venues(id, name, address, type, latitude, longitude)`)
        .in("media_id", found.slice(i, i + 200))
        .is("deleted_at", null)
        .limit(5000);
      if (rows.error) return fail("Could not load your viewings.");
      out.push(...(rows.data as unknown as Record<string, unknown>[]).map(toCollectionViewing));
    }
    out.sort((a, b) => (b.watchedOn ?? "").localeCompare(a.watchedOn ?? "") || b.addedAt.localeCompare(a.addedAt));
    return ok(out);
  },

  async viewingsByIds(ids) {
    if (ids.length === 0) return ok([]);
    const rows = await getSupabase()
      .from("watch_sessions")
      .select(`${COLLECTION_COLUMNS}, media:media_items(title, category, tmdb_id, poster_path), venue:venues(id, name, address, type, latitude, longitude)`)
      .in("id", ids)
      .is("deleted_at", null);
    if (rows.error) return fail("Could not load your viewings.");
    return ok((rows.data as unknown as Record<string, unknown>[]).map(toCollectionViewing));
  },

  async getViewing(id) {
    const { data, error } = await getSupabase()
      .from("watch_sessions")
      .select("display_title, media_id, scope, season_number, episode_number, watched_on, watched_at, rating, notes, primary_format, addons, auditorium, seats, total_tickets, venue_type, media:media_items(*), venue:venues(name, address, type)")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error || !data) return fail("Could not find that viewing.");

    const media = one<Record<string, unknown>>(data.media);
    const venue = one<{ name: string; address: string | null; type: string }>(data.venue);
    if (!media) return fail("Could not find that viewing's title.");

    const parsed = logEntrySchema.safeParse({
      category: media.category,
      title: (data.display_title as string | null) ?? media.title,
      season: data.season_number,
      episode: data.episode_number,
      episodeTitle: null,
      location: venue?.name ?? null,
      address: venue?.address ?? null,
      venueType: venue ? effectiveVenueType(data.venue_type as string | null, venue.type, String(media.category)) : null,
      auditorium: data.auditorium,
      date: data.watched_on,
      time: data.watched_at,
      seats: data.seats ?? [],
      totalTickets: data.total_tickets,
      primaryFormat: data.primary_format ?? null,
      addons: data.addons ?? [],
      rating: data.rating === null ? null : Number(data.rating),
      notes: data.notes,
      media:
        media.tmdb_id === null
          ? null
          : {
              tmdbId: media.tmdb_id,
              imdbId: media.imdb_id,
              title: media.title,
              originalTitle: media.original_title,
              originalLanguage: media.original_language,
              releaseDate: media.release_date,
              runtime: media.runtime,
              overview: media.overview,
              voteAverage: media.vote_average,
              voteCount: media.vote_count,
              posterPath: media.poster_path,
              backdropPath: media.backdrop_path,
            },
    });
    if (!parsed.success) return fail("This viewing has data the form cannot read.");
    return ok({ mediaId: data.media_id as string, entry: parsed.data });
  },

  async updateViewing(id, input) {
    const parsed = logEntrySchema.safeParse(input);
    if (!parsed.success) return fail("Some fields are not valid.");
    const entry = tidyVisit(parsed.data);
    const db = getSupabase();

    // The title or type may have changed, so find (or create) the title again and point the viewing at it.
    const media = entry.media ? await findOrCreateMedia(db, entry) : await customTitleOf(db, id, entry);
    if (!media.ok) return media;
    const venue = await findOrCreateVenue(db, entry);
    if (!venue.ok) return venue;
    const { error } = await db
      .from("watch_sessions")
      .update({ media_id: media.value, venue_id: venue.value.id, venue_type: venue.value.type, ...sessionColumns(entry) })
      .eq("id", id);
    return error ? fail("Could not save your changes.") : ok({ mediaId: media.value });
  },

  async purgeExpired() {
    const db = getSupabase();
    // A deleted viewing can be restored for 24 hours, then it is removed for good.
    const cutoff = new Date(Date.now() - 86_400_000).toISOString();
    const old = await db.from("watch_sessions").select("id").lt("deleted_at", cutoff).limit(100);
    if (old.error) return fail("Could not check deleted viewings.");
    if (old.data.length === 0) return ok(0);
    const ids = old.data.map((r) => r.id as string);

    const del = await removeViewings(db, ids);
    return del.ok ? ok(ids.length) : del;
  },

  async deleteViewingNow(id) {
    const db = getSupabase();
    // Only a viewing that is already in Recently deleted can be removed this way.
    const row = await db.from("watch_sessions").select("id").eq("id", id).not("deleted_at", "is", null).maybeSingle();
    if (row.error || !row.data) return fail("That viewing is not in Recently deleted.");
    return removeViewings(db, [id]);
  },

  async deleteViewing(id) {
    const { error } = await getSupabase().from("watch_sessions").update({ deleted_at: new Date().toISOString() }).eq("id", id);
    return error ? fail("Could not delete the viewing.") : ok(undefined);
  },

  async restoreViewing(id) {
    const { error } = await getSupabase().from("watch_sessions").update({ deleted_at: null }).eq("id", id);
    return error ? fail("Could not restore the viewing.") : ok(undefined);
  },

  async deleted(limit) {
    const { data, error } = await getSupabase()
      .from("watch_sessions")
      .select("id, deleted_at, media:media_items(title)")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(limit);
    if (error) return fail("Could not load deleted viewings.");
    const rows: DeletedEntry[] = data.map((row) => ({
      id: row.id,
      title: one<{ title: string }>(row.media)?.title ?? "Untitled",
      deletedAt: row.deleted_at as string,
    }));
    return ok(rows);
  },

  async search(query, limit) {
    const q = query.trim();
    if (q.length < 2) return ok([]);
    const { data, error } = await getSupabase()
      .from("media_items")
      .select("id, title, category, release_date, poster_path, watch_sessions!inner(id)")
      .ilike("title", `%${literal(q)}%`)
      .is("watch_sessions.deleted_at", null)
      .limit(limit);
    if (error) return fail("Could not search your log.");

    const hits: OwnHit[] = data.map((row) => ({
      mediaId: row.id,
      title: row.title,
      category: row.category,
      year: row.release_date ? String(row.release_date).slice(0, 4) : null,
      posterPath: row.poster_path,
      viewings: Array.isArray(row.watch_sessions) ? row.watch_sessions.length : 1,
    }));
    return ok(hits);
  },

  async favourites(limit) {
    const db = getSupabase();
    const rated = await db
      .from("watch_sessions")
      .select("media:media_items(category, tmdb_id)")
      .is("deleted_at", null)
      .not("rating", "is", null)
      .order("rating", { ascending: false })
      .order("watched_on", { ascending: false, nullsFirst: false })
      .limit(60);
    if (rated.error) return fail("Could not load your favourites.");

    const picks = matchesFrom(rated.data, limit);
    if (picks.length >= limit) return ok(picks);

    // Not enough rated titles yet: fill up with the most recent ones.
    const recent = await db
      .from("watch_sessions")
      .select("media:media_items(category, tmdb_id)")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(60);
    if (recent.error) return fail("Could not load your favourites.");
    return ok(matchesFrom([...rated.data, ...recent.data], limit));
  },

  async seen() {
    const { data, error } = await getSupabase()
      .from("watch_sessions")
      .select("media:media_items(category, tmdb_id)")
      .is("deleted_at", null)
      .limit(1000);
    if (error) return fail("Could not load what you have seen.");
    return ok(matchesFrom(data, 1000).map((m) => `${m.kind}:${m.tmdbId}`));
  },

  async lastViewing(mediaId) {
    const { data, error } = await getSupabase()
      .from("watch_sessions")
      .select("watched_on, scope, season_number, episode_number")
      .eq("media_id", mediaId)
      .is("deleted_at", null)
      .not("watched_on", "is", null)
      .order("watched_on", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return fail("Could not load your last viewing.");
    if (!data) return ok(null);
    return ok({ watchedOn: data.watched_on as string, scope: data.scope as LastViewing["scope"], season: data.season_number ?? null, episode: data.episode_number ?? null });
  },

  async statRows() {
    const db = getSupabase();
    const rows: StatRow[] = [];
    const PAGE = 1000;
    // Supabase returns at most 1000 rows per request, so read the log in pages.
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from("watch_sessions")
        .select(
          "id, media_id, watched_on, watched_at, primary_format, addons, rating, total_tickets, notes, scope, season_number, episode_number, episodes_covered, seasons_covered, minutes, venue_type, media:media_items(title, category, tmdb_id, collection_id, runtime, original_language, poster_path, release_date, imdb_rating, vote_average), venue:venues(name, type)",
        )
        .is("deleted_at", null)
        .order("created_at")
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) return fail("Could not load your statistics.");

      for (const row of data) {
        const media = one<{ title: string; category: string; tmdb_id: number | null; collection_id: number | null; runtime: number | null; original_language: string | null; poster_path: string | null; release_date: string | null; imdb_rating: number | null; vote_average: number | null }>(row.media);
        const venue = one<{ name: string; type: string }>(row.venue);
        rows.push({
          id: row.id as string,
          mediaId: row.media_id as string,
          title: media?.title ?? "Untitled",
          category: media?.category ?? "Movie",
          posterPath: media?.poster_path ?? null,
          watchedOn: row.watched_on,
          time: (row.watched_at as string | null) ?? null,
          runtime: media?.runtime ?? null,
          releaseYear: media?.release_date ? Number(String(media.release_date).slice(0, 4)) || null : null,
          venue: venue?.name ?? null,
          place: venue ? effectiveVenueType(row.venue_type as string | null, venue.type, media?.category ?? "Movie") : null,
          tmdbId: media?.tmdb_id ?? null,
          collectionId: media?.collection_id ?? null,
          format: row.primary_format,
          addons: row.addons ?? [],
          rating: row.rating === null ? null : Number(row.rating),
          score: media?.imdb_rating != null ? Number(media.imdb_rating) : media?.vote_average != null && Number(media.vote_average) > 0 ? Math.round(Number(media.vote_average) * 10) / 10 : null,
          tickets: row.total_tickets,
          language: media?.original_language ?? null,
          notes: row.notes ?? null,
          scope: row.scope as string,
          season: row.season_number ?? null,
          episode: row.episode_number ?? null,
          episodes: media?.category === "TV Show" ? row.episodes_covered ?? 1 : 1,
          // Single episodes add no seasons here; statistics count the distinct seasons they fall in.
          seasons: media?.category === "TV Show" && row.scope !== "episode" ? row.seasons_covered ?? (row.scope === "season" ? 1 : 0) : 0,
          minutes: row.minutes ?? null,
          genres: [],
          directors: [],
          actors: [],
          performers: [],
        });
      }
      if (data.length < PAGE) break;
    }

    // Genres and people live in their own tables; attach them to each viewing by title.
    const mediaIds = [...new Set(rows.map((r) => r.mediaId))];
    const genres = new Map<string, string[]>();
    const people = new Map<string, { role: string; name: string; byHand: boolean }[]>();
    for (let i = 0; i < mediaIds.length; i += 200) {
      const chunk = mediaIds.slice(i, i + 200);
      const [g, p] = await Promise.all([
        db.from("media_genres").select("media_id, genre:genres(name)").in("media_id", chunk),
        allRows<{ media_id: string; role: string; billing_order: number | null; person: unknown }>((from, to) => db.from("media_people").select("media_id, person_id, role, billing_order, person:people(name)").in("media_id", chunk)
          .in("role", ["actor", "director", "performer", "opener"])
          // Only the top-billed cast count as "actors" so extras do not swamp the numbers.
          .or("role.neq.actor,billing_order.is.null,billing_order.lte.9")
          .order("media_id").order("person_id").order("role").range(from, to)),
      ]);
      for (const row of g.data ?? []) {
        const name = one<{ name: string }>(row.genre)?.name;
        if (name) genres.set(row.media_id, [...(genres.get(row.media_id) ?? []), name]);
      }
      for (const row of p ?? []) {
        const name = one<{ name: string }>(row.person as never)?.name;
        if (name) people.set(row.media_id, [...(people.get(row.media_id) ?? []), { role: row.role, name, byHand: row.billing_order === -1 }]);
      }
    }
    for (const row of rows) {
      row.genres = genres.get(row.mediaId) ?? [];
      // A show's own cast says nothing about the episode watched, so only people added by hand count from it.
      const credits = (people.get(row.mediaId) ?? []).filter((c) => row.category !== "TV Show" || c.byHand);
      row.directors = credits.filter((c) => c.role === "director").map((c) => c.name);
      row.actors = credits.filter((c) => c.role === "actor").map((c) => c.name);
      row.performers = credits.filter((c) => c.role === "performer" || c.role === "opener").map((c) => c.name);
    }
    await attachScopePeople(rows);
    return ok(rows);
  },
};
