// components/ShowSection.tsx
// A show's page body: progress, what to watch next (with a New tag) and its seasons.
"use client";

import Link from "next/link";
import SeasonTiles from "@/components/SeasonTiles";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { isNewSince, progressOf, type Cover, type EpisodeKey } from "@/lib/domain/tv";
import type { ShowData } from "@/lib/logShow";
import type { ShowPasses } from "@/lib/showPasses";
import RewatchLine from "@/components/RewatchLine";
import { localDay, spokenDay } from "@/lib/domain/dates";

const today = () => localDay();

interface Props {
  mediaId: string;
  data: ShowData | null;
  covers: Cover[];
  passes?: ShowPasses | null;
  inContinue?: boolean;
  /** Empties the rewatch in progress; returns a problem to show, or null. */
  onReset?: (season: number | null) => Promise<string | null>;
}

export default function ShowSection({ mediaId, data, covers, passes = null, inContinue = false, onReset }: Props) {
  if (!data) return <div className="skeleton h-32 rounded-2xl" />;

  const keys: EpisodeKey[] = data.seasons.flatMap((s) => s.episodes.map((e) => ({ season: e.season, episode: e.episode, airDate: e.airDate })));
  const progress = progressOf(covers, keys, today());
  const nextEp = progress.next ? data.seasons.flatMap((s) => s.episodes).find((e) => e.season === progress.next?.season && e.episode === progress.next?.episode) : null;
  const upcoming = data.status.next;

  return (
    <div className="flex flex-col gap-4">
      {passes ? (
        <RewatchLine passes={passes.show} onReset={onReset ? () => onReset(null) : undefined} />
      ) : (
        progress.aired > 0 && <p className="text-sm">{progress.watched} of {progress.aired} episodes watched</p>
      )}

      {progress.next && (
        <Link href={`/episode/?id=${mediaId}&s=${progress.next.season}&e=${progress.next.episode}`} className="flex items-center gap-3 rounded-3xl bg-neutral-100 p-3 dark:bg-neutral-900">
          {nextEp?.stillPath ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={tmdbImageUrl(nextEp.stillPath, "w342") ?? ""} alt="" loading="lazy" className="aspect-video w-28 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="aspect-video w-28 shrink-0 rounded-lg bg-neutral-300 dark:bg-neutral-700" />
          )}
          <span className="flex min-w-0 flex-col gap-0.5 text-sm">
            <span className="flex items-center gap-2 text-xs uppercase tracking-wide text-neutral-500">
              {covers.length === 0 ? "Start with" : "Next up"}
              {isNewSince(progress.next.airDate, covers) && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-medium text-white">New</span>}
            </span>
            <span className="font-serif text-base leading-tight">S{progress.next.season} E{progress.next.episode}{nextEp?.name ? ` · ${nextEp.name}` : ""}</span>
            {progress.next.airDate && <span className="text-neutral-500">Aired {spokenDay(progress.next.airDate)}</span>}
          </span>
        </Link>
      )}

      {!progress.next && upcoming && (
        <p className="rounded-3xl bg-neutral-100 p-3 text-sm dark:bg-neutral-900">
          You are up to date. Next: S{upcoming.season} E{upcoming.episode}{upcoming.name ? ` · ${upcoming.name}` : ""}{upcoming.airDate ? `, airs ${spokenDay(upcoming.airDate)}` : ""}.
        </p>
      )}

      <SeasonTiles data={data} covers={covers} passes={passes} inContinue={inContinue} hrefFor={(n) => `/season/?id=${mediaId}&n=${n}`} />
    </div>
  );
}
