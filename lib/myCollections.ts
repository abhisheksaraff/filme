// lib/myCollections.ts
// Reading a collection from a link or an IMDb export file, the weekly refresh of linked collections, and saving one with its pictures.
import type { CoverChoice } from "@/components/PosterChooser";
import { parseCsv } from "@/lib/importCsv";
import { mergeRead, parseCollectionLink, type CollectionLink, type ReadTitle } from "@/lib/domain/myCollections";
import type { ListedTitle } from "@/lib/ports/catalog";
import type { MyCollection, MyCollectionDraft, MyCollectionSource } from "@/lib/ports/myCollections";
import { fail, ok, type Result } from "@/lib/ports/result";
import { services } from "@/lib/services";

/** What every failed read of a link or file says, whatever the reason. */
export const UNABLE = "Unable to read link";
export const UNABLE_FILE = "Unable to read file";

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
  } catch {
    return fail(UNABLE);
  }
}

/** Reads the file IMDb's Export gives for a list: the IMDb ids in the Const column, in the list's Position order. */
export async function readImdbFile(file: File): Promise<Result<ReadCollection>> {
  try {
    const rows = parseCsv(await file.text());
    const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
    const id = head.indexOf("const");
    const position = head.indexOf("position");
    if (id < 0) return fail(UNABLE_FILE);
    const body = rows.slice(1).filter((r) => /^tt\d{5,10}$/.test((r[id] ?? "").trim()));
    if (position >= 0) body.sort((a, b) => Number(a[position]) - Number(b[position]));
    const ids = [...new Set(body.map((r) => r[id].trim()))];
    const titles = await fromImdbIds(ids);
    if (titles.length === 0) return fail(UNABLE_FILE);
    return ok({ source: "imdb-file", link: null, name: file.name.replace(/\.csv$/i, "").trim() || "IMDb list", overview: null, titles: unique(titles) });
  } catch {
    return fail(UNABLE_FILE);
  }
}

/** Saves a collection and then its poster and cover: a TMDB picture, an upload of yours, or (null) the first title's. */
export async function saveMyCollection(draft: MyCollectionDraft, poster: CoverChoice, backdrop: CoverChoice): Promise<Result<number>> {
  const saved = await services.myCollections.save(draft);
  if (!saved.ok) return saved;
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
      if (res.ok) await syncCollection(c.id);
    }
  } catch {
    // Quiet by design.
  }
}
