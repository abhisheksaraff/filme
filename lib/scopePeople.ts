// lib/scopePeople.ts
// The people of each season and episode, saved as TMDB lists them: when it is added, and again when it is added again or its page is opened (lib/refresh.ts).
import { savePeople, type PeopleChange } from "@/lib/adapters/supabase/credits";
import { dropOldCast, savedPeople, saveScope, saveScopeChanges, showsWithOldCast, showVisits, syncedScopes, type Scope, type ShowVisit } from "@/lib/adapters/supabase/scopePeople";
import { devLog } from "@/lib/devLog";
import { fail, ok, type Result } from "@/lib/ports/result";
import { services } from "@/lib/services";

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

/** The seasons and episodes a viewing covered, or null when that could not be looked up. A whole series is each season it covered. */
async function scopesOf(v: ShowVisit): Promise<Scope[] | null> {
  if (v.season !== null) return [{ mediaId: v.mediaId, season: v.season, episode: v.episode ?? 0 }];
  const show = await services.catalog.showStatus(v.tmdbId);
  if (!show.ok) return null;
  const seasons = show.value.seasons.map((s) => s.season).sort((a, b) => a - b);
  return seasons.slice(0, v.seasons || seasons.length).map((season) => ({ mediaId: v.mediaId, season, episode: 0 }));
}

/** Asks TMDB who worked on a season or episode and saves the answer; when it cannot, what was saved stays. */
async function lookUp(scope: Scope, tmdbId: number, fresh: boolean): Promise<boolean> {
  const people = await services.catalog.scopePeople(tmdbId, scope.season, scope.episode || null, fresh);
  if (!people.ok) return false;
  const saved = await saveScope(scope, people.value);
  if (!saved.ok) devLog("jobs", `people of ${keyOf(scope)} could not be saved`, saved.error);
  return saved.ok;
}

/** A season, an episode or a whole series was just added: its people are looked up again, for this viewing and the older ones alike. */
export async function recheckPeople(mediaId: string, tmdbId: number, season: number | null, episode: number | null, seasons: number | null): Promise<void> {
  const scopes = await scopesOf({ mediaId, tmdbId, scope: "", season, episode, seasons });
  for (const scope of scopes ?? []) await lookUp(scope, tmdbId, true);
}

/** Looks up the seasons and episodes watched that have no people saved yet, of all shows or one title. What is saved is left alone. */
export async function syncScopes(mediaId?: string): Promise<number> {
  const visits = await showVisits(mediaId);
  if (!visits || visits.length === 0) return 0;
  // Without the tables there is nowhere to keep them, so TMDB is not asked at all.
  const saved = await syncedScopes();
  if (!saved) return 0;
  const have = new Set(saved.map(keyOf));
  const tried = new Set<string>();
  // Shows with something still to look up keep the cast they had before.
  const waiting = new Set<string>();
  let done = 0;
  for (const visit of visits) {
    const scopes = await scopesOf(visit);
    if (!scopes) waiting.add(visit.mediaId);
    for (const scope of scopes ?? []) {
      const key = keyOf(scope);
      if (have.has(key)) continue;
      if (tried.has(key) || tried.size >= BATCH) {
        waiting.add(visit.mediaId);
        continue;
      }
      tried.add(key);
      if (await lookUp(scope, visit.tmdbId, false)) {
        have.add(key);
        done++;
      } else waiting.add(visit.mediaId);
    }
  }
  const watched = new Set(visits.map((v) => v.mediaId));
  for (const id of await showsWithOldCast()) if (watched.has(id) && !waiting.has(id)) await dropOldCast(id);
  return done;
}

/** Everyone on one season (episode null) or episode: as saved when it is in your log, else from TMDB, with your own changes on top. */
export async function peopleOf(show: { tmdbId: number; mediaId: string | null }, season: number, episode: number | null): Promise<Result<ScopePerson[]>> {
  const saved = show.mediaId ? await savedPeople({ mediaId: show.mediaId, season, episode: episode ?? 0 }) : null;
  const mine = (saved?.people ?? []).filter((p) => p.byHand);
  const changed = new Set(mine.filter((p) => p.tmdbId !== null).map((p) => `${p.tmdbId}:${p.role}`));
  const added = mine.filter((p) => !p.removed);
  if (saved?.synced) return ok([...saved.people.filter((p) => !p.byHand), ...added]);
  const people = await services.catalog.scopePeople(show.tmdbId, season, episode);
  if (!people.ok) return added.length > 0 ? ok(added) : fail(people.error);
  return ok([...people.value.filter((p) => !changed.has(`${p.tmdbId}:${p.role}`)).map((p) => ({ ...p, personId: null })), ...added]);
}

/** Saves the people changed in a form where they belong: on the season or episode, or on the title for films, whole series and a show's creators. */
export async function saveViewingPeople(
  mediaId: string,
  viewing: { category: string; season: number | null; episode: number | null; tmdbId: number | null },
  added: PeopleChange[],
  removed: PeopleChange[],
): Promise<Result<void>> {
  const { season } = viewing;
  const byPart = viewing.category === "TV Show" && season !== null && viewing.tmdbId !== null;
  const onTitle = (c: PeopleChange) => !byPart || c.role === "creator";
  const title = [added.filter(onTitle), removed.filter(onTitle)] as const;
  if (title[0].length > 0 || title[1].length > 0) {
    const res = await savePeople(mediaId, ...title);
    if (!res.ok) return res;
  }
  const part = [added.filter((c) => !onTitle(c)), removed.filter((c) => !onTitle(c))] as const;
  if (season === null || (part[0].length === 0 && part[1].length === 0)) return ok(undefined);
  return saveScopeChanges({ mediaId, season, episode: viewing.episode ?? 0 }, ...part);
}
