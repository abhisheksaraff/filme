// components/CollectionForm.tsx
// The Collection tab of the new entry page: make a collection of your own, or edit one. Titles come from a TMDB or IMDb link for a whole collection,
// or the search box (TMDB movies and shows, and custom titles already in your log). They can be sorted,
// dragged into any order by their six dots, and removed. The poster and cover are picked like a title's.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CancelButton } from "@/components/EntryActions";
import DragList from "@/components/DragList";
import Icon from "@/components/Icon";
import LoadingOverlay from "@/components/LoadingOverlay";
import { ConfirmPopup } from "@/components/Popup";
import PosterChooser, { type CoverChoice } from "@/components/PosterChooser";
import ProblemPopup from "@/components/ProblemPopup";
import RoundButton from "@/components/RoundButton";
import SortButton from "@/components/SortButton";
import { toast } from "@/components/Toast";
import SuggestionList, { SUGGESTION_NOTE, SuggestionItem } from "@/components/ui/SuggestionList";
import { AREA, FIELD_SM_FULL } from "@/components/ui/fields";
import Labeled from "@/components/ui/Labeled";
import { useOutsideClose } from "@/components/ui/useOutsideClose";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { ITEM_SORTS, itemKey, mergeRead, posterPathOf, sortItems, type ItemSort } from "@/lib/domain/myCollections";
import { MEDIA_CATEGORIES, type MediaCategory } from "@/lib/domain/media";
import { clearHomeCache } from "@/lib/home/rows";
import { deleteMyCollection, readCollectionLink, saveMyCollection, UNABLE, type ReadCollection } from "@/lib/myCollections";
import type { MyCollectionItem, MyCollectionSource } from "@/lib/ports/myCollections";
import { services } from "@/lib/services";

const SEARCH_DELAY_MS = 450;
const CHIP = "rounded-full px-4 py-2 text-sm";
const CHIP_ON = "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950";
const CHIP_OFF = "bg-neutral-100 dark:bg-neutral-800";

/** A search match that can be added. */
interface Hit {
  item: MyCollectionItem;
  note: string;
}

const KIND_LABEL: Record<MyCollectionItem["kind"], string> = { Movie: "Movie", "TV Show": "TV Show", Custom: "Custom" };

interface Props {
  /** The collection to edit, or null for a new one. */
  collectionId: number | null;
  /** Back to logging a viewing, as the chosen type. */
  onLeave: (category: MediaCategory) => void;
  /** After saving or deleting. */
  onDone: () => void;
  /** Cancel was confirmed: leave without saving. */
  onCancel: () => void;
}

