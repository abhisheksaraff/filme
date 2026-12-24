// app/title/page.tsx
// One title: a hero picture, credits, posters and every time it has been watched.
"use client";

import { keepIfSame } from "@/lib/same";
import ProblemPopup from "@/components/ProblemPopup";
import { toast } from "@/components/Toast";
import RoundButton from "@/components/RoundButton";
import PicturesViewer from "@/components/PicturesViewer";
import MoreLikeThis from "@/components/MoreLikeThis";
import RatingsLine from "@/components/RatingsLine";
import type { TitleLinks } from "@/lib/ports/ratings";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import TitleHero from "@/components/TitleHero";
import InfoCards, { timesText } from "@/components/InfoCards";
import TitleActions from "@/components/TitleActions";
import PersonCircle from "@/components/PersonCircle";
import PerformerInput from "@/components/PerformerInput";
import WatchedCard from "@/components/WatchedCard";
import StackCard, { cardOf, type ShowRef } from "@/components/StackCard";
import { useShowPasses } from "@/hooks/useShowPasses";
import { useRequireSession } from "@/hooks/useRequireSession";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { mediaCategorySchema } from "@/lib/domain/media";
import { syncCredits } from "@/lib/credits";
import { refreshTitle } from "@/lib/refresh";
import { syncScopes } from "@/lib/scopePeople";
import { startEntryFrom } from "@/lib/logPrefill";
import { logMovieNow, logOwnNow } from "@/lib/logMovie";
import { logShowNow } from "@/lib/logShow";
import WhenPopup from "@/components/WhenPopup";
import ShowSection from "@/components/ShowSection";
import { seenState } from "@/lib/domain/passes";
import { lastWatchedText, latestViewing } from "@/lib/domain/lastWatched";
import { useShowData } from "@/hooks/useShowData";
import { scopeRank, type Cover } from "@/lib/domain/tv";
import type { TitleCredits } from "@/lib/ports/browse";
import type { TitleDetail, ViewingSummary } from "@/lib/ports/log";

const NO_VIEWINGS: ViewingSummary[] = [];
import { services } from "@/lib/services";
import HideButton from "@/components/HideButton";
import { mediaCategorySchema as hideCategory } from "@/lib/domain/media";
import { localDay, dateLine } from "@/lib/domain/dates";

const ROLE_LABEL: Record<string, string> = { actor: "Cast", director: "Director", producer: "Producer", writer: "Writer", creator: "Creator", performer: "Performers", opener: "Openers" };

