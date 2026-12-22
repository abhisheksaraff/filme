// components/StoryDesign.tsx
// The picture on each story slide: a podium of posters, a map, a fan of posters or tickets, a scrolling wall, a week of bars, a
// calendar, a person, a gold-framed collection, a quiz. It fills the upper part of the screen; the words sit below it.
"use client";

import { useEffect, useState } from "react";
import FlatMap from "@/components/FlatMap";
import Icon from "@/components/Icon";
import type { Memory } from "@/hooks/useStoryMemories";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { MONTH_NAMES } from "@/lib/domain/stats";
import type { SlideDesign } from "@/lib/domain/stories";
import type { VenuePoint } from "@/lib/ports/browse";
import { services } from "@/lib/services";

/** A picture that will not load is hidden rather than shown as a broken box. */
const hideBroken = (e: { currentTarget: HTMLImageElement }) => { e.currentTarget.style.visibility = "hidden"; };

const postersAt = (paths: string[], size: "w185" | "w342"): string[] => paths.flatMap((path) => tmdbImageUrl(path, size) ?? []);

/** The favourite big, with the runners-up smaller and tucked behind, marked #2 and #3. */
function Podium({ ranked }: { ranked: { title: string; posterPath: string | null }[] }) {
  const [first, second, third] = ranked;
  const url = (p?: { posterPath: string | null }) => tmdbImageUrl(p?.posterPath ?? null, "w342");
  const badge = (n: number, side: string) => (
    <span className={`absolute -top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-bold text-neutral-950 shadow-lg ${side}`}>#{n}</span>
  );
  return (
    <div className="relative h-72 w-72">
      {third && url(third) && (
        <div className="absolute right-0 top-14 z-10 w-32 rotate-[7deg]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url(third) as string} alt="" className="w-full rounded-xl shadow-xl" />
          {badge(3, "-right-2")}
        </div>
      )}
      {second && url(second) && (
        <div className="absolute left-0 top-12 z-20 w-32 -rotate-[8deg]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url(second) as string} alt="" className="w-full rounded-xl shadow-xl" />
          {badge(2, "-left-2")}
        </div>
      )}
      {first && url(first) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url(first) as string} alt="" className="absolute left-1/2 top-2 z-30 w-44 -translate-x-1/2 rounded-xl shadow-2xl" />
      )}
    </div>
  );
}

/** Posters or ticket stubs held like a hand of cards, big, the middle one in front. */
function Fan({ urls, tickets = false }: { urls: string[]; tickets?: boolean }) {
  const mid = (urls.length - 1) / 2;
  if (tickets) {
    return (
      <div className="relative h-72 w-80">
        {urls.map((url, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={url} src={url} alt="" onError={hideBroken} className="absolute left-1/2 top-1/2 max-h-44 w-56 rounded-lg object-contain drop-shadow-2xl"
            style={{ transform: `translate(-50%, -50%) translate(${(i % 2 ? 1 : -1) * (urls.length > 1 ? 18 : 0)}px, ${(i - mid) * 62}px) rotate(${(i % 2 ? 1 : -1) * (urls.length > 1 ? 7 : 3)}deg)`, zIndex: i }} />
        ))}
      </div>
    );
  }
  const step = urls.length > 3 ? 50 : 76;
  return (
    <div className="relative h-64 w-80">
      {urls.map((url, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={url} src={url} alt="" onError={hideBroken} className={`absolute left-1/2 top-1/2 rounded-xl shadow-2xl ${urls.length > 3 ? "w-28" : "w-36"}`}
          style={{ transform: `translate(-50%, -50%) translate(${(i - mid) * step}px, ${Math.abs(i - mid) * 12}px) rotate(${(i - mid) * 7}deg)`, zIndex: 10 - Math.round(Math.abs(i - mid) * 2) }} />
      ))}
    </div>
  );
}