export default function CollectionForm({ collectionId, onLeave, onDone, onCancel }: Props) {
  const editing = collectionId !== null;
  const [loaded, setLoaded] = useState(!editing);
  const [name, setName] = useState("");
  const [overview, setOverview] = useState("");
  const [source, setSource] = useState<MyCollectionSource>("own");
  const [link, setLink] = useState<string | null>(null);
  const [linkText, setLinkText] = useState("");
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [reordered, setReordered] = useState(false);
  const [items, setItems] = useState<MyCollectionItem[]>([]);
  const [poster, setPoster] = useState<CoverChoice>(null);
  const [backdrop, setBackdrop] = useState<CoverChoice>(null);
  const [chosen, setChosen] = useState<Partial<Record<"poster" | "backdrop", string>>>({});
  const [covers, setCovers] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const searchWrap = useRef<HTMLDivElement>(null);
  // The text whose suggestions were closed by a tap elsewhere; typing more brings them back.
  const [closedFor, setClosedFor] = useState("");

  // Editing: the saved collection and the pictures chosen for it.
  useEffect(() => {
    if (collectionId === null) return;
    let cancelled = false;
    Promise.all([services.myCollections.get(collectionId), services.images.chosen(`collection:${collectionId}`)]).then(([res, pics]) => {
      if (cancelled) return;
      if (!res.ok) {
        setProblem(res.error);
        return;
      }
      const c = res.value;
      setName(c.name);
      setOverview(c.overview ?? "");
      setSource(c.source);
      setLink(c.link);
      setLinkText(c.link ?? "");
      setRefreshedAt(c.refreshedAt);
      setReordered(c.reordered);
      setItems(c.items);
      if (pics.ok) setChosen(pics.value);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [collectionId]);

  const shown = useMemo(() => items.filter((i) => !i.removed), [items]);
  const inList = useMemo(() => new Set(shown.map(itemKey)), [shown]);
  const linked = source === "tmdb-list" || source === "tmdb-keyword" || source === "imdb-list";

  // Search: TMDB's movies and shows, and the custom titles in your log, a moment after typing stops.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const [movies, shows, custom] = await Promise.all([services.catalog.search(q, "Movie", 6), services.catalog.search(q, "TV Show", 4), services.myCollections.searchCustom(q, 4)]);
      if (cancelled) return;
      const out: Hit[] = [];
      for (const res of [movies, shows]) {
        if (!res.ok) continue;
        for (const h of res.value) {
          out.push({
            item: { kind: h.kind, tmdbId: h.tmdbId, mediaId: null, title: h.title, releaseDate: h.releaseDate ?? null, posterPath: posterPathOf(h.posterUrl), linkRank: null, removed: false },
            note: [h.year, h.kind].filter(Boolean).join(" · "),
          });
        }
      }
      if (custom.ok) {
        for (const c of custom.value) out.push({ item: { kind: "Custom", tmdbId: null, mediaId: c.mediaId, title: c.title, releaseDate: c.releaseDate, posterPath: c.posterPath, linkRank: null, removed: false }, note: [c.releaseDate?.slice(0, 4), "Custom"].filter(Boolean).join(" · ") });
      }
      setHits(out);
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  // Covers to choose from: those of the first few titles (posters come straight from the titles themselves).
  const coverSources = useMemo(() => shown.filter((i) => i.kind !== "Custom").slice(0, 6).map((i) => `${i.kind}:${i.tmdbId}`).join(","), [shown]);
  useEffect(() => {
    if (!coverSources) return;
    let cancelled = false;
    const wanted = coverSources.split(",").map((k) => {
      const [kind, id] = k.split(":");
      return { kind: kind as "Movie" | "TV Show", tmdbId: Number(id) };
    });
    Promise.all(wanted.map((m) => services.catalog.images(m))).then((all) => {
      if (cancelled) return;
      setCovers([...new Set(all.flatMap((r) => (r.ok ? r.value.backdrops.slice(0, 4) : [])))]);
    });
    return () => {
      cancelled = true;
    };
  }, [coverSources]);
  const shownHits = query.trim().length >= 2 && closedFor !== query ? hits : [];
  useOutsideClose(searchWrap, shownHits.length > 0, () => setClosedFor(query));
  const coverList = coverSources ? covers : [];
  const posters = useMemo(() => [...new Set(shown.flatMap((i) => (i.posterPath && !i.posterPath.startsWith("http") ? [i.posterPath] : [])))], [shown]);

  /** The titles shown, in a new order; removed ones stay kept at the end so a refresh does not bring them back. */
  function arrange(next: MyCollectionItem[]) {
    setItems([...next, ...items.filter((i) => i.removed)]);
  }

  function add(hit: Hit) {
    const key = itemKey(hit.item);
    if (inList.has(key)) return;
    // A title you removed earlier comes back at the end.
    setItems([...items.filter((i) => itemKey(i) !== key), hit.item]);
    setQuery("");
    setHits([]);
    toast("Added");
  }

  function remove(item: MyCollectionItem) {
    const key = itemKey(item);
    // A title from the link is kept as removed, so the weekly refresh leaves it out.
    setItems(items.flatMap((i) => (itemKey(i) !== key ? [i] : i.linkRank !== null ? [{ ...i, removed: true }] : [])));
  }

  async function sortBy(sort: ItemSort | "keep") {
    if (sort === "keep") return;
    let watched = new Map<string, string>();
    if (sort.startsWith("watched")) {
      setBusy("Sorting…");
      const res = await services.log.viewingsOfTitles(shown);
      setBusy(null);
      if (!res.ok) return setProblem(res.error);
      watched = latestWatched(res.value, shown);
    }
    arrange(sortItems(shown, sort, (i) => watched.get(itemKey(i))));
    setReordered(sort !== "link");
  }

  /** Puts what a link or file gave into the form: the titles merged with any you have, the name if there is none yet. */
  function applyRead(read: ReadCollection) {
    const merged = mergeRead(items, read.titles, items.length > 0 && reordered);
    setItems(merged);
    setSource(read.source);
    setLink(read.link);
    setRefreshedAt(new Date().toISOString());
    if (!name.trim()) setName(read.name);
    if (!overview.trim() && read.overview) setOverview(read.overview);
    if (items.length === 0) setReordered(false);
    toast(`${read.titles.length} ${read.titles.length === 1 ? "title" : "titles"} read`);
  }

  async function importLink(text = linkText) {
    if (!text.trim()) return;
    setLinkProblem(null);
    setBusy("Reading the link…");
    const res = await readCollectionLink(text);
    setBusy(null);
    if (!res.ok) return setLinkProblem(UNABLE);
    applyRead(res.value);
  }

  async function save() {
    if (!name.trim()) return setProblem("Give the collection a name.");
    if (shown.length === 0) return setProblem("Add at least one title.");
    setBusy("Saving…");
    const res = await saveMyCollection(
      { id: collectionId, name, overview: overview || null, source: link ? source : "own", link, reordered, refreshedAt, items },
      poster,
      backdrop,
    );
    if (!res.ok) {
      setBusy(null);
      return setProblem(res.error);
    }
    // Its card and Home catch up in the background.
    void import("@/lib/completions").then((m) => m.syncCollection(res.value));
    clearHomeCache();
    setBusy(null);
    toast(editing ? "Collection saved" : "Collection added");
    onDone();
  }

  async function removeCollection() {
    if (collectionId === null) return;
    setBusy("Deleting…");
    const res = await deleteMyCollection(collectionId);
    setBusy(null);
    setConfirmDelete(false);
    if (!res.ok) return setProblem(res.error);
    clearHomeCache();
    toast("Collection deleted");
    onDone();
  }

  if (!loaded) return <ProblemPopup message={problem} onClose={() => { setProblem(null); onDone(); }} />;

  const sorts = [{ id: "keep" as const, label: "Keep this order" }, ...ITEM_SORTS.filter((s) => s.id !== "link" || (linked && items.some((i) => i.linkRank !== null)))];

  return (
    <div className="flex flex-col gap-5">
      <LoadingOverlay active={busy !== null} hiddenAtStart />
      <ProblemPopup message={problem} onClose={() => setProblem(null)} />

      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Type">
        {!editing && MEDIA_CATEGORIES.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={false} onClick={() => onLeave(c)} className={`${CHIP} ${CHIP_OFF}`}>{c}</button>
        ))}
        <button type="button" role="radio" aria-checked className={`${CHIP} ${CHIP_ON}`}>Collection</button>
      </div>

      <Labeled label="Collection name">
        <input className={FIELD_SM_FULL} placeholder="Name of the collection, such as Marvel Cinematic Universe" value={name} onChange={(e) => setName(e.target.value)} />
      </Labeled>
      <Labeled label="Description">
        <textarea className={AREA} rows={3} placeholder="What the collection is about" value={overview} onChange={(e) => setOverview(e.target.value)} />
      </Labeled>
      <section className="flex flex-col gap-2">
        <Labeled label="Import from link" plain>
          <div className="flex items-center gap-2">
            <input className={`${FIELD_SM_FULL} min-w-0`} inputMode="url" placeholder="Add a link to import collection" value={linkText}
              onChange={(e) => { setLinkText(e.target.value); setLinkProblem(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void importLink(); } }} />
            {/* Grey like Cancel until there is a link in the box, then black and ready to tap. */}
            <RoundButton icon="link" label="Import from this link" tone="dark" disabled={!linkText.trim() || busy !== null} onClick={() => void importLink()}
              className={linkText.trim() ? "" : "!bg-neutral-300 !text-neutral-500 disabled:!opacity-100 dark:!bg-neutral-600 dark:!text-neutral-400"} />
          </div>
        </Labeled>
        {linkProblem && <p className="px-1 text-sm text-red-600 dark:text-red-400">{linkProblem}</p>}
        {link && (
          <div className="flex items-center justify-between gap-2 pl-5 pr-1">
            <span className="text-[11px] text-neutral-400 dark:text-neutral-500">{refreshedAt ? `Last updated ${new Date(refreshedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : "Not read yet"}</span>
            <RoundButton icon="refresh" label="Check the link for new titles now" size="sm" disabled={busy !== null} onClick={() => void importLink(link)} />
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs text-neutral-500">Titles · {shown.length}</h2>
          <div className="flex items-center gap-2">
            {linked && reordered && items.some((i) => i.linkRank !== null) && <RoundButton icon="undo" label="Use the link's order" onClick={() => void sortBy("link")} />}
            {shown.length > 1 && <SortButton value={"keep" as ItemSort | "keep"} options={sorts} onChange={(v) => void sortBy(v)} label="Sort titles" />}
          </div>
        </div>
        <div ref={searchWrap} className="flex flex-col gap-1">
          <input className={FIELD_SM_FULL} placeholder="Search for a movie, show or custom title to add" value={query} onChange={(e) => setQuery(e.target.value)} />
          {shownHits.length > 0 && (
            <SuggestionList scroll label="Titles to add">
              {shownHits.map((hit) => {
                const added = inList.has(itemKey(hit.item));
                const thumb = tmdbImageUrl(hit.item.posterPath, "w185");
                return (
                  <SuggestionItem key={itemKey(hit.item)}>
                    <button type="button" disabled={added} onClick={() => add(hit)} className="flex w-full items-center gap-3 p-2 text-left disabled:opacity-60">
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumb} alt="" className="h-14 w-10 rounded-lg object-cover" />
                      ) : (
                        <span className="h-14 w-10 rounded-lg bg-neutral-400 dark:bg-neutral-600" />
                      )}
                      <span className="flex min-w-0 flex-1 flex-col text-sm">
                        <span className="truncate font-medium">{hit.item.title}</span>
                        <span className={SUGGESTION_NOTE}>{hit.note}</span>
                      </span>
                      {added ? <span className="flex items-center gap-1 pr-2 text-xs"><Icon name="check" size={14} /> Added</span>  : null}
                    </button>
                  </SuggestionItem>
                );
              })}
            </SuggestionList>
          )}
        </div>
        <DragList
          items={shown}
          keyOf={itemKey}
          disabled={busy !== null}
          onReorder={(next) => { arrange(next); setReordered(true); }}
          render={(item, handle) => {
            const thumb = tmdbImageUrl(item.posterPath, "w185");
            return (
              <div className="flex items-center gap-3 rounded-3xl bg-neutral-100 p-2 dark:bg-neutral-900">
                {thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="h-14 w-10 shrink-0 rounded-lg bg-neutral-300 dark:bg-neutral-700" />
                )}
                <span className="flex min-w-0 flex-1 flex-col text-sm">
                  <span className="truncate font-medium">{item.title}</span>
                  <span className="text-xs text-neutral-500">{[item.releaseDate?.slice(0, 4) || "No date yet", KIND_LABEL[item.kind]].join(" · ")}</span>
                </span>
                <RoundButton icon="close" label={`Remove ${item.title}`} size="sm" onClick={() => remove(item)} />
                {handle}
              </div>
            );
          }}
        />
      </section>

      <PosterChooser title="Poster" shape="poster" paths={posters} defaultPath={chosen.poster ?? posters[0] ?? null} choice={poster} onChoose={setPoster} />
      <PosterChooser title="Cover" shape="backdrop" paths={coverList} defaultPath={chosen.backdrop ?? null} choice={backdrop} onChoose={setBackdrop} />

      <button type="button" disabled={busy !== null} onClick={() => void save()}
        className="rounded-full bg-neutral-950 px-5 py-4 text-base font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-950 wide:w-[22.5rem] wide:self-center">
        Save
      </button>
      <CancelButton shape="full" disabled={busy !== null} onClick={() => setConfirmCancel(true)} />
      {editing && (
        <div className="flex justify-center">
          <RoundButton icon="trash" label="Delete this collection" tone="danger" size="lg" disabled={busy !== null} onClick={() => setConfirmDelete(true)} />
        </div>
      )}

      {confirmCancel && (
        <ConfirmPopup title={editing ? "Discard your changes?" : "Discard this collection?"} message={editing ? "Your edits won't be saved." : "Everything you've entered here will be cleared."} confirmLabel="Discard" confirmIcon="trash"
          onConfirm={() => { setConfirmCancel(false); onCancel(); }} onCancel={() => setConfirmCancel(false)} />
      )}
      {confirmDelete && (
        <ConfirmPopup title="Delete this collection?" message={`${name || "The collection"} is removed with its card. Your viewings of its titles stay.`} confirmLabel="Delete" confirmIcon="trash"
          busy={busy !== null} onConfirm={() => void removeCollection()} onCancel={() => setConfirmDelete(false)} />
      )}
    </div>
  );
}

/** The day each title was last watched ("" when only watched with no date), from your viewings of them. */
function latestWatched(viewings: { mediaId: string; tmdbId: number | null; category: string; watchedOn: string | null }[], items: MyCollectionItem[]): Map<string, string> {
  const keys = new Set(items.map(itemKey));
  const out = new Map<string, string>();
  for (const v of viewings) {
    const byTmdb = v.tmdbId !== null ? `${v.category}:${v.tmdbId}` : null;
    const key = byTmdb && keys.has(byTmdb) ? byTmdb : `id:${v.mediaId}`;
    if (!keys.has(key)) continue;
    const day = v.watchedOn ?? "";
    if (!out.has(key) || day > (out.get(key) as string)) out.set(key, day);
  }
  return out;
}
