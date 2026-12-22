// components/StoryDesign.tsx
// The story pictures that are something to read or hold rather than posters to look at: a week of bars, a calendar with a flame on
// each day of the streak, a gold-framed collection and your ticket stubs. The bars and the calendar have a panel of their own, so
// they stay clear of whatever moves behind them.
"use client";

import Icon from "@/components/Icon";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import type { SlideDesign } from "@/lib/domain/stories";
import { MOST } from "@/lib/story/layout";
import { packTickets } from "@/lib/story/tickets";
import { useMemo } from "react";

/** A picture that will not load is hidden rather than shown as a broken box. */
export const hideBroken = (e: { currentTarget: HTMLImageElement }) => { e.currentTarget.style.visibility = "hidden"; };

const postersAt = (paths: string[], size: "w185" | "w342"): string[] => paths.flatMap((path) => tmdbImageUrl(path, size) ?? []);

/** A dark tile that stands for the ones that did not fit. */
const MoreTile = ({ count, className = "" }: { count: number; className?: string }) => (
  <span className={`flex items-center justify-center bg-neutral-950 font-serif text-white ${className}`}>+{count}</span>
);

/**
 * A collection like a framed card: gold all round and deeper at the foot, with a crown coin in the corner beside its name. One
 * poster for each title watched, then the ones still left, faded.
 */
function GoldFrame({ name, posters, left, total }: { name: string; posters: string[]; left: string[]; total: number }) {
  const watched = postersAt(posters, "w342"), rest = postersAt(left, "w342");
  const most = MOST.panel;
  const shown = watched.slice(0, total > most ? most - 1 : most);
  const more = total - shown.length;
  const room = more > 0 ? 0 : most - shown.length;
  const faded = rest.slice(0, rest.length > room ? Math.max(0, room - 1) : room);
  const hidden = room > 0 ? rest.length - faded.length : 0;
  const n = shown.length + faded.length + (more > 0 ? 1 : 0) + (hidden > 0 ? 1 : 0);
  const cols = n <= 3 ? n : n === 4 ? 2 : n <= 6 || n === 9 ? 3 : 4;
  const width = ["", "w-40", "w-56", "w-64", "w-64"][cols];
  return (
    <div className={`gold-card relative rounded-3xl p-2.5 ${n === 4 ? "w-48" : width}`}>
      <div className="relative z-10 grid gap-1 overflow-hidden rounded-[0.9rem]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {shown.map((url) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={url} src={url} alt="" onError={hideBroken} className="aspect-[2/3] w-full object-cover" />
        ))}
        {more > 0 && <MoreTile count={more} className="aspect-[2/3] text-xl" />}
        {faded.map((url) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={url} src={url} alt="" onError={hideBroken} className="aspect-[2/3] w-full object-cover opacity-35 grayscale" />
        ))}
        {hidden > 0 && <MoreTile count={hidden} className="aspect-[2/3] text-xl opacity-55" />}
      </div>
      <div className="relative z-10 flex items-center gap-2 px-0.5 pb-1 pt-2.5">
        <span aria-hidden className="gold-coin flex h-8 w-8 shrink-0 items-center justify-center rounded-full"><Icon name="crown" size={18} /></span>
        <span className="gold-text-light min-w-0"><span className="line-clamp-2 text-left font-serif text-sm font-medium leading-tight">{name}</span></span>
      </div>
    </div>
  );
}

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

/** A small calendar: a check on the days something was watched, a flame on the days of the streak. */
function Calendar({ title, days }: { title: string; days: ({ day: number; seen: boolean; streak: boolean } | null)[] }) {
  return (
    <div className="w-72 rounded-3xl bg-[var(--panel)] p-4 shadow-2xl">
      <p className="mb-2 text-center font-serif text-lg">{title}</p>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {WEEK.map((d, i) => <span key={i} className="pb-1 text-[11px] font-medium opacity-60">{d}</span>)}
        {days.map((d, i) => (
          <span key={i} className="flex h-8 items-center justify-center">
            {!d ? null : d.streak ? (
              <span className="text-[22px] leading-none">🔥</span>
            ) : d.seen ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--paper)]"><Icon name="check" size={14} /></span>
            ) : (
              <span className="text-xs opacity-50">{d.day}</span>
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
          <span className={`text-xs ${i === top ? "font-semibold" : "opacity-55"}`}>{n > 0 ? n : ""}</span>
          <div className={`w-8 rounded-full ${i === top ? "bg-current" : "bg-current/30"}`} style={{ height: `${Math.max(6, (n / most) * 168)}px` }} />
          <span className={`text-xs ${i === top ? "font-semibold" : "opacity-55"}`}>{WEEK[i]}</span>
        </div>
      ))}
    </div>
  );
}