/** A still map of the venue and a small mosaic of posters from there. */
function Place({ name, posters }: { name: string; posters: string[] }) {
  const [point, setPoint] = useState<VenuePoint | null>(null);
  useEffect(() => {
    let cancelled = false;
    services.browse.venuePoints().then((res) => {
      if (!cancelled && res.ok) setPoint(res.value.find((p) => p.name === name) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [name]);
  return (
    <div className="flex flex-col items-center">
      {point && (
        <div className="pointer-events-none relative isolate h-52 w-60 overflow-hidden rounded-3xl shadow-2xl">
          <FlatMap points={[point]} focus={{ lon: point.longitude, lat: point.latitude, zoom: 14 }} still pinIcon="film" className="h-full" />
        </div>
      )}
      <div className={`flex justify-center ${point ? "-mt-10" : ""}`}>
        {postersAt(posters, "w185").slice(0, point ? 4 : 3).map((url, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={url} src={url} alt="" className={`relative rounded-lg shadow-xl ${point ? "w-[4.5rem]" : "w-28"} ${i > 0 ? "-ml-3" : ""}`} style={{ transform: `rotate(${(i % 2 ? 1 : -1) * (3 + i)}deg)`, zIndex: i }} />
        ))}
      </div>
    </div>
  );
}

const COLUMN_SECONDS = [46, 62, 54, 70];

/**
 * A tilted wall of posters and episode pictures filling the screen, each column slowly scrolling the other way. It darkens
 * towards the bottom, where the words are.
 */
export function StoryWall({ posters, stills = [], animate }: { posters: string[]; stills?: string[]; animate: boolean }) {
  const tiles = [
    ...postersAt(posters, "w185").map((url) => ({ url, wide: false })),
    ...stills.flatMap((path) => { const url = tmdbImageUrl(path, "w342"); return url ? [{ url, wide: true }] : []; }),
  ].sort((a, b) => a.url.localeCompare(b.url));
  if (tiles.length === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -inset-[25%] grid -rotate-12 grid-cols-4 gap-3 opacity-75">
        {COLUMN_SECONDS.map((seconds, c) => {
          // Six pictures per column, shown twice in a row so the scroll can loop without a jump.
          const column = Array.from({ length: 6 }, (_, k) => tiles[(c * 3 + k) % tiles.length]);
          return (
            <div key={c} className="flex flex-col gap-3" style={animate ? { animation: `${c % 2 ? "story-col-down" : "story-col-up"} ${seconds}s linear infinite` } : undefined}>
              {[...column, ...column].map((t, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={`${t.url}-${i}`} src={t.url} alt="" onError={hideBroken} className={`w-full rounded-lg object-cover shadow-md ${t.wide ? "aspect-video" : "aspect-[2/3]"}`} />
              ))}
            </div>
          );
        })}
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.45)_0%,rgba(0,0,0,0.12)_18%,rgba(0,0,0,0.2)_38%,rgba(0,0,0,0.86)_62%,rgba(0,0,0,0.94)_100%)]" />
    </div>
  );
}

/** A collection like a framed card: gold all round and deeper at the foot, with a crown coin in the corner beside its name. */
function GoldFrame({ name, posters }: { name: string; posters: string[] }) {
  const urls = postersAt(posters, "w342").slice(0, 6);
  // Full rows only, so the frame has no gaps: six, four, three, two or one.
  const shown = urls.slice(0, urls.length === 5 ? 4 : urls.length);
  const columns = shown.length === 6 || shown.length === 3 ? "grid-cols-3" : shown.length === 1 ? "grid-cols-1" : "grid-cols-2";
  const width = shown.length === 6 || shown.length === 3 ? "w-64" : shown.length === 1 ? "w-44" : shown.length === 4 ? "w-48" : "w-60";
  return (
    <div className={`gold-card relative rounded-3xl p-2.5 ${width}`}>
      <div className={`relative z-10 grid gap-1 overflow-hidden rounded-[0.9rem] ${columns}`}>
        {shown.map((url) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={url} src={url} alt="" onError={hideBroken} className="aspect-[2/3] w-full object-cover" />
        ))}
      </div>
      <div className="relative z-10 flex items-center gap-2 px-0.5 pb-1 pt-2.5">
        <span aria-hidden className="gold-coin flex h-8 w-8 shrink-0 items-center justify-center rounded-full"><Icon name="crown" size={18} /></span>
        <span className="gold-text-light min-w-0"><span className="line-clamp-2 text-left font-serif text-sm font-medium leading-tight">{name}</span></span>
      </div>
    </div>
  );
}

