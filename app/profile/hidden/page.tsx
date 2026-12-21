// app/profile/hidden/page.tsx
// Everything you have hidden (movies, shows, concerts, live events, custom titles and collections), newest first. A row opens its
// details page, where the Hidden button unhides it.
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import ProblemPopup from "@/components/ProblemPopup";
import { useRequireSession } from "@/hooks/useRequireSession";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { isMine } from "@/lib/collections";
import { previewHref } from "@/lib/home/rows";
import { services } from "@/lib/services";

interface Row {
  key: string;
  name: string;
  type: string;
  posterPath: string | null;
  href: string;
  hiddenAt: string;
}

/** A hidden collection's name and poster: your own from its saved items and chosen poster, TMDB's from TMDB. */
async function collectionRow(collectionId: number, hiddenAt: string | null, mine: Map<number, { name: string; poster: string | null }>): Promise<Row | null> {
  const chosen = await services.images.chosen(`collection:${collectionId}`);
  const picked = chosen.ok ? chosen.value.poster ?? null : null;
  let name: string;
  let poster: string | null;
  if (isMine(collectionId)) {
    const own = mine.get(collectionId);
    if (!own) return null;
    name = own.name;
    poster = picked ?? own.poster;
  } else {
    const res = await services.catalog.collection(collectionId);
    if (!res.ok) return null;
    name = res.value.name;
    poster = picked ?? res.value.posterPath;
  }
  return { key: `c:${collectionId}`, name, type: "Collection", posterPath: poster, href: `/collection/?id=${collectionId}`, hiddenAt: hiddenAt ?? "" };
}

export default function HiddenPage() {
  const ready = useRequireSession();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const [titles, collections, mine] = await Promise.all([services.hidden.list(), services.passes.hiddenCollectionList(), services.myCollections.list()]);
      if (cancelled) return;
      if (!titles.ok) return setProblem(titles.error);
      if (!collections.ok) return setProblem(collections.error);
      const own = new Map((mine.ok ? mine.value : []).map((c) => [c.id, { name: c.name, poster: c.items.find((i) => !i.removed && i.posterPath)?.posterPath ?? null }] as const));
      const titleRows: Row[] = titles.value.map((t) => ({
        key: `t:${t.category}:${t.tmdbId ?? t.mediaId}`,
        name: t.title,
        type: t.category,
        posterPath: t.posterPath,
        // A title in your log opens its own page; a TMDB title you have not logged opens its preview.
        href: t.mediaId ? `/title/?id=${t.mediaId}` : t.tmdbId !== null && (t.category === "Movie" || t.category === "TV Show") ? previewHref(t.category, t.tmdbId) : "/profile/hidden/",
        hiddenAt: t.hiddenAt ?? "",
      }));
      const collectionRows = (await Promise.all(collections.value.map((c) => collectionRow(c.collectionId, c.hiddenAt, own)))).flatMap((r) => (r ? [r] : []));
      if (!cancelled) setRows([...titleRows, ...collectionRows].sort((a, b) => b.hiddenAt.localeCompare(a.hiddenAt)));
    })();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  if (!ready) return null;

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-5 px-6 pb-4 pt-6 wide:pt-0">
      <PageHeader title="Hidden" />
      <p className="text-sm text-neutral-500">These stay off Home. Hidden collections also leave Watched. Search still finds them.</p>
      <ProblemPopup message={problem} onClose={() => setProblem(null)} />
      {!rows && !problem && <div className="skeleton h-40 rounded-2xl" />}
      {rows && rows.length === 0 && <p className="text-sm text-neutral-500">Nothing hidden.</p>}

      <ul className="flex flex-col gap-2">
        {rows?.map((r) => {
          const poster = tmdbImageUrl(r.posterPath, "w185");
          return (
            <li key={r.key}>
              {/* A slightly darker grey while pressed shows the tap landed. */}
              <Link href={r.href} className="flex items-center gap-3 rounded-2xl bg-neutral-100 p-2 transition-colors active:bg-neutral-200 dark:bg-neutral-900 dark:active:bg-neutral-800">
                {poster ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={poster} alt="" loading="lazy" className="aspect-[2/3] w-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="block aspect-[2/3] w-12 shrink-0 rounded-lg bg-neutral-200 dark:bg-neutral-800" />
                )}
                <span className="flex min-w-0 flex-col text-sm">
                  <span className="truncate font-serif text-base leading-tight">{r.name}</span>
                  <span className="text-neutral-500">{r.type}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