/** One ticket: your own stub, or a drawn one with what was written down about it. Its ratio is its height divided by its width. */
export type Ticket = { ratio: number } & ({ url: string } | { title: string; venue: string | null; date: string | null });

/** A paper ticket with its barcode at the end: along the right of a wide one, along the foot of an upright or square one. */
function DrawnStub({ title, venue, date, ratio, w }: { title: string; venue: string | null; date: string | null; ratio: number; w: number }) {
  const upright = ratio >= 0.8;
  const size = upright ? w * Math.min(0.13, 0.08 * ratio + 0.03) : w * 0.088;
  return (
    <span className={`flex h-full w-full overflow-hidden rounded-[1.6cqw] bg-[#fbf6ea] text-neutral-900 ${upright ? "flex-col text-center" : "text-left"}`}>
      <span className="flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-[0.6cqw] px-[2.4cqw]">
        <span className={`font-serif leading-[1.1] ${upright ? "line-clamp-4" : "line-clamp-2"}`} style={{ fontSize: `${size}cqw` }}>{title}</span>
        {(upright ? [venue, date] : [[venue, date].filter(Boolean).join(" · ")]).map((line) => line && (
          <span key={line} className="truncate opacity-65" style={{ fontSize: `${size * 0.6}cqw` }}>{line}</span>
        ))}
      </span>
      <span className={`flex items-center justify-center border-dashed border-neutral-400 ${upright ? "h-[22%] border-t" : "w-[17%] border-l"}`}>
        <span className={upright ? "h-[58%] w-[78%] bg-[repeating-linear-gradient(90deg,#1c1917_0_5%,transparent_5%_8%,#1c1917_8%_10%,transparent_10%_14%)]" : "h-[70%] w-[62%] bg-[repeating-linear-gradient(180deg,#1c1917_0_6%,transparent_6%_10%,#1c1917_10%_13%,transparent_13%_18%)]"} />
      </span>
    </span>
  );
}

/** Every ticket, fitted together by its shape and tilted a little; past the limit the last says how many more there are. */
export function Stubs({ tickets }: { tickets: Ticket[] }) {
  const most = MOST.tickets;
  const shown = tickets.slice(0, tickets.length > most ? most - 1 : most);
  const more = tickets.length - shown.length;
  // The shapes themselves decide the arrangement, not the list they come in.
  const shapes = [...shown.map((t) => t.ratio), ...(more > 0 ? [shown[shown.length - 1].ratio] : [])].join();
  const spots = useMemo(() => packTickets(shapes ? shapes.split(",").map(Number) : []), [shapes]);
  return (
    <div className="relative h-0 w-0">
      {spots.map(({ x, y, w, h }, i) => {
        const t = shown[i];
        return (
          <div key={i} className="absolute drop-shadow-[0_1.5cqw_2.5cqw_rgba(0,0,0,0.4)]"
            style={{ width: `${w}cqw`, height: `${h}cqw`, zIndex: i, transform: `translate(-50%, -50%) translate(${x}cqw, ${y}cqw) rotate(${(i % 2 ? 1 : -1) * (spots.length < 4 ? 3 : 1.8)}deg)` }}>
            {!t ? (
              <MoreTile count={more} className="h-full w-full rounded-[1.6cqw] text-[6cqw]" />
            ) : "url" in t ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.url} alt="" onError={hideBroken} className="h-full w-full rounded-[1.6cqw] object-cover" />
            ) : <DrawnStub {...t} w={w} />}
          </div>
        );
      })}
    </div>
  );
}

/** The panel for a slide's design, or nothing for the designs that are made of posters. */
export default function StoryDesign({ design }: { design: SlideDesign | undefined }) {
  switch (design?.type) {
    case "week": return <Week counts={design.counts} top={design.top} />;
    case "calendar": return <Calendar title={design.title} days={design.days} />;
    case "collection": return <GoldFrame name={design.name} posters={design.posters} left={design.left} total={design.total} />;
    default: return null;
  }
}
