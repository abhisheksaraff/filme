// components/StoryDesign.tsx
// The story pictures that are something to read or hold rather than posters to look at: a week of bars, a calendar with a flame on
// each day of the streak, a gold-framed collection and your ticket stubs. The bars and the calendar have a panel of their own, so
// they stay clear of whatever moves behind them.
"use client";

import Icon from "@/components/Icon";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { MONTH_NAMES } from "@/lib/domain/stats";
import type { SlideDesign } from "@/lib/domain/stories";

/** A picture that will not load is hidden rather than shown as a broken box. */
export const hideBroken = (e: { currentTarget: HTMLImageElement }) => { e.currentTarget.style.visibility = "hidden"; };

const postersAt = (paths: string[], size: "w185" | "w342"): string[] => paths.flatMap((path) => tmdbImageUrl(path, size) ?? []);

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

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

/** The month as a small calendar: a check on the days something was watched, a flame on the days of the streak. */
function Calendar({ year, month, seen, streak }: { year: number; month: number; seen: number[]; streak: number[] }) {
  const days = new Date(year, month, 0).getDate();
  // Monday first, like the week of bars.
  const blanks = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  return (
    <div className="w-72 rounded-3xl bg-[var(--panel)] p-4 shadow-2xl">
      <p className="mb-2 text-center font-serif text-lg">{MONTH_NAMES[month - 1]}</p>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {WEEK.map((d, i) => <span key={i} className="pb-1 text-[11px] font-medium opacity-60">{d}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => i + 1).map((day) => (
          <span key={day} className="flex h-8 items-center justify-center">
            {streak.includes(day) ? (
              <span className="text-[22px] leading-none">🔥</span>
            ) : seen.includes(day) ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--paper)]"><Icon name="check" size={14} /></span>
            ) : (
              <span className="text-xs opacity-50">{day}</span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A bar for each day of the week, Monday first, with the favourite day lit and the others soft. */
function Week({ counts, top }: { counts: number[]; top: number }) {
  const most = Math.max(1, ...counts);
  return (
    <div className="flex h-64 items-end gap-3 rounded-3xl bg-[var(--panel)] px-5 pb-4 pt-6 shadow-2xl">
      {counts.map((n, i) => (
        <div key={i} className="flex flex-col items-center gap-1.5">
          {i === top && <span className="text-xs font-semibold">{n}</span>}
          <div className={`w-8 rounded-full ${i === top ? "bg-current" : "bg-current/30"}`} style={{ height: `${Math.max(6, (n / most) * 168)}px` }} />
          <span className={`text-xs ${i === top ? "font-semibold" : "opacity-55"}`}>{WEEK[i]}</span>
        </div>
      ))}
    </div>
  );
}

/** Ticket stubs one over the other, tilted left and right in turn. */
export function Stubs({ urls }: { urls: string[] }) {
  const mid = (urls.length - 1) / 2;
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

/** The panel for a slide's design, or nothing for the designs that are made of posters. */
export default function StoryDesign({ design }: { design: SlideDesign | undefined }) {
  switch (design?.type) {
    case "week": return <Week counts={design.counts} top={design.top} />;
    case "calendar": return <Calendar year={design.year} month={design.month} seen={design.seen} streak={design.streak} />;
    case "collection": return <GoldFrame name={design.name} posters={design.posters} />;
    default: return null;
  }
}
