// app/profile/collections/page.tsx
// Your own collections: how far through each one you are, in your order (drag the six dots to change it). The plus makes a new one and the pencil edits one, both on the new entry page's Collection tab.
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import DragList from "@/components/DragList";
import PageHeader from "@/components/PageHeader";
import ProblemPopup from "@/components/ProblemPopup";
import RoundButton from "@/components/RoundButton";
import SearchBox, { matchesSearch } from "@/components/ui/SearchBox";
import { useRequireSession } from "@/hooks/useRequireSession";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { loadCollection } from "@/lib/collections";
import type { MyCollection } from "@/lib/ports/myCollections";
import { services } from "@/lib/services";

interface Progress {
  seen: number;
  total: number;
  done: boolean;
  /** The latest day watched, or when the latest viewing was added; "" when nothing is watched. */
  last: string;
  poster: string | null;
}

export default function MyCollectionsPage() {
  const ready = useRequireSession();
  const [list, setList] = useState<MyCollection[] | null>(null);
  const [progress, setProgress] = useState<Map<number, Progress>>(new Map());
  const [problem, setProblem] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    services.myCollections.list().then(async (res) => {
      if (cancelled) return;
      if (!res.ok) return setProblem(res.error);
      setList(res.value);
      // How far through each one you are, filled in as each is worked out.
      for (const c of res.value) {
        const data = await loadCollection(c.id);
        if (cancelled) return;
        if (!data.ok) continue;
        const { passes, viewings, detail } = data.value;
        const last = viewings.map((v) => v.watchedOn ?? "").sort().at(-1) ?? "";
        setProgress((now) => new Map(now).set(c.id, { seen: passes.seen, total: passes.total, done: passes.passes.length > 0 && passes.seen === 0, last, poster: detail.posterPath }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  const searching = query.trim() !== "";
  // Name, description, or the name of any title in it.
  const shown = (list ?? []).filter((c) => matchesSearch(query, [c.name, c.overview, ...c.items.filter((i) => !i.removed).map((i) => i.title)]));

  async function reorder(next: MyCollection[]) {
    setList(next);
    const res = await services.myCollections.reorder(next.map((c) => c.id));
    if (!res.ok) setProblem(res.error);
  }

  if (!ready) return null;

  const row = (c: MyCollection, handle: React.ReactNode | null) => {
    const p = progress.get(c.id);
    const poster = tmdbImageUrl(p?.poster ?? c.items.find((i) => !i.removed && i.posterPath)?.posterPath, "w185");
    const count = c.items.filter((i) => !i.removed).length;
    const note = !p ? `${count} ${count === 1 ? "title" : "titles"}` : p.done ? "Completed" : p.seen > 0 ? `${p.seen} of ${p.total} watched` : `${count} ${count === 1 ? "title" : "titles"}`;
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-neutral-100 p-2 dark:bg-neutral-900">
        <Link href={`/collection/?id=${c.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster} alt="" loading="lazy" className="aspect-[2/3] w-12 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="block aspect-[2/3] w-12 shrink-0 rounded-lg bg-neutral-200 dark:bg-neutral-800" />
          )}
          <span className="flex min-w-0 flex-col text-sm">
            <span className="truncate font-serif text-base leading-tight">{c.name}</span>
            <span className="text-neutral-500">{note}</span>
          </span>
        </Link>
        <RoundButton icon="edit" label={`Edit ${c.name}`} size="sm" href={`/scan/?collection=${c.id}`} />
        {handle}
      </div>
    );
  };

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-5 px-6 pb-4 pt-6 wide:pt-0">
      <PageHeader title="Collections">
        <RoundButton icon="plus" label="New collection" tone="dark" href="/scan/?collection=new" />
      </PageHeader>
      <ProblemPopup message={problem} onClose={() => setProblem(null)} />
      {!list && !problem && <div className="skeleton h-40 rounded-2xl" />}
      {list && list.length > 0 && <SearchBox value={query} onChange={setQuery} placeholder="Search collections" />}
      {searching && shown.length === 0 && <p className="px-1 text-sm text-neutral-500">No matches</p>}
      {/* Dragging only makes sense in the whole list, so the six dots hide while searching. */}
      {searching ? (
        <ul className="flex flex-col gap-2">{shown.map((c) => <li key={c.id}>{row(c, null)}</li>)}</ul>
      ) : (
        <DragList items={shown} keyOf={(c) => String(c.id)} onReorder={(next) => void reorder(next)} render={(c, handle) => row(c, handle)} />
      )}
    </main>
  );
}
