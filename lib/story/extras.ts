// lib/story/extras.ts
// What lies round a slide's pictures: your own ticket stubs and photos, and cut-out stickers. Three at most, each in a corner of its
// own, and stickers come in twos or threes or not at all, since a single one looks like a mistake.
import type { Memory } from "@/hooks/useStoryMemories";
import { ART_NAMES, artUrl, isArt } from "@/lib/domain/storyArt";
import type { MediaPicture } from "@/lib/ports/media";
import { seeded } from "@/lib/story/flat";
import type { Layout } from "@/lib/story/layout";
import { cornerSize } from "@/lib/story/tickets";

/** Its centre and width in hundredths of the phone's width, and its tilt in degrees. */
export interface Slot {
  x: number;
  y: number;
  size: number;
  rot: number;
}

export type Extra = { slot: Slot } & ({ kind: "memory"; memory: Memory } | { kind: "picture"; url: string } | { kind: "charm"; name: string });

export const MAX_EXTRAS = 3;
const MAX_MEMORIES = 2;

const FREE: Record<Layout, [number, number][]> = {
  low: [[14, 38], [86, 41], [14, 109], [86, 106]],
  high: [[14, 183], [86, 180], [14, 109], [86, 112]],
  side: [[18, 44], [46, 38], [19, 172], [47, 181]],
  around: [[90, 70], [10, 69], [90, 187], [9, 187]],
  wall: [],
};
/** Round something to read, only the corners away from the words. */
const FREE_ROUND_PANEL: Partial<Record<Layout, [number, number][]>> = { low: [[13, 35], [87, 36]], high: [[13, 188], [87, 187]] };

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** With pictures filling their part, the only free corners are at the very foot. */
const FREE_AT_FOOT: Partial<Record<Layout, [number, number][]>> = { low: [[16, 197], [84, 195]], high: [[15, 203], [85, 201]] };

interface Wanted {
  /** The names chosen for this slide; undefined where nobody chose, which leaves it to the app's own stickers. */
  picks: string[] | undefined;
  /** The pictures found for the story. */
  found: MediaPicture[];
  /** A festival's own drawn charms, used on its slides when nothing was chosen. */
  charms: string[];
  memories: Memory[];
  layout: Layout;
  /** The picture is something to read (bars, a calendar): only stickers, away from the words. */
  panel: boolean;
  /** The pictures leave no room round them. */
  crowded: boolean;
  seed: number;
}

type Sticker = { kind: "picture"; url: string } | { kind: "charm"; name: string };

export function extrasFor({ picks, found, charms, memories, layout, panel, crowded, seed }: Wanted): Extra[] {
  const random = seeded(seed * 31 + 17);
  const slots = shuffled((crowded ? FREE_AT_FOOT[layout] : panel ? FREE_ROUND_PANEL[layout] : FREE[layout]) ?? [], random);
  // Stubs and photos need a corner's room, which only the pictures above or below the words leave.
  const roomy = !panel && !crowded && (layout === "low" || layout === "high");
  const own = roomy ? shuffled(memories, random).slice(0, MAX_MEMORIES) : [];

  const names = picks ?? (charms.length > 0 ? [] : shuffled(ART_NAMES, random).slice(0, 3));
  const stickers = names.flatMap((name): Sticker[] => {
    const real = shuffled(found.filter((p) => p.word === name), random)[0];
    if (real) return [{ kind: "picture", url: real.url }];
    return isArt(name) ? [{ kind: "picture", url: artUrl(name) }] : [];
  });
  if (!picks && charms.length > 0) stickers.push(...shuffled(charms, random).slice(0, 3).map((name) => ({ kind: "charm" as const, name })));
  // One alone is given company from the app's own.
  if (stickers.length === 1) {
    const only = stickers[0];
    stickers.push({ kind: "picture", url: artUrl(shuffled(ART_NAMES.filter((n) => only.kind !== "picture" || artUrl(n) !== only.url), random)[0]) });
  }

  // Two of your own pieces fill a slide by themselves; now and then one steps back for a pair of stickers.
  const mine = own.length === 2 && stickers.length >= 2 && random() < 0.5 ? own.slice(0, 1) : own;
  const room = Math.min(MAX_EXTRAS, slots.length) - mine.length;
  const shown = room >= 2 ? stickers.slice(0, room) : [];

  return [...mine.map((memory) => ({ kind: "memory" as const, memory })), ...(shown.length >= 2 ? shown : [])].map((piece, k): Extra => {
    const [x, y] = slots[k];
    const tilt = Math.round(6 + random() * 9) * (random() < 0.5 ? -1 : 1);
    // Stubs hang over the edge like things dropped on a table; photos and stickers sit just inside it.
    if (piece.kind !== "memory") return { ...piece, slot: { x, y, rot: tilt, size: 17.5 + random() * 3 } };
    if (piece.memory.kind === "photo") return { ...piece, slot: { x, y, rot: tilt, size: 23 } };
    // A wide stub hangs over the edge; an upright one is narrow enough to lie inside it.
    const { w } = cornerSize(piece.memory.ratio);
    const out = Math.max(0, (w - 22) * 0.36);
    return { ...piece, slot: { x: x < 50 ? x - out : x + out, y, rot: tilt, size: w } };
  });
}
