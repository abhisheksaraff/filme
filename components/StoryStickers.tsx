// components/StoryStickers.tsx
// Cut-out pictures scattered at random round the edges of a story slide, tilted and drifting, like stickers.
"use client";

import { useState } from "react";
import { Accent } from "@/components/decor/art";
import type { Memory } from "@/hooks/useStoryMemories";

export type Sticker = { kind: "picture"; url: string } | { kind: "charm"; name: string };

/** Where a sticker sits: centre as a share of the screen, tilt in degrees and width as a share of the screen. */
export interface Slot {
  x: number;
  y: number;
  rot: number;
  size: number;
}

/** A small repeatable random number maker, so a slide keeps its stickers in place while it shows and in its saved picture. */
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

/** The list in a random order that stays the same for the same seed. */
export function shuffleWith<T>(list: readonly T[], seed: number): T[] {
  const random = seeded(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The bands round the edge where stickers may land, away from the text in the middle: top, bottom, left and right. */
const BANDS = [
  { x: [0.08, 0.92], y: [0.13, 0.22] },
  { x: [0.08, 0.92], y: [0.8, 0.92] },
  { x: [0.02, 0.13], y: [0.26, 0.76] },
  { x: [0.87, 0.98], y: [0.26, 0.76] },
] as const;

/** How many stickers a slide gets: seven, or four when its own stubs and photos are on it too. */
export const stickerCount = (withMemories: boolean) => (withMemories ? 4 : 7);

/**
 * Stickers for a slide at random spots round the edges, at random sizes and tilts, none on top of another. The seed is
 * new each time a story opens, so the stickers and where they lie change every time.
 */
export function stickersFor(pool: Sticker[], index: number, seed: number, count: number): { sticker: Sticker; slot: Slot }[] {
  if (pool.length === 0) return [];
  const random = seeded(seed * 31 + index * 7919);
  const placed: Slot[] = [];
  const want = Math.min(count, pool.length);
  for (let k = 0, tries = 0; placed.length < want && tries < 60; tries++, k++) {
    // Bands taken in turn, starting somewhere different on each slide, so the stickers spread round the screen.
    const band = BANDS[(k + Math.floor(random() * 4)) % BANDS.length];
    const size = 0.16 + random() * 0.11;
    const slot = { x: band.x[0] + random() * (band.x[1] - band.x[0]), y: band.y[0] + random() * (band.y[1] - band.y[0]), rot: Math.round(random() * 36 - 18), size };
    // Distances in screen widths: the screen is about 16 widths tall for every 9 wide.
    const apart = placed.every((p) => Math.hypot(p.x - slot.x, ((p.y - slot.y) * 16) / 9) > ((p.size + slot.size) / 2) * 1.05);
    if (apart) placed.push(slot);
  }
  return placed.map((slot, k) => ({ sticker: pool[(index * count + k) % pool.length], slot }));
}

/**
 * Where a slide's own ticket stubs and photos lie: half off the screen at the edges, tilted like things dropped on a table.
 * Centre and width are shares of the screen; "side" says which edge it hangs over.
 */
export const MEMORY_SLOTS = [
  { x: 0.02, y: 0.3, rot: -16, size: 0.4 },
  { x: 0.98, y: 0.7, rot: 13, size: 0.4 },
  { x: 0.04, y: 0.86, rot: 9, size: 0.34 },
  { x: 0.96, y: 0.2, rot: -9, size: 0.34 },
];

/** Up to four pieces for a slide: stubs lie flat, photos become little prints. Different ones on each slide. */
export function memoriesFor(memories: Memory[], index: number): { memory: Memory; slot: (typeof MEMORY_SLOTS)[number] }[] {
  if (memories.length === 0) return [];
  const count = Math.min(memories.length, MEMORY_SLOTS.length);
  return Array.from({ length: count }, (_, k) => ({ memory: memories[(index * MEMORY_SLOTS.length + k) % memories.length], slot: MEMORY_SLOTS[(k + index) % MEMORY_SLOTS.length] }));
}

export default function StoryStickers({ pool, index, seed, animate, memories = [] }: { pool: Sticker[]; index: number; seed: number; animate: boolean; memories?: Memory[] }) {
  /** Pictures that would not load, left out so no broken-picture box shows. */
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const drop = (url: string) => setBroken((all) => new Set([...all, url]));
  const pieces = memoriesFor(memories, index);
  const wash = pieces.find((m) => m.memory.kind === "photo" && !broken.has(m.memory.url))?.memory.url;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* A photo on the slide also washes softly behind everything, blurred and tinted by the slide's colours. */}
      {wash && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={wash} alt="" onError={() => drop(wash)} className="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-2xl" />
      )}
      {/* Shown as plain pictures: the image store lets a page show your files but not read them. */}
      {pieces.map(({ memory, slot }, k) => !broken.has(memory.url) && (
        <div
          key={`m-${index}-${k}`}
          className={animate ? "sticker-drift" : ""}
          style={{ position: "absolute", left: `${slot.x * 100}%`, top: `${slot.y * 100}%`, width: `${slot.size * 100}%`, maxWidth: 220, transform: `translate(-50%, -50%) rotate(${slot.rot}deg)`, animationDelay: `${k * -1.7}s`, filter: "drop-shadow(0 10px 16px rgba(0,0,0,0.4))" }}
        >
          {memory.kind === "photo" ? (
            <div className="bg-white p-1.5 pb-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={memory.url} alt="" onError={() => drop(memory.url)} className="aspect-[4/5] w-full object-cover" />
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={memory.url} alt="" onError={() => drop(memory.url)} className="h-auto w-full rounded-md" />
          )}
        </div>
      ))}
      {stickersFor(pool, index, seed, stickerCount(pieces.length > 0)).map(({ sticker, slot }, k) => !(sticker.kind === "picture" && broken.has(sticker.url)) && (
        <div
          key={`${index}-${k}`}
          className={animate ? "sticker-drift" : ""}
          style={{ position: "absolute", left: `${slot.x * 100}%`, top: `${slot.y * 100}%`, width: `${slot.size * 100}%`, maxWidth: 170, transform: `translate(-50%, -50%) rotate(${slot.rot}deg)`, animationDelay: `${k * -2.5}s`, filter: "drop-shadow(0 6px 10px rgba(0,0,0,0.35))" }}
        >
          {sticker.kind === "picture" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sticker.url} alt="" crossOrigin="anonymous" onError={() => drop(sticker.url)} className="h-auto w-full" />
          ) : (
            <Accent name={sticker.name} size={120} style={{ width: "100%", height: "auto" }} />
          )}
        </div>
      ))}
    </div>
  );
}