/** The month as a small calendar: a check on the days something was watched, a flame on the days of the streak. */
function Calendar({ year, month, seen, streak }: { year: number; month: number; seen: number[]; streak: number[] }) {
  const days = new Date(year, month, 0).getDate();
  // Monday first, like the week of bars.
  const blanks = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  return (
    <div className="w-72 rounded-3xl bg-white/12 p-4 shadow-2xl">
      <p className="mb-2 text-center font-serif text-lg text-white">{MONTH_NAMES[month - 1]}</p>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {WEEK.map((d, i) => <span key={i} className="pb-1 text-[11px] font-medium text-white/55">{d}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => i + 1).map((day) => (
          <span key={day} className="flex h-8 items-center justify-center">
            {streak.includes(day) ? (
              <span className="text-[22px] leading-none">🔥</span>
            ) : seen.includes(day) ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-neutral-950"><Icon name="check" size={14} /></span>
            ) : (
              <span className="text-xs text-white/45">{day}</span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

/** A bar for each day of the week, Monday first, with the favourite day lit and the others soft. */
function Week({ counts, top }: { counts: number[]; top: number }) {
  const most = Math.max(1, ...counts);
  return (
    <div className="flex h-56 items-end gap-3">
      {counts.map((n, i) => (
        <div key={i} className="flex flex-col items-center gap-1.5">
          {i === top && <span className="text-xs font-semibold text-white">{n}</span>}
          <div className={`w-8 rounded-full ${i === top ? "bg-white" : "bg-white/30"}`} style={{ height: `${Math.max(6, (n / most) * 168)}px` }} />
          <span className={`text-xs ${i === top ? "font-semibold text-white" : "text-white/50"}`}>{WEEK[i]}</span>
        </div>
      ))}
    </div>
  );
}

/** Their photo in a circle, with posters of what you saw them in fanned behind it. */
function Person({ name, posters }: { name: string; posters: string[] }) {
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    services.catalog.searchPeople(name).then((res) => {
      const match = res.ok ? res.value.find((p) => p.name === name) ?? res.value[0] : undefined;
      if (!cancelled) setPhoto(tmdbImageUrl(match?.profilePath ?? null, "w342"));
    });
    return () => {
      cancelled = true;
    };
  }, [name]);
  return (
    <div className="pointer-events-none relative flex h-72 w-72 items-center justify-center">
      {postersAt(posters, "w185").slice(0, 4).map((url, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={url} src={url} alt="" className="absolute w-24 rounded-lg opacity-85 shadow-xl"
          style={{ transform: `translate(${[-92, 92, -78, 78][i]}px, ${[-50, -44, 54, 60][i]}px) rotate(${[-14, 12, -6, 8][i]}deg)` }} />
      ))}
      <div className="relative z-10 h-44 w-44 overflow-hidden rounded-full border-4 border-white bg-white/20 shadow-2xl">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-serif text-5xl text-white">{name.slice(0, 1)}</span>
        )}
      </div>
    </div>
  );
}

/**
 * Three posters to tap. Tapping one shows whether it was right: the right one stays bright with a tick, the others dim,
 * and each shows its answer under it. Taps here never move the story on.
 */
function Quiz({ choices, answer, picked, onPick }: { choices: { title: string; posterPath: string | null; note: string }[]; answer: number; picked: number | null; onPick?: (i: number) => void }) {
  const done = picked !== null;
  return (
    <div data-nohold className="relative z-20 flex flex-col items-center gap-3">
      <div className="flex items-start gap-3">
        {choices.map((c, i) => {
          const url = tmdbImageUrl(c.posterPath, "w185");
          return (
            <button key={c.title} type="button" disabled={done} aria-label={c.title}
              onClick={(e) => { e.stopPropagation(); onPick?.(i); }}
              className={`flex w-[6.5rem] flex-col items-center gap-1.5 transition ${done && i !== answer ? "opacity-40" : ""} ${done && i === answer ? "scale-105" : ""}`}>
              <span className={`relative block w-full overflow-hidden rounded-lg shadow-xl ${done && i === answer ? "ring-4 ring-white" : ""}`}>
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt="" className="aspect-[2/3] w-full object-cover" />
                ) : (
                  <span className="flex aspect-[2/3] w-full items-center justify-center bg-white/20 p-2 text-xs text-white">{c.title}</span>
                )}
                {done && i === answer && <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white text-neutral-950"><Icon name="check" size={14} /></span>}
              </span>
              {done && <span className="text-[11px] leading-tight text-white/80">{c.note}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-white/60">{!done ? "Tap a poster" : picked === answer ? "You got it" : `It was ${choices[answer].title}`}</p>
    </div>
  );
}

/** The picture for a slide's design. Walls are drawn by the page itself, under everything else. */
export default function StoryDesign({ design, memories, picked = null, onPick }: { design: SlideDesign; memories: Memory[]; picked?: number | null; onPick?: (i: number) => void }) {
  switch (design.type) {
    case "podium": return <Podium ranked={design.ranked} />;
    case "place": return <Place name={design.name} posters={design.posters} />;
    case "format": return <Fan urls={postersAt(design.posters, "w342")} />;
    case "summary": return <Fan urls={postersAt(design.posters, "w342")} />;
    case "tickets": {
      const stubs = memories.filter((m) => m.kind === "stub").slice(0, 3).map((m) => m.url);
      return stubs.length > 0 ? <Fan urls={stubs} tickets /> : <Fan urls={postersAt(design.posters, "w342")} />;
    }
    case "week": return <Week counts={design.counts} top={design.top} />;
    case "calendar": return <Calendar year={design.year} month={design.month} seen={design.seen} streak={design.streak} />;
    case "person": return <Person name={design.name} posters={design.posters} />;
    case "collection": return <GoldFrame name={design.name} posters={design.posters} />;
    case "quiz": return <Quiz choices={design.choices} answer={design.answer} picked={picked} onPick={onPick} />;
    case "busy": return null;
  }
}

/** The posters a saved picture shows for a design, the most important first. */
export function designPosters(design: SlideDesign): string[] {
  if (design.type === "podium") return design.ranked.flatMap((r) => r.posterPath ?? []);
  if (design.type === "quiz") return design.choices.flatMap((c) => c.posterPath ?? []);
  if (design.type === "week" || design.type === "calendar") return [];
  return design.posters;
}
