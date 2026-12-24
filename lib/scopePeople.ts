// lib/scopePeople.ts
// The people of each season and episode: saved for everything you watched, and read for the pages and forms that show them.
import { savePeople } from "@/lib/adapters/supabase/credits";
import type { PeopleChange } from "@/lib/adapters/supabase/credits";
import { savedPeople, saveScope, saveScopeChanges, showVisits, syncedScopes, type Scope, type ShowVisit } from "@/lib/adapters/supabase/scopePeople";
import { devLog } from "@/lib/devLog";
import { fail, ok, type Result } from "@/lib/ports/result";
import { services } from "@/lib/services";

const STALE_MS = 30 * 86_400_000;
/** How many seasons and episodes one opening of the app looks up, so it never fires hundreds of requests. */
const BATCH = 30;

/** Someone on a season or episode, as the pages and forms show them. */
export interface ScopePerson {
  /** Null for someone only TMDB has given so far. */
  personId: string | null;
  tmdbId: number | null;
  name: string;
  profilePath: string | null;
  role: string;
  character: string | null;
  /** Billing order; null for crew, and -1 for people you added. */
  order: number | null;
  guest: boolean;
}

const keyOf = (s: Scope) => `${s.mediaId}:${s.season}:${s.episode}`;

/** The seasons and episodes a viewing covered. A whole-series viewing is each of the seasons it covered. */
async function scopesOf(v: ShowVisit): Promise<Scope[]> {
  if (v.season !== null) return [{ mediaId: v.mediaId, season: v.season, episode: v.episode ?? 0 }];
  const show = await services.catalog.showStatus(v.tmdbId);
  if (!show.ok) return [];
  const seasons = show.value.seasons.map((s) => s.season).sort((a, b) => a - b);
  return seasons.slice(0, v.seasons || seasons.length).map((season) => ({ mediaId: v.mediaId, season, episode: 0 }));
}

/** Looks up the people of the seasons and episodes watched that have none saved yet, or not for a month: all shows, or one title's. */
export async function syncScopes(mediaId?: string): Promise<number> {
  const visits = await showVisits(mediaId);
  if (!visits || visits.length === 0) return 0;
  // Without the tables (the SQL not run yet) there is nowhere to keep them, so TMDB is not asked at all.
  const have = await syncedScopes();
  if (!have) return 0;
  const fresh = new Set(have.filter((s) => Date.now() - Date.parse(s.syncedAt) < STALE_MS).map(keyOf));
  const tried = new Set<string>();
  let done = 0;
  for (const visit of visits) {
    for (const scope of await scopesOf(visit)) {
      if (tried.size >= BATCH) return done;
      const key = keyOf(scope);
      if (fresh.has(key) || tried.has(key)) continue;
      tried.add(key);
      const credits = await services.catalog.scopePeople(visit.tmdbId, scope.season, scope.episode || null);
      if (!credits.ok) continue;
      const saved = await saveScope(scope, credits.value);
      if (saved.ok) done++;
      else devLog("jobs", `people of ${key} could not be saved`, saved.error);
    }
  }
  return done;
}

/**
 * Everyone on one season (episode null) or episode: TMDB's list with your own changes on top. Shows in your log are read from
 * there first, so it works without TMDB too.
 */
export async function peopleOf(show: { tmdbId: number; mediaId: string | null }, season: number, episode: number | null): Promise<Result<ScopePerson[]>> {
  const saved = show.mediaId ? await savedPeople({ mediaId: show.mediaId, season, episode: episode ?? 0 }) : null;
  const mine = (saved?.people ?? []).filter((p) => p.byHand);
  const changed = new Set(mine.filter((p) => p.tmdbId !== null).map((p) => `${p.tmdbId}:${p.role}`));
  const added = mine.filter((p) => !p.removed);
  if (saved?.synced) return ok([...saved.people.filter((p) => !p.byHand), ...added]);
  const credits = await services.catalog.scopePeople(show.tmdbId, season, episode);
  if (!credits.ok) return added.length > 0 ? ok(added) : fail(credits.error);
  return ok([...credits.value.people.filter((p) => !changed.has(`${p.tmdbId}:${p.role}`)).map((p) => ({ ...p, personId: null })), ...added]);
}

/** Where a viewing's people belong: the season or episode it is of, or the title itself for films and whole series. */
export async function saveViewingPeople(
  mediaId: string,
  viewing: { category: string; season: number | null; episode: number | null; tmdbId: number | null },
  added: PeopleChange[],
  removed: PeopleChange[],
): Promise<Result<void>> {
  if (added.length === 0 && removed.length === 0) return ok(undefined);
  if (viewing.category !== "TV Show" || viewing.season === null || viewing.tmdbId === null) return savePeople(mediaId, added, removed);
  const season = await services.catalog.season(viewing.tmdbId, viewing.season);
  const res = await saveScopeChanges({ mediaId, season: viewing.season, episode: viewing.episode ?? 0 }, added, removed, season.ok ? Math.max(1, season.value.episodes.length) : 1);
  // Nobody you added is lost: when they cannot go on the episode, they go on the show.
  return res.ok ? res : savePeople(mediaId, added, []);
}