function TitleView() {
  const ready = useRequireSession();
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id");

  const [detail, setDetail] = useState<TitleDetail | null>(null);
  const [credits, setCredits] = useState<TitleCredits | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [wanted, setWanted] = useState(false);
  const [links, setLinks] = useState<TitleLinks | null>(null);
  const [viewer, setViewer] = useState<"poster" | "backdrop" | null>(null);
  const [menu, setMenu] = useState(false);
  const showData = useShowData(detail?.category === "TV Show" ? detail.tmdbId : null, ready);
  const sp = useShowPasses(detail?.category === "TV Show" ? detail.mediaId : null, detail?.viewings ?? NO_VIEWINGS, showData);

  useEffect(() => {
    if (!ready || !id) return;
    let cancelled = false;
    Promise.all([services.log.titleDetail(id), services.browse.titleCredits(id)]).then(([res, cr]) => {
      if (cancelled) return;
      if (res.ok) {
        setDetail((prev) => keepIfSame(prev, res.value));
        setProblem(null);
        if (res.value.tmdbId !== null && (res.value.category === "Movie" || res.value.category === "TV Show")) {
          services.wanted.status(res.value.category, res.value.tmdbId).then((s) => !cancelled && s.ok && setWanted(s.value.wanted));
        }
        if (res.value.category === "Movie" || res.value.category === "TV Show") {
          services.ratings.forTitle({ mediaId: res.value.mediaId, kind: res.value.category, tmdbId: res.value.tmdbId }).then((r) => !cancelled && r.ok && setLinks(r.value));
        }
        // Titles saved before credits existed get them the first time they are opened.
        if (cr.ok && cr.value.people.length === 0 && res.value.tmdbId !== null && (res.value.category === "Movie" || res.value.category === "TV Show")) {
          Promise.all([syncCredits(res.value.mediaId, res.value.category, res.value.tmdbId), syncScopes(res.value.mediaId)]).then(() => {
            services.browse.titleCredits(res.value.mediaId).then((again) => !cancelled && again.ok && setCredits(again.value));
          });
        }
        const { mediaId, category, tmdbId } = res.value;
        if (tmdbId !== null && (category === "Movie" || category === "TV Show")) void refreshTitle(mediaId, category, tmdbId).then((changed) => !cancelled && changed && setReload((n) => n + 1));
      } else setProblem(res.error);
      if (cr.ok) setCredits((prev) => keepIfSame(prev, cr.value));
    });
    return () => {
      cancelled = true;
    };
  }, [ready, id, reload]);

  async function toggleWanted() {
    if (!detail || detail.tmdbId === null || (detail.category !== "Movie" && detail.category !== "TV Show")) return;
    setBusy(true);
    setProblem(null);
    if (wanted) {
      const res = await services.wanted.remove(detail.mediaId);
      if (res.ok) {
        setWanted(false);
        toast("Removed from watchlist");
      }
      else setProblem(res.error);
    } else {
      const full = await services.catalog.details({ tmdbId: detail.tmdbId, kind: detail.category });
      const res = full.ok ? await services.wanted.add(full.value) : full;
      if (res.ok) {
        setWanted(true);
        toast("Added to watchlist");
      }
      else setProblem(res.error);
    }
    setBusy(false);
  }

  /** Opens the entry form for this title; for a show, with the season (and episode) already filled in. */
  function logAnother(season: number | null = null, episode: number | null = null) {
    if (!detail) return;
    const category = mediaCategorySchema.safeParse(detail.category);
    if (!category.success) return;
    // A title not on TMDB (a concert, a custom title) is passed by its id, so the new viewing goes on it, not on a copy.
    const onTmdb = detail.tmdbId !== null && (detail.category === "Movie" || detail.category === "TV Show");
    startEntryFrom({ category: category.data, title: detail.title, tmdbId: detail.tmdbId, season, episode, mediaId: onTmdb ? null : detail.mediaId });
    router.push("/scan/");
  }

  /** From the + on a show: one viewing for the whole series or a season, dated today, or the form to choose a date. */
  async function logShow(season: number | null, today: boolean, undated = false) {
    if (!today && !undated) return logAnother(season, null);
    if (!detail?.tmdbId) return;
    setBusy(true);
    setProblem(null);
    const full = await services.catalog.details({ tmdbId: detail.tmdbId, kind: "TV Show" });
    const res = full.ok ? await logShowNow(full.value, season, null, undated ? null : localDay()) : full;
    setBusy(false);
    setMenu(false);
    if (!res.ok) return setProblem(res.error);
    toast(season === null ? "Logged the whole series" : `Logged Season ${season}`);
    setReload((n) => n + 1);
  }

  /** From the + on anything but a show: one viewing today, with no date, or the form for the date and details. */
  async function logOne(date: string | null) {
    if (!detail) return;
    const category = mediaCategorySchema.safeParse(detail.category);
    if (!category.success) return;
    setBusy(true);
    setProblem(null);
    const onTmdb = detail.tmdbId !== null && detail.category === "Movie";
    const res = onTmdb ? await logMovieNow(detail.tmdbId as number, date) : await logOwnNow({ mediaId: detail.mediaId, category: category.data, title: detail.title }, date);
    setBusy(false);
    setMenu(false);
    if (!res.ok) return setProblem(res.error);
    toast("Logged");
    setReload((n) => n + 1);
  }

  if (!ready) return null;
  if (!id) return <main className="p-6 text-sm">No title selected.</main>;

  const backdrop = tmdbImageUrl(detail?.backdropPath, "w780") ?? tmdbImageUrl(detail?.posterPath, "w780");
  const poster = tmdbImageUrl(detail?.posterPath, "w342");
  const isShow = detail?.category === "TV Show";
  const isLive = detail?.category === "Concert" || detail?.category === "Live Event";
  const groups = Object.entries(
    (credits?.people ?? []).reduce<Record<string, TitleCredits["people"]>>((acc, p) => ({ ...acc, [p.role]: [...(acc[p.role] ?? []), p] }), {}),
  );
  const lastLine = lastWatchedText(latestViewing(detail?.viewings ?? []), isShow);
  const viewings = isShow ? [...(detail?.viewings ?? [])].sort((a, b) => scopeRank(a.season, a.episode) - scopeRank(b.season, b.episode)) : detail?.viewings ?? [];
  const byId = new Map((detail?.viewings ?? []).map((v) => [v.id, v] as const));
  // A show lists everything: its viewings and the completion cards, newest first once there are cards.
  const rows: ({ v: ViewingSummary; date: string | null } | { node: import("@/lib/domain/passes").StackNode; date: string | null })[] = [
    ...viewings.map((v) => ({ v, date: v.watchedOn })),
    ...(isShow ? sp.passes?.stacks ?? [] : []).map((node) => ({ node, date: node.last.date })),
  ];
  if (isShow && rows.some((r) => "node" in r)) rows.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const showRef = (d: NonNullable<typeof detail>): ShowRef => ({ mediaId: d.mediaId, title: d.title, category: d.category, posterPath: d.posterPath });
  // A show shows a ring on the plus button while it is being watched (first time or rewatch), an eye once finished, nothing before.
  const showState = isShow && sp.passes ? seenState(sp.passes.show) : null;
  const covers: Cover[] = (detail?.viewings ?? []).map((v) => ({ scope: v.scope, season: v.season, episode: v.episode, date: v.watchedOn }));

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-5">
      <TitleHero
        backdropUrl={backdrop}
        posterUrl={poster}
        title={detail?.title ?? ""}
        // When it came out; the year, length and type are in the Details card below.
        subtitle={detail ? (detail.category === "TV Show" ? dateLine(detail.releaseDate, "First aired", "Premieres") : detail.category === "Movie" ? dateLine(detail.releaseDate, "Released", "Releases") : dateLine(detail.releaseDate, "", "")) ?? "" : ""}
        loading={!detail && !problem}
        onCoverClick={detail ? () => setViewer("backdrop") : undefined}
        onPosterClick={detail ? () => setViewer("poster") : undefined}
        extra={detail && !isLive && <RatingsLine links={links} />}
      />

      <div className="flex flex-col gap-5 px-5 pb-8">
        <ProblemPopup message={problem} onClose={() => setProblem(null)} />

        {detail && (
          <>
            <InfoCards cards={[
              // The year is in the line under the name.
              { label: "Details", value: [detail.runtime ? `${detail.runtime} min` : null, detail.category].filter(Boolean).join(" · ") },
              { label: "Genres", value: credits?.genres.join(", ") },
              // A show counts the times you finished the whole series, not every episode you logged.
              { label: "Watched", value: timesText(isShow ? (sp.passes?.show.passes.length ?? 0) : detail.viewings.length) },
            ]} />

            {detail.overview && <p className="text-sm text-neutral-600 dark:text-neutral-400">{detail.overview}</p>}
            {lastLine && <p className="-mt-3 text-xs text-neutral-500">{lastLine}</p>}

            <TitleActions
              wanted={wanted}
              watched={showState ? showState.kind === "eye" : (detail.viewings ?? []).length > 0}
              progress={showState?.kind === "ring" ? showState.progress : undefined}
              canBookmark={detail.tmdbId !== null && (detail.category === "Movie" || detail.category === "TV Show")}
              watch={isLive ? null : { tmdbId: detail.tmdbId, kind: isShow ? "TV Show" : "Movie", title: detail.title, year: detail.releaseDate?.slice(0, 4) ?? null }}
              busy={busy}
              onToggleWanted={toggleWanted}
              onLog={() => setMenu(true)}
            />

            {isShow && detail.tmdbId !== null && <ShowSection mediaId={detail.mediaId} data={showData} covers={covers} passes={sp.passes} inContinue={sp.inContinue} onReset={sp.reset} />}

            {groups.map(([role, people]) => (
              <section key={role} className="flex flex-col gap-2">
                <h2 className="font-serif text-lg">{ROLE_LABEL[role] ?? role}</h2>
                <ul className="-mx-5 flex gap-3 overflow-x-auto px-5">
                  {people.map((p) => (
                    <PersonCircle key={`${p.personId}-${role}`} href={`/person/?id=${p.personId}`} name={p.name} profilePath={p.profilePath} note={p.character} />
                  ))}
                </ul>
              </section>
            ))}

            {isLive && <PerformerInput mediaId={detail.mediaId} onAdded={() => setReload((n) => n + 1)} />}

            <section className="flex flex-col gap-3">
              <h2 className="font-serif text-lg">Update photos</h2>
              <div className="flex gap-6">
                {([["poster", "posterFrame", "Poster"], ["backdrop", "coverFrame", "Cover"]] as const).map(([kind, icon, label]) => (
                  <div key={kind} className="flex flex-col items-center gap-1.5">
                    <RoundButton icon={icon} label={`Change the ${label.toLowerCase()}`} tone="dark" size="lg" onClick={() => setViewer(kind)} />
                    <span className="text-xs text-neutral-600 dark:text-neutral-400">{label}</span>
                  </div>
                ))}
              </div>
            </section>

            {detail.tmdbId !== null && (detail.category === "Movie" || detail.category === "TV Show") && <MoreLikeThis kind={detail.category} tmdbId={detail.tmdbId} />}
            {hideCategory.safeParse(detail.category).success && (() => {
              // A TMDB movie or show is hidden by its TMDB id, so it matches its preview page; anything else by its id in your log.
              const byTmdb = detail.tmdbId !== null && (detail.category === "Movie" || detail.category === "TV Show");
              return <HideButton title={{ category: hideCategory.parse(detail.category), tmdbId: byTmdb ? detail.tmdbId : null, mediaId: detail.mediaId, title: detail.title, posterPath: detail.posterPath }} />;
            })()}

            <h2 className="font-serif text-xl">Your viewings</h2>
            <ul className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start lg:grid-cols-3">
              {rows.map((row, i) =>
                "node" in row ? (
                  <StackCard key={row.node.id} node={row.node} viewings={byId} edits={sp.edits} completions={sp.completions} show={showRef(detail)} index={i} />
                ) : (
                  <WatchedCard key={row.v.id} index={i} showTitle={false} animate notes={row.v.notes} entry={cardOf(row.v, showRef(detail))} />
                ),
              )}
              {detail.viewings.length === 0 && <li className="text-sm text-neutral-500">No viewings left.</li>}
            </ul>
          </>
        )}
      </div>

      {/* From the show page only the whole series can be logged; seasons and episodes are logged from their own pages. */}
      {menu && detail && !isShow && (
        <WhenPopup
          what={detail.title}
          busy={busy}
          onToday={() => void logOne(localDay())}
          onForm={() => { setMenu(false); logAnother(); }}
          onUndated={() => void logOne(null)}
          onClose={() => setMenu(false)}
        />
      )}
      {menu && detail && isShow && (
        <WhenPopup
          what="the whole series"
          busy={busy}
          onToday={() => void logShow(null, true)}
          onForm={() => void logShow(null, false)}
          onUndated={() => void logShow(null, false, true)}
          onClose={() => setMenu(false)}
        />
      )}

      {viewer && detail && (
        <PicturesViewer
          mediaId={detail.mediaId}
          tmdbId={detail.tmdbId}
          category={detail.category}
          kind={viewer}
          currentPath={viewer === "poster" ? detail.posterPath : detail.backdropPath}
          onChanged={() => setReload((n) => n + 1)}
          onClose={() => setViewer(null)}
        />
      )}
    </main>
  );
}

export default function TitlePage() {
  return (
    <Suspense>
      <TitleView />
    </Suspense>
  );
}
