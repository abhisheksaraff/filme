// components/StoryStickers.tsx
// The extras on a story slide: your own ticket stubs and photos, and cut-out stickers. Three at most, one in each corner of the
// picture's part of the screen, so none lies on another or over the words below.
"use client";

import { useState } from "react";
import { Accent } from "@/components/decor/art";
import type { Memory } from "@/hooks/useStoryMemories";
import { ART_NAMES, artUrl, isArt } from "@/lib/domain/storyArt";
import type { MediaPicture } from "@/lib/ports/media";

/** Where an extra sits: its centre and width as shares of the screen, and its tilt in degrees. */
export interface Slot {
  x: number;
  y: number;
  rot: number;
  size: number;
}

export type Extra = { slot: Slot } & ({ kind: "memory"; memory: Memory } | { kind: "picture"; url: string } | { kind: "charm"; name: string });

export const MAX_EXTRAS = 3;
/** At most this many are your own pieces, so there is room for a sticker. */
const MAX_MEMORIES = 2;

/** A small repeatable random number maker, so a slide keeps its extras in place while it shows and in its saved picture. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWith<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The four corners round the picture: under the title bar, and just above where the words begin. */
const CORNERS = [
  { side: -1, y: 0.155 },
  { side: 1, y: 0.17 },
  { side: -1, y: 0.505 },
  { side: 1, y: 0.49 },
] as const;

interface Wanted {
  /** The names chosen for this slide; undefined where nobody chose, which leaves it to the app's own stickers. */
  picks: string[] | undefined;
  /** The pictures found for the story. */
  found: MediaPicture[];
  /** A festival's own drawn charms, used on its slides when nothing was chosen. */
  charms: string[];
  memories: Memory[];
  index: number;
  seed: number;
  /** The picture is something to read (bars, a calendar): only stickers, and only above it. */
  quiet?: boolean;
}

/** What lies on a slide and where. The seed is new each time a story opens, so it changes every time. */
export function extrasFor({ picks, found, charms, memories, index, seed, quiet = false }: Wanted): Extra[] {
  const random = seeded(seed * 31 + index * 7919);
  const corners = shuffleWith(quiet ? CORNERS.slice(0, 2) : CORNERS, random);
  const mine = Array.from({ length: quiet ? 0 : Math.min(memories.length, MAX_MEMORIES) }, (_, k) => memories[(index * MAX_MEMORIES + k) % memories.length]);

  const names = picks ?? (charms.length > 0 ? [] : shuffleWith(ART_NAMES, random).slice(0, 2));
  const stickers = names.flatMap((name): ({ kind: "picture"; url: string } | { kind: "charm"; name: string })[] => {
    const real = shuffleWith(found.filter((p) => p.word === name), random)[0];
    if (real) return [{ kind: "picture", url: real.url }];
    return isArt(name) ? [{ kind: "picture", url: artUrl(name) }] : [];
  });
  if (!picks && charms.length > 0) stickers.push(...shuffleWith(charms, random).slice(0, 2).map((name) => ({ kind: "charm" as const, name })));

  return [
    ...mine.map((memory) => ({ kind: "memory" as const, memory })),
    ...stickers,
  ].slice(0, Math.min(MAX_EXTRAS, corners.length)).map((piece, k): Extra => {
    const { side, y } = corners[k];
    const tilt = Math.round(6 + random() * 9) * (random() < 0.5 ? -1 : 1);
    // Stubs hang over the edge like things dropped on a table; photos and stickers sit just inside it.
    const [inset, size] = piece.kind !== "memory" ? [0.135, 0.17 + random() * 0.03] : piece.memory.kind === "stub" ? [0.07, 0.36] : [0.12, 0.23];
    return { ...piece, slot: { x: side < 0 ? inset : 1 - inset, y, rot: tilt, size } };
  });
}

export default function StoryStickers({ extras, index, animate }: { extras: Extra[]; index: number; animate: boolean }) {
  /** Pictures that would not load, left out so no broken-picture box shows. */
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const drop = (url: string) => setBroken((all) => new Set([...all, url]));
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {extras.map((extra, k) => {
        const url = extra.kind === "memory" ? extra.memory.url : extra.kind === "picture" ? extra.url : null;
        if (url && broken.has(url)) return null;
        const { slot } = extra;
        return (
          <div
            key={`${index}-${k}`}
            className={animate ? "sticker-drift" : ""}
            style={{ position: "absolute", left: `${slot.x * 100}%`, top: `${slot.y * 100}%`, width: `${slot.size * 100}%`, maxWidth: extra.kind === "memory" ? 190 : 120, transform: `translate(-50%, -50%) rotate(${slot.rot}deg)`, animationDelay: `${k * -2.1}s`, filter: "drop-shadow(0 8px 12px rgba(0,0,0,0.38))" }}
          >
            {extra.kind === "charm" ? (
              <Accent name={extra.name} size={120} style={{ width: "100%", height: "auto" }} />
            ) : extra.kind === "memory" && extra.memory.kind === "photo" ? (
              <div className="bg-white p-1 pb-4">
                {/* Shown as plain pictures: the image store lets a page show your files but not read them. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={extra.memory.url} alt="" onError={() => drop(extra.memory.url)} className="aspect-[4/5] w-full object-cover" />
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url as string} alt="" onError={() => drop(url as string)} className={`h-auto w-full ${extra.kind === "memory" ? "rounded-md" : ""}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}
