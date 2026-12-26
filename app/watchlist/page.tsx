// app/watchlist/page.tsx
// Watched: everything you have logged, with its own filter and order, which are kept on the account.
"use client";

import PageHeader from "@/components/PageHeader";
import ProblemPopup from "@/components/ProblemPopup";
import { toast } from "@/components/Toast";
import { useEffect, useMemo, useRef, useState } from "react";
import WatchedCard from "@/components/WatchedCard";
import Icon from "@/components/Icon";
import RoundButton from "@/components/RoundButton";
import ScopeSearchButton from "@/components/ScopeSearchButton";
import FilterButton from "@/components/FilterButton";
import ListFilterPanel, { PANEL } from "@/components/ListFilterPanel";
import { sortList } from "@/lib/domain/listSort";
import { passes } from "@/lib/domain/listFilter";
import { toTimeInput } from "@/lib/domain/time";
import { useFilterClose } from "@/hooks/useFilterClose";
import { useListFilter } from "@/hooks/useListFilter";
import { scoreKey } from "@/lib/ports/ratings";
import { takeJustAdded } from "@/lib/justAdded";
import { usePageState } from "@/lib/pageMemory";
import { useRequireSession } from "@/hooks/useRequireSession";
import type { DeletedEntry, RecentEntry } from "@/lib/ports/log";
import { services } from "@/lib/services";
import { ConfirmPopup } from "@/components/Popup";
import StackCard, { type LoadedCard } from "@/components/StackCard";
import { loadStacks } from "@/lib/showStacks";
import { loadCollection, singleTitleCollections } from "@/lib/collections";
import { findStack } from "@/lib/showPasses";
import type { StackNode } from "@/lib/domain/passes";
import type { Completion, StackEdit } from "@/lib/ports/passes";
import type { CollectionViewing } from "@/lib/ports/log";
import { localDay, spokenDay } from "@/lib/domain/dates";

/** How many more cards are drawn each time the end of the list comes near. */
const STEP = 30;

/** A stored completion card with what its first paint needs. */
interface WatchedStack {
  completion: Completion;
  node: StackNode;
  viewings: Map<string, CollectionViewing>;
  edits: StackEdit[];
  date: string | null;
}

type Item = { entry: RecentEntry } | { card: WatchedStack };

