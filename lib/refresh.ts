// lib/refresh.ts
// Opening a page checks TMDB again in the background and updates what is saved. The page shows what it has meanwhile, and each
// of these answers true when something changed, so the page can read it again.
import { savedPeople, saveScope } from "@/lib/adapters/supabase/scopePeople";
import { updatePerson, updateTitle } from "@/lib/adapters/supabase/refresh";
import { isMine } from "@/lib/collections";
import { devLog } from "@/lib/devLog";
import { refreshMyCollection } from "@/lib/myCollections";
import type { CatalogKind, ScopeCredit } from "@/lib/ports/catalog";
import { services } from "@/lib/services";

const HOUR_MS = 60 * 60_000;
const KEY = "filme-checked";

function recent(): Record<string, number> {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>;
    return Object.fromEntries(Object.entries(all).filter(([, at]) => Date.now() - at < HOUR_MS));
  } catch {
    return {};
  }
}

const running = new Set<string>();

/** Runs a check unless the same page had one in the last hour. One that fails (`null`) is tried again next time. */
async function hourly(key: string, run: () => Promise<boolean | null>): Promise<boolean> {
  if (running.has(key) || key in recent()) return false;
  running.add(key);
  try {
    const changed = await run();
    if (changed === null) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...recent(), [key]: Date.now() }));
    } catch {
      // It is checked again on the next visit.
    }
    devLog("data", `${key}: ${changed ? "updated from TMDB" : "still up to date"}`);
    return changed;
  } catch (err) {
    devLog("data", `${key}: could not be checked`, err);
    return false;
  } finally {
    running.delete(key);
  }
}

/** A movie or show in your log or watchlist. */
export const refreshTitle = (mediaId: string, kind: CatalogKind, tmdbId: number): Promise<boolean> =>
  hourly(`${kind}:${tmdbId}`, async () => {
    const details = await services.catalog.details({ kind, tmdbId }, true);
    return details.ok ? updateTitle(mediaId, details.value) : null;
  });

/** The people of a season (episode null) or episode, when they are saved, which is when you logged it. */
export const refreshPart = (mediaId: string, tmdbId: number, season: number, episode: number | null): Promise<boolean> =>
  hourly(`TV Show:${tmdbId}:${season}:${episode ?? "all"}`, async () => {
    const scope = { mediaId, season, episode: episode ?? 0 };
    const saved = await savedPeople(scope);
    if (!saved) return null;
    if (!saved.synced) return false;
    const now = await services.catalog.scopePeople(tmdbId, season, episode, true);
    if (!now.ok) return null;
    const mine = new Set(saved.people.filter((p) => p.byHand).map((p) => `${p.tmdbId}:${p.role}`));
    const line = (p: Pick<ScopeCredit, "role" | "character" | "order" | "episodes" | "guest" | "name" | "profilePath"> | (typeof saved.people)[number]) => [p.name, p.profilePath, p.role, p.character, p.order, p.episodes, p.guest].join("|");
    const have = saved.people.filter((p) => !p.byHand).map(line).sort().join("\n");
    const want = now.value.filter((p) => !mine.has(`${p.tmdbId}:${p.role}`)).map(line).sort().join("\n");
    if (now.value.length === 0 || have === want) return false;
    return (await saveScope(scope, now.value)).ok ? true : null;
  });

/** A collection's titles, and with them whether you have finished it: TMDB's, or one of yours that follows a link. */
export const refreshCollection = (collectionId: number): Promise<boolean> =>
  hourly(`collection:${collectionId}`, async () => {
    let changed: boolean;
    if (isMine(collectionId)) {
      const before = await services.myCollections.get(collectionId);
      if (!before.ok) return null;
      const { link, source } = before.value;
      if (!link || source === "imdb-file" || source === "own") return false;
      const after = await refreshMyCollection(before.value);
      if (!after.ok) return null;
      changed = JSON.stringify(after.value.items) !== JSON.stringify(before.value.items);
    } else {
      const before = await services.catalog.collection(collectionId);
      const after = await services.catalog.collection(collectionId, true);
      if (!after.ok) return null;
      changed = !before.ok || JSON.stringify(before.value) !== JSON.stringify(after.value);
    }
    if (changed) await (await import("@/lib/completions")).syncCollection(collectionId);
    return changed;
  });

/** Someone in your log. */
export const refreshPerson = (id: string, tmdbId: number): Promise<boolean> =>
  hourly(`person:${tmdbId}`, async () => {
    const person = await services.catalog.person(tmdbId, true);
    return person.ok ? updatePerson(id, person.value) : null;
  });
