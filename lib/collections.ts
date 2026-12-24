// lib/collections.ts
// Collections watched through like a season: TMDB's movie collections (trilogies, franchises), in release order, and your own,
// in your order, which can also hold shows and custom titles. Their parts, your viewings of them, and passes.
import { computePasses, stacksOf, type PassViewing, type Passes, type StackNode } from "@/lib/domain/passes";
import { itemKey } from "@/lib/domain/myCollections";
import { loadSeasons } from "@/lib/logShow";
import type { CollectionDetail, CollectionPart } from "@/lib/ports/catalog";
import type { CollectionViewing } from "@/lib/ports/log";
import type { StackEdit } from "@/lib/ports/passes";
import { fail, ok, type Result } from "@/lib/ports/result";
import { services } from "@/lib/services";
import { buildPasses } from "@/lib/showPasses";
import { localDay } from "@/lib/domain/dates";

const today = () => localDay();

/** True for a collection of your own, which goes by a negative id. */
export const isMine = (collectionId: number): boolean => collectionId < 0;

/**
 * True once a title is out. A film or show with no date yet is not out: it does not count until TMDB gives it a date that has
 * passed. A custom title counts unless it was given a date still to come.
 */
export const isOut = (p: { releaseDate: string | null; kind?: CollectionPart["kind"] }): boolean =>
  p.kind === "Custom" ? !p.releaseDate || p.releaseDate <= today() : !!p.releaseDate && p.releaseDate <= today();

/** Stands in for "no date yet", so the pass engine (which treats a missing date as aired) leaves the title out. */
const NOT_DATED = "9999-12-31";

/** What tells a part apart within its collection: its place in one of yours, its TMDB id in TMDB's. */
export const partId = (p: CollectionPart): number => p.key ?? p.tmdbId;

/** A collection's parts stand in for a season's episodes: season 1, "episode" = the part's id. */
export const partKey = (id: number) => ({ season: 1, episode: id });

export interface CollectionData {
  detail: CollectionDetail;
  viewings: CollectionViewing[];
  passes: Passes;
  edits: StackEdit[];
  stacks: StackNode[];
  /** The first part in order that is out and not yet seen in the current pass; null when none. */
  next: CollectionPart | null;
  /** Parts seen at least once (a show: watched all the way through at least once), by partId. */
  seenParts: Set<number>;
  /** The title in your log behind each part you have watched, by partId. */
  partMedia: Map<number, string>;
}

const asPass = (v: CollectionViewing): PassViewing => ({ id: v.id, scope: "episode", season: 1, episode: v.tmdbId ?? -1, date: v.watchedOn, addedAt: v.addedAt });

export function buildCollection(
  detail: CollectionDetail,
  viewings: readonly CollectionViewing[],
  resets: Parameters<typeof computePasses>[2],
  list: readonly PassViewing[] = viewings.map(asPass),
  partMedia: Map<number, string> = new Map(viewings.flatMap((v) => (v.tmdbId !== null ? [[v.tmdbId, v.mediaId] as const] : []))),
): Omit<CollectionData, "edits"> {
  const episodes = detail.parts.map((p) => ({ ...partKey(partId(p)), airDate: p.kind === "Custom" ? p.releaseDate : p.releaseDate ?? NOT_DATED }));
  const passes = computePasses(list, episodes, resets, today(), 1);
  const have = new Set(passes.events.map((e) => e.episode));
  const next = detail.parts.find((p) => isOut(p) && !have.has(partId(p))) ?? null;
  const seenParts = new Set(list.map((v) => v.episode ?? -1));
  return { detail, viewings: [...viewings], passes, stacks: stacksOf(passes.passes, 1), next, seenParts, partMedia };
}

