// lib/myCollections.ts
// Reading a collection from a link, the weekly refresh of linked collections, saving one with its pictures, and keeping what
// its titles are like (genres, cast, directors) so it can be searched.
import type { CoverChoice } from "@/components/PosterChooser";
import { mergeRead, parseCollectionLink, type CollectionLink, type ReadTitle } from "@/lib/domain/myCollections";
import type { ListedTitle } from "@/lib/ports/catalog";
import type { ItemDetails, MyCollection, MyCollectionDraft, MyCollectionItem, MyCollectionSource } from "@/lib/ports/myCollections";
import { fail, ok, type Result } from "@/lib/ports/result";
import { services } from "@/lib/services";
import { searchMemory } from "@/lib/searchMemory";
import { devLog } from "@/lib/devLog";

/** What every failed read of a link or file says, whatever the reason. */
export const UNABLE = "Unable to read link";

/** Enough for any real list; stops a runaway keyword at 1,000 titles. */
const MAX_PAGES = 50;
const IMDB_PAGES = 20;
/** IMDb ids looked up on TMDB at once. */
const BATCH = 8;

export interface ReadCollection {
  source: MyCollectionSource;
  link: string | null;
  name: string;
  overview: string | null;
  titles: ReadTitle[];
}

const asRead = (t: ListedTitle): ReadTitle => ({ kind: t.kind, tmdbId: t.tmdbId, title: t.title, releaseDate: t.releaseDate, posterPath: t.posterPath });