export default function WatchlistPage() {
  const ready = useRequireSession();
  // null until the list has really arrived, so "nothing logged" is only ever said when it is true.
  const [recent, setRecent] = useState<RecentEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [deleted, setDeleted] = useState<DeletedEntry[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [showDeleted, setShowDeleted] = useState(false);
  const [filter, setFilter] = useListFilter("watched", ready);
  const [filterOpen, setFilterOpen] = useState(false);
  useFilterClose(filterOpen, () => setFilterOpen(false));
  // Cards are drawn a screenful at a time as you scroll, so a long log stays quick.
  const [drawn, setDrawn] = usePageState("watched.drawn", STEP);
  const more = useRef<HTMLLIElement>(null);
  // IMDb scores by title (the catalogue's when there is none), looked up in the background for titles without one.
  const [scores, setScores] = useState<Map<string, number>>(new Map());
  // Seasons, series and collections finished, stored, so they are in place from the first paint.
  const [stored, setStored] = useState<WatchedStack[]>([]);
  const [storedReady, setStoredReady] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const [rows, edits, hidden] = await Promise.all([services.passes.completions(), services.passes.allEdits(), services.passes.hiddenCollectionIds()]);
      if (cancelled || !rows.ok) return;
      // A hidden collection's card stays off Watched (it still shows on the collection's own page).
      const hiddenIds = hidden.ok ? hidden.value : new Set<number>();
      const shown = rows.value.filter((c) => c.lastViewingId && !(c.collectionId !== null && hiddenIds.has(c.collectionId)));
      // Finishing a collection of one film is no feat; its card stays on the collection's own page until a second one is out.
      const single = await singleTitleCollections(shown.flatMap((c) => (c.collectionId !== null ? [c.collectionId] : [])));
      if (cancelled) return;
      const cards = shown.filter((c) => c.collectionId === null || !single.has(c.collectionId));
      const views = await services.log.viewingsByIds([...new Set(cards.map((c) => c.lastViewingId as string))]);
      if (cancelled || !views.ok) return;
      const byId = new Map(views.value.map((v) => [v.id, v] as const));
      const out: WatchedStack[] = [];
      for (const c of cards) {
        const last = byId.get(c.lastViewingId as string);
        if (!last) continue;
        const node: StackNode = {
          id: `${c.collectionId ?? c.mediaId}-${c.passKey}`,
          season: c.season,
          passKey: c.passKey,
          last: { viewingId: last.id, scope: "episode", season: c.season ?? 1, episode: 0, date: c.completedOn, addedAt: last.addedAt },
          items: [],
          editable: true,
        };
        const mine = (edits.ok ? edits.value : []).filter((e) => (c.collectionId !== null ? e.collectionId === c.collectionId : e.mediaId === c.mediaId));
        out.push({ completion: c, node, viewings: new Map([[last.id, last]]), edits: mine, date: c.completedOn });
      }
      if (!cancelled) setStored(out);
    })().catch(() => undefined).finally(() => !cancelled && setStoredReady(true));
    return () => {
      cancelled = true;
    };
  }, [ready, reload]);

  /** A card's episodes or films, fetched when it is opened. */
  async function loadItems(card: WatchedStack): Promise<LoadedCard | null> {
    const c = card.completion;
    if (c.collectionId !== null) {
      const res = await loadCollection(c.collectionId);
      if (!res.ok) return null;
      const node = findStack(res.value.stacks, c.season, c.passKey);
      return node ? { node, viewings: new Map(res.value.viewings.map((v) => [v.id, v] as const)), edits: res.value.edits } : null;
    }
    if (!c.mediaId) return null;
    const res = await loadStacks(c.mediaId);
    const node = res ? findStack(res.stacks, c.season, c.passKey) : null;
    return res && node ? { node, viewings: res.viewings, edits: res.edits } : null;
  }

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    Promise.all([services.log.recent(), services.log.deleted(10)]).then(([recentRes, deletedRes]) => {
      if (cancelled) return;
      if (recentRes.ok) {
        setRecent(recentRes.value);
        const items = recentRes.value.filter((r) => r.tmdbId !== null && (r.category === "Movie" || r.category === "TV Show")).map((r) => ({ mediaId: r.mediaId, kind: r.category as "Movie" | "TV Show", tmdbId: r.tmdbId, tmdbRating: r.score, releaseDate: r.releaseDate }));
        void services.ratings.scores(items, { fill: 12, onScore: (key, score) => !cancelled && setScores((m) => new Map(m).set(key, score)) }).then((m) => !cancelled && setScores((now) => new Map([...m, ...now])));
      } else setFailed(true);
      if (deletedRes.ok) setDeleted(deletedRes.value);
    }).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [ready, reload]);

  // Both ask first: what is asked about (and which way) is held here until the pop-up is answered.
  const [asking, setAsking] = useState<{ id: string; title: string; action: "restore" | "remove" } | null>(null);
  const [working, setWorking] = useState(false);

  async function confirmAsking() {
    if (!asking) return;
    setWorking(true);
    const res = asking.action === "restore" ? await services.log.restoreViewing(asking.id) : await services.log.deleteViewingNow(asking.id);
    setWorking(false);
    setAsking(null);
    if (!res.ok) return setProblem(res.error);
    setReload((n) => n + 1);
    toast(asking.action === "restore" ? "Viewing restored" : "Deleted for good");
  }

  const merged = useMemo(() => {
    const today = localDay();
    const scoreOf = (r: RecentEntry) => scores.get(scoreKey({ mediaId: r.mediaId, kind: r.category as "Movie", tmdbId: r.tmdbId })) ?? r.score;
    const { sort } = filter;
    // Newest and oldest go by the day watched (a month or a year alone counts from its start), and within a day by the time; the
    // rest by score or release date.
    const ordered = sortList((recent ?? []).filter((r) => passes(filter, { type: r.category, place: r.venueType, date: r.watchedOn, score: scoreOf(r) }, today)), sort, {
      date: (r) => r.watchedOn,
      time: (r) => toTimeInput(r.watchedAt),
      score: scoreOf,
      release: (r) => r.releaseDate,
    });
    const cards = stored.filter((card) => {
      const last = card.viewings.get(card.node.last.viewingId);
      // A show's card has the show's score; a collection has none of its own.
      const score = card.completion.mediaId ? scores.get(card.completion.mediaId) ?? null : null;
      return passes(filter, { type: "Completed", place: last?.venueType, date: card.date, score }, today);
    });

    // Completion cards sit right next to the viewing that completed them (above it newest first, below it oldest first), so they
    // land in the right place even when nothing is dated. When that viewing is not in the list they go by the day they were
    // completed; under a sort that is not by date they go last.
    const list: Item[] = ordered.map((entry) => ({ entry }));
    const dayOf = (item: Item) => ("entry" in item ? item.entry.watchedOn : item.card.date) ?? "";
    const byDay = sort === "new" || sort === "old";
    for (const card of sortList(cards, byDay ? sort : "new", { date: (c) => c.date, score: () => null, release: () => null })) {
      const own = byDay ? list.findIndex((m) => "entry" in m && m.entry.id === card.completion.lastViewingId) : -1;
      if (own >= 0) {
        list.splice(sort === "new" ? own : own + 1, 0, { card });
        continue;
      }
      const day = card.date ?? "";
      const at = !byDay || !day ? -1 : list.findIndex((m) => (sort === "new" ? dayOf(m) < day : dayOf(m) > day || dayOf(m) === ""));
      list.splice(at < 0 ? list.length : at, 0, { card });
    }
    return list;
  }, [recent, stored, scores, filter]);

  // Coming from a new entry, the page opens on its card: enough cards are drawn to reach it, then it is brought into view.
  const [added] = useState(takeJustAdded);
  const arrived = useRef(added === null);
  const addedAt = added === null ? -1 : merged.findIndex((m) => "entry" in m && m.entry.id === added);
  useEffect(() => {
    if (arrived.current || recent === null || !storedReady) return;
    if (addedAt < 0) {
      arrived.current = true;
      if (recent.some((r) => r.id === added)) toast("Saved, but hidden by your filter");
      return;
    }
    if (drawn <= addedAt) return setDrawn(addedAt + STEP);
    arrived.current = true;
    const show = () => document.getElementById(`v-${added}`)?.scrollIntoView({ block: "center" });
    show();
    // Cards above it settle to their full height a moment later.
    const again = setTimeout(show, 350);
    const stop = () => clearTimeout(again);
    window.addEventListener("pointerdown", stop, { once: true });
    window.addEventListener("wheel", stop, { once: true, passive: true });
  }, [added, addedAt, recent, storedReady, drawn, setDrawn]);

  // The next cards are drawn once the end of the ones on screen comes near.
  const left = merged.length - drawn;
  useEffect(() => {
    const el = more.current;
    if (!el || left <= 0) return;
    const watcher = new IntersectionObserver((hits) => {
      if (hits.some((h) => h.isIntersecting)) setDrawn((n) => n + STEP);
    }, { rootMargin: "1200px 0px" });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [left, setDrawn]);

  if (!ready) return null;

  const total = (recent?.length ?? 0) + stored.length;

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl min-[1800px]:max-w-[1760px] flex-col gap-5 px-6 pb-4 pt-0">
      <PageHeader title="Watched">
        <ScopeSearchButton scope="watched" />
        <FilterButton open={filterOpen} onToggle={() => setFilterOpen((o) => !o)} />
      </PageHeader>
      {filterOpen && (
        <div className="relative z-50 -mt-3">
          <ListFilterPanel page="watched" filter={filter} onChange={setFilter} shown={merged.length} total={total} places={[...(recent ?? []), ...stored.map((c) => c.viewings.get(c.node.last.viewingId))].map((v) => v?.venueType)} className={PANEL} />
        </div>
      )}

      <ProblemPopup message={problem} onClose={() => setProblem(null)} />

      <ul className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start lg:grid-cols-3 min-[1800px]:grid-cols-5">
        {merged.slice(0, drawn).map((item, i) => "card" in item ? (
          <StackCard key={item.card.node.id} node={item.card.node} viewings={item.card.viewings} edits={item.card.edits} showTitle index={i}
            completions={[item.card.completion]} collectionId={item.card.completion.collectionId ?? undefined}
            label={item.card.completion.collectionId !== null ? item.card.completion.collectionName ?? "Collection" : undefined}
            load={() => loadItems(item.card)}
            show={(() => { const v = item.card.viewings.get(item.card.node.last.viewingId); const coll = item.card.completion.collectionId !== null; return { mediaId: v?.mediaId ?? "", title: coll ? item.card.completion.collectionName ?? v?.title ?? "" : v?.title ?? "", category: coll ? "Movie" : "TV Show", posterPath: v?.posterPath ?? null }; })()} />
        ) : <WatchedCard key={item.entry.id} entry={item.entry} index={i} notes={item.entry.notes} />)}
        {recent === null && !failed && Array.from({ length: 3 }, (_, i) => <li key={i} className="skeleton h-64 rounded-2xl" />)}
        {failed && <li className="text-sm text-neutral-500">We&apos;re having some trouble loading your viewings. Please check back later.</li>}
        {recent !== null && recent.length === 0 && <li className="text-sm text-neutral-500">Nothing logged yet.</li>}
        {recent !== null && total > 0 && merged.length === 0 && <li className="text-sm text-neutral-500">No items.</li>}
        {left > 0 && <li key={`more-${drawn}`} ref={more} aria-hidden className="h-px" />}
      </ul>

      {deleted.length > 0 && (
        <section className="mt-10 flex flex-col gap-2">
          <button type="button" aria-expanded={showDeleted} onClick={() => setShowDeleted((o) => !o)} className="flex items-center justify-between text-left">
            <h2 className="font-serif text-xl">Recently deleted</h2>
            <Icon name={showDeleted ? "minus" : "plus"} size={18} />
          </button>
          {showDeleted && (
            <>
              <p className="text-xs text-neutral-500">Kept for 24 hours.</p>
              <ul className="flex flex-col gap-2">
                {deleted.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{entry.title} · deleted {spokenDay(localDay(new Date(entry.deletedAt)))}</span>
                    <span className="flex gap-2">
                      <RoundButton icon="undo" label="Restore" size="sm" onClick={() => setAsking({ id: entry.id, title: entry.title, action: "restore" })} />
                      <RoundButton icon="trash" label="Delete now" size="sm" tone="danger" onClick={() => setAsking({ id: entry.id, title: entry.title, action: "remove" })} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {asking && (
        <ConfirmPopup
          title={asking.action === "restore" ? "Restore this viewing?" : "Delete for good?"}
          message={asking.action === "restore" ? `${asking.title} goes back to your Watched list.` : `${asking.title} is removed now, with its pictures, and cannot be restored. A venue only it used goes too.`}
          confirmLabel={asking.action === "restore" ? "Restore" : "Delete"}
          confirmIcon={asking.action === "restore" ? "undo" : "trash"}
          busy={working}
          onConfirm={() => void confirmAsking()}
          onCancel={() => setAsking(null)}
        />
      )}
    </main>
  );
}