/** One of your collections: its titles, with each show counted once it has been watched all the way through. */
async function loadMine(collectionId: number): Promise<Result<CollectionData>> {
  const [mine, chosen, resets, edits] = await Promise.all([
    services.myCollections.get(collectionId),
    services.images.chosen(`collection:${collectionId}`),
    services.passes.resets({ collectionId }),
    services.passes.edits({ collectionId }),
  ]);
  if (!mine.ok) return fail(mine.error);
  const items = mine.value.items.filter((i) => !i.removed);
  const parts: CollectionPart[] = items.map((i, n) => ({ tmdbId: i.tmdbId ?? 0, title: i.title, releaseDate: i.releaseDate, posterPath: i.posterPath, kind: i.kind, key: n + 1, mediaId: i.mediaId, linkRank: i.linkRank, about: [...(i.genres ?? []), ...(i.cast ?? []), ...(i.crew ?? [])] }));
  const pictures = chosen.ok ? chosen.value : {};
  const detail: CollectionDetail = {
    id: collectionId,
    name: mine.value.name,
    overview: mine.value.overview,
    posterPath: pictures.poster ?? parts.find((p) => p.posterPath)?.posterPath ?? null,
    backdropPath: pictures.backdrop ?? null,
    parts,
  };

  const watched = await services.log.viewingsOfTitles(items);
  if (!watched.ok) return fail(watched.error);
  const byItem = new Map(items.map((i, n) => [itemKey(i), n + 1] as const));
  const keyOf = (v: CollectionViewing) =>
    (v.tmdbId !== null && (v.category === "Movie" || v.category === "TV Show") ? byItem.get(`${v.category}:${v.tmdbId}`) : undefined) ?? byItem.get(`id:${v.mediaId}`);

  const list: PassViewing[] = [];
  const partMedia = new Map<number, string>();
  const shows = new Map<string, { key: number; tmdbId: number; viewings: CollectionViewing[] }>();
  for (const v of watched.value) {
    const key = keyOf(v);
    if (key === undefined) continue;
    partMedia.set(key, v.mediaId);
    const part = parts[key - 1];
    if (part.kind === "TV Show") {
      const show = shows.get(v.mediaId) ?? { key, tmdbId: part.tmdbId, viewings: [] };
      show.viewings.push(v);
      shows.set(v.mediaId, show);
    } else list.push({ id: v.id, scope: "episode", season: 1, episode: key, date: v.watchedOn, addedAt: v.addedAt });
  }
  // A show counts each time it was watched all the way through, as of the episode that finished it.
  await Promise.all(
    [...shows].map(async ([mediaId, show]) => {
      const [data, showResets] = await Promise.all([loadSeasons(show.tmdbId), services.passes.resets(mediaId)]);
      if (!data.ok) return;
      const built = buildPasses(show.viewings, data.value, showResets.ok ? showResets.value : [], today());
      for (const pass of built.show.passes) list.push({ id: pass.last.viewingId, scope: "episode", season: 1, episode: show.key, date: pass.last.date, addedAt: pass.last.addedAt });
    }),
  );
  return ok({ ...buildCollection(detail, watched.value, resets.ok ? resets.value : [], list, partMedia), edits: edits.ok ? edits.value : [] });
}

export async function loadCollection(collectionId: number): Promise<Result<CollectionData>> {
  if (isMine(collectionId)) return loadMine(collectionId);
  const [detail, viewings, resets, edits] = await Promise.all([
    services.catalog.collection(collectionId),
    services.log.collectionViewings(collectionId),
    services.passes.resets({ collectionId }),
    services.passes.edits({ collectionId }),
  ]);
  if (!detail.ok) return fail(detail.error);
  if (!viewings.ok) return fail(viewings.error);
  return ok({ ...buildCollection(detail.value, viewings.value, resets.ok ? resets.value : []), edits: edits.ok ? edits.value : [] });
}

/** Where tapping a part goes: the title in your log when you have one, otherwise its TMDB preview. */
export function partHref(p: CollectionPart, mediaId?: string | null): string {
  const own = mediaId ?? p.mediaId;
  if (own) return `/title/?id=${own}`;
  return `/preview/?kind=${p.kind === "TV Show" ? "tv" : "movie"}&id=${p.tmdbId}`;
}

/** "Movie:123" or "TV Show:45", as Home and browsing key titles; null for a custom title. */
export const partSeenKey = (p: CollectionPart): string | null => (p.kind === "Custom" ? null : `${p.kind ?? "Movie"}:${p.tmdbId}`);

/** "films" for a TMDB collection; "titles" for one of yours, which can hold shows and more. */
export const partsNoun = (detail: CollectionDetail, count = detail.parts.length): string =>
  isMine(detail.id) ? (count === 1 ? "title" : "titles") : count === 1 ? "film" : "films";

const SEVERAL_KEY = "filme-collections-several";

/**
 * Of these collections, the ones with fewer than two titles out so far, such as a film whose sequel is still to come. One that could
 * not be looked up is not among them. A collection with two titles out always will have, so that is remembered.
 */
export async function singleTitleCollections(ids: number[]): Promise<Set<number>> {
  let several: Set<number>;
  try {
    several = new Set(JSON.parse(localStorage.getItem(SEVERAL_KEY) ?? "[]") as number[]);
  } catch {
    several = new Set();
  }
  const single = new Set<number>();
  // Yours can gain and lose titles, so they are always counted again.
  await Promise.all([...new Set(ids)].filter((id) => isMine(id) || !several.has(id)).map(async (id) => {
    let parts: { releaseDate: string | null; kind?: CollectionPart["kind"] }[];
    if (isMine(id)) {
      const mine = await services.myCollections.get(id);
      if (!mine.ok) return;
      parts = mine.value.items.filter((i) => !i.removed);
    } else {
      const found = await services.catalog.collection(id);
      if (!found.ok) return;
      parts = found.value.parts;
    }
    if (parts.filter(isOut).length < 2) single.add(id);
    else if (!isMine(id)) several.add(id);
  }));
  try {
    localStorage.setItem(SEVERAL_KEY, JSON.stringify([...several]));
  } catch {
    // Counted again next time.
  }
  return single;
}