/** Each title once, in the order first seen. */
function unique(titles: ReadTitle[]): ReadTitle[] {
  const seen = new Set<string>();
  return titles.filter((t) => {
    const key = `${t.kind}:${t.tmdbId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Turns IMDb ids into TMDB titles, keeping their order; ids TMDB does not know are left out. */
async function fromImdbIds(ids: string[]): Promise<ReadTitle[]> {
  const out: (ReadTitle | null)[] = new Array(ids.length).fill(null);
  for (let i = 0; i < ids.length; i += BATCH) {
    const found = await Promise.all(ids.slice(i, i + BATCH).map((id) => services.catalog.findImdb(id)));
    found.forEach((res, j) => {
      if (res.ok && res.value) out[i + j] = asRead(res.value);
    });
  }
  return out.filter((t): t is ReadTitle => t !== null);
}

async function readParsed(link: CollectionLink, text: string): Promise<Result<ReadCollection>> {
  if (link.kind === "tmdb-list") {
    const first = await services.catalog.tmdbList(link.id, 1);
    if (!first.ok) return fail(UNABLE);
    const titles = first.value.items.map(asRead);
    for (let page = 2; page <= Math.min(first.value.totalPages, MAX_PAGES); page++) {
      const more = await services.catalog.tmdbList(link.id, page);
      if (!more.ok) return fail(UNABLE);
      titles.push(...more.value.items.map(asRead));
    }
    return ok({ source: "tmdb-list", link: text, name: first.value.name || "TMDB list", overview: first.value.overview, titles: unique(titles) });
  }
  if (link.kind === "tmdb-keyword") {
    const [first, name] = await Promise.all([services.catalog.keywordTitles(link.id, link.media, link.sortBy, 1), services.catalog.keywordName(link.id)]);
    if (!first.ok) return fail(UNABLE);
    const titles = first.value.items.map(asRead);
    for (let page = 2; page <= Math.min(first.value.totalPages, MAX_PAGES); page++) {
      const more = await services.catalog.keywordTitles(link.id, link.media, link.sortBy, page);
      if (!more.ok) return fail(UNABLE);
      titles.push(...more.value.items.map(asRead));
    }
    const fallback = decodeURIComponent(new URL(text).pathname.split("/")[2]?.replace(/^\d+-?/, "") ?? "").replace(/-/g, " ").trim();
    return ok({ source: "tmdb-keyword", link: text, name: (name.ok && name.value) || fallback || "TMDB keyword", overview: null, titles: unique(titles) });
  }
  // An IMDb list: its pages, until one brings nothing new.
  const ids: string[] = [];
  let name: string | null = null;
  for (let page = 1; page <= IMDB_PAGES; page++) {
    const res = await services.imdbLists.page(link.id, page);
    if (!res.ok) {
      if (page === 1) return fail(UNABLE);
      break;
    }
    name ??= res.value.name;
    const fresh = res.value.ids.filter((id) => !ids.includes(id));
    if (fresh.length === 0) break;
    ids.push(...fresh);
  }
  if (ids.length === 0) return fail(UNABLE);
  const titles = await fromImdbIds(ids);
  if (titles.length === 0) return fail(UNABLE);
  return ok({ source: "imdb-list", link: text, name: name || "IMDb list", overview: null, titles: unique(titles) });
}

/** Reads a TMDB list or keyword link, or an IMDb list link. Any failure says only "Unable to read link". */
export async function readCollectionLink(text: string): Promise<Result<ReadCollection>> {
  const link = parseCollectionLink(text);
  if (!link) return fail(UNABLE);
  try {
    const res = await readParsed(link, text.trim());
    return res.ok && res.value.titles.length === 0 ? fail(UNABLE) : res;
  } catch (err) {
    devLog("data", "a collection link could not be read", err);
    return fail(UNABLE);
  }
}

/** Saves a collection and then its poster and cover: a TMDB picture, an upload of yours, or (null) the first title's. */
export async function saveMyCollection(draft: MyCollectionDraft, poster: CoverChoice, backdrop: CoverChoice): Promise<Result<number>> {
  const saved = await services.myCollections.save(draft);
  if (!saved.ok) return saved;
  // Searches kept on the Search page may now be out of date.
  searchMemory.forgetResults();
  // What its titles are like is found out in the background, for searching.
  void services.myCollections.get(saved.value).then((c) => (c.ok ? fillCollectionDetails(c.value) : undefined));
  const scope = `collection:${saved.value}`;
  for (const [choice, kind] of [[poster, "poster"], [backdrop, "backdrop"]] as const) {
    if (choice?.kind === "tmdb") await services.images.useTmdbPicture(scope, kind, choice.path);
    else if (choice?.kind === "upload") {
      const added = await services.images.add({ scope }, kind, choice.blob, null);
      if (added.ok) await services.images.setDefault({ scope }, added.value.id);
    }
  }
  return saved;
}

/** Deletes a collection with the pictures you uploaded for it. Your viewings stay. */
export async function deleteMyCollection(id: number): Promise<Result<void>> {
  const uploads = await services.images.list({ scope: `collection:${id}` }, ["poster", "backdrop"]);
  if (uploads.ok) for (const image of uploads.value) await services.images.remove(image.id);
  searchMemory.forgetResults();
  return services.myCollections.remove(id);
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Reads the link of one collection again and merges in what changed; fails when the link could not be read. */
export async function refreshMyCollection(c: MyCollection): Promise<Result<MyCollection>> {
  if (!c.link || c.source === "imdb-file" || c.source === "own") return fail(UNABLE);
  const read = await readCollectionLink(c.link);
  if (!read.ok) return read;
  const items = mergeRead(c.items, read.value.titles, c.reordered);
  const next: MyCollection = { ...c, items, refreshedAt: new Date().toISOString() };
  const saved = await services.myCollections.save({ ...next });
  return saved.ok ? ok(next) : saved;
}

/**
 * Once a week for each linked collection, quietly when the app opens: new titles are added (where the link puts them unless
 * you reordered the list), and its card is brought up to date. A link that cannot be read is tried again next time.
 */
export async function weeklyCollectionRefresh(): Promise<void> {
  try {
    const all = await services.myCollections.list();
    if (!all.ok) return;
    const due = all.value.filter((c) => c.link && c.source !== "imdb-file" && c.source !== "own" && (!c.refreshedAt || Date.now() - Date.parse(c.refreshedAt) > WEEK_MS));
    if (due.length === 0) return;
    const { syncCollection } = await import("@/lib/completions");
    for (const c of due) {
      const res = await refreshMyCollection(c);
      devLog("jobs", `collection ${c.name}: ${res.ok ? `${res.value.items.length} titles` : res.error}`);
      if (res.ok) {
        await syncCollection(c.id);
        const fresh = await services.myCollections.get(c.id);
        if (fresh.ok) await fillCollectionDetails(fresh.value);
      }
    }
  } catch (err) {
    // Quiet by design.
    devLog("jobs", "a collection could not be refreshed", err);
  }
}

/** The most cast names kept per title: the main cast is what people search for. */
const CAST_KEPT = 15;

/**
 * Finds out what each title of a collection is like (genres, main cast, directors or creators) for the ones not yet known,
 * and keeps it with the collection, so it can be searched by them. TMDB titles are looked up once each; custom titles use
 * what your log already knows. Quiet: a title that cannot be looked up is tried again next time.
 */
export async function fillCollectionDetails(c: MyCollection): Promise<void> {
  try {
    const missing = c.items.filter((i) => !i.removed && !i.detailsAt);
    if (missing.length === 0) return;
    const out: { kind: MyCollectionItem["kind"]; tmdbId: number | null; mediaId: string | null; details: ItemDetails }[] = [];
    const custom = missing.filter((i) => i.kind === "Custom" && i.mediaId);
    if (custom.length > 0) {
      const logged = await services.myCollections.loggedDetails(custom.map((i) => i.mediaId as string));
      if (logged.ok) for (const i of custom) out.push({ kind: i.kind, tmdbId: null, mediaId: i.mediaId, details: logged.value.get(i.mediaId as string) ?? { genres: [], cast: [], crew: [] } });
    }
    for (const i of missing) {
      if (i.kind === "Custom" || i.tmdbId === null) continue;
      const res = await services.catalog.details({ kind: i.kind, tmdbId: i.tmdbId });
      if (!res.ok) continue;
      const d = res.value;
      const crew = [...new Set([...d.directors, ...d.credits.filter((p) => p.role === "director" || p.role === "creator").map((p) => p.name)])];
      out.push({ kind: i.kind, tmdbId: i.tmdbId, mediaId: null, details: { genres: d.genres, cast: d.cast.slice(0, CAST_KEPT), crew } });
    }
    if (out.length > 0) await services.myCollections.saveDetails(c.id, out);
  } catch (err) {
    // Quiet by design.
    devLog("jobs", `the titles of ${c.name} could not be looked up`, err);
  }
}

/** Fills in the details of every collection of yours that still has titles without them; run quietly when the app opens. */
export async function fillAllCollectionDetails(): Promise<void> {
  const all = await services.myCollections.list();
  if (!all.ok) return;
  for (const c of all.value) await fillCollectionDetails(c);
}
