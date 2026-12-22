// lib/story/layout.ts
// Decides how each slide of a story is arranged: where the words go, what its pictures do and which variant of the look is behind
// them. Every choice comes from the story's random number, so a slide keeps its arrangement while it shows and in its saved picture.
// Places and sizes are in hundredths of the phone's width, on a phone 100 wide and 216.4 tall.
import type { Slide } from "@/lib/domain/stories";
import type { StoryStyle } from "@/lib/domain/storyStyles";
import { seeded } from "@/lib/story/flat";
import type { SceneView } from "@/lib/story/scene";
import { lettersIn, type StoryPage } from "@/lib/story/pages";

/**
 * low: pictures on top, words below. high: the other way up. wall: tilted rows of posters sliding past above and below the words.
 * around: pictures all round the words. side: a column of posters going up the right, words on the left.
 */
export type Layout = "low" | "high" | "wall" | "around" | "side";

/** What fills the picture part. A panel is something to read: a calendar, bars, a framed collection. */
export type PictureKind = "cards" | "bubbles" | "map" | "person" | "tickets" | "panel";

export interface Scene {
  layout: Layout;
  kind: PictureKind;
  view: SceneView;
  /** Posters for this slide, each once. */
  posters: string[];
  stills: string[];
  /** #2 and #3 are marked on the runners-up. */
  ranked: boolean;
  seed: number;
}

/** Slides whose pictures are round. */
const ROUND = new Set(["place", "person", "clock", "time", "format"]);
/** How many different posters a layout needs before it stops looking repetitive. */
const NEEDS: Record<Layout, number> = { low: 0, high: 0, wall: 4, around: 5, side: 3 };
/** The most letters that fit between the pictures. */
const ROOM: Record<Layout, number> = { low: 400, high: 150, wall: 105, around: 95, side: 85 };

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A slide's posters: those its design names, then those of the viewings it talks about. */
export function postersFor(slide: Slide, posterOf: (sessionId: string) => string | null): string[] {
  const d = slide.design;
  const named = !d || d.type === "week" || d.type === "calendar" ? [] : d.type === "podium" ? d.ranked.map((r) => r.posterPath) : d.posters;
  // "Watched the most" and the last card are about their own few titles; the others may show more of what they talk about.
  const more = d?.type === "summary" || slide.topic === "most" ? [] : (slide.sessionIds ?? []).map(posterOf);
  return [...new Set([slide.posterPath, ...named, ...more])].filter((p): p is string => !!p).slice(0, 14);
}

function kindOf(slide: Slide, hasMap: boolean): PictureKind {
  switch (slide.design?.type) {
    case "week": case "calendar": case "collection": return "panel";
    case "tickets": return "tickets";
    case "person": return "person";
    case "place": return hasMap ? "map" : "bubbles";
    default: return ROUND.has(slide.topic ?? "") ? "bubbles" : "cards";
  }
}

export function scenesFor({ pages, style, seed, posterOf, hasMap }: {
  pages: StoryPage[];
  style: StoryStyle;
  seed: number;
  posterOf: (sessionId: string) => string | null;
  hasMap: (name: string) => boolean;
}): Scene[] {
  const random = seeded(seed);
  const order = shuffled([0, 1, 2, 3, 4, 5], random);
  const used: Record<Layout, number> = { low: 0, high: 0, wall: 0, around: 0, side: 0 };
  let before: Layout | null = null;
  const count = pages.length === 0 ? 0 : pages[pages.length - 1].scene + 1;
  return Array.from({ length: count }, (_, i): Scene => {
    const mine = pages.filter((p) => p.scene === i);
    const { slide } = mine[0];
    const variant = order[i % 6];
    const posters = postersFor(slide, posterOf);
    const stills = slide.design?.type === "busy" ? slide.design.stills ?? [] : [];
    const kind = kindOf(slide, slide.design?.type === "place" && hasMap(slide.design.name));
    const letters = Math.max(...mine.map(lettersIn));
    // Maps, tickets, people and panels are one thing to look at, so their words go above or below.
    const free = kind === "cards" || kind === "bubbles";
    const can = (layout: Layout) =>
      (free || layout === "low" || layout === "high") &&
      posters.length + stills.length >= NEEDS[layout] &&
      letters <= ROOM[layout] &&
      !(layout === "high" && style.upright?.includes(variant)) &&
      !(layout === "side" && style.wide?.includes(variant)) &&
      !(layout === "side" && mine.some((p) => p.words.key.split(/\s+/).some((word) => word.length > 10)));
    const options = (["wall", "around", "side", "high", "low"] as const).filter(can);
    const fresh = options.filter((o) => o !== before);
    // The least used so far, so a story goes through all of them; the wall is always the busiest month's.
    const least = Math.min(...fresh.map((o) => used[o]));
    const layout: Layout = slide.design?.type === "busy" && slide.topic === "busy" && can("wall") ? "wall"
      : shuffled(fresh.filter((o) => used[o] === least), random)[0] ?? "low";
    used[layout]++;
    before = layout;
    const place = layout === "high" ? 1 : layout === "low" || style.framed?.includes(variant) ? 0 : 2;
    return {
      layout, kind, posters, stills,
      ranked: slide.design?.type === "podium" && slide.topic === "most",
      seed: seed + i * 7919,
      // After six slides the variants come round again, mirrored.
      view: { style, variant, place, mirror: Math.floor(i / 6) % 2 === 1, seed: (seed + i * 131) % 1_000_003 },
    };
  });
}

export interface Item {
  key: string;
  /** A picture's address, or null for the first letter of a name. */
  src: string | null;
  letter?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  z: number;
  round: boolean;
  badge?: number;
  /** The person this slide is about. */
  main?: boolean;
}

/** The height of the middle of the picture part. */
export const pictureMiddle = (layout: Layout): number => (layout === "high" ? 146 : 72);

/** The pictures of a slide that are placed one by one; the wall, the column, tickets and panels are drawn by their own parts. */
export function arrange(scene: Scene, urls: string[], person?: { photo: string | null; name: string }): Item[] {
  const { layout, kind } = scene;
  if (layout === "wall" || layout === "side" || kind === "panel") return [];
  const random = seeded(scene.seed);
  const c = pictureMiddle(layout);
  const put = (i: number, x: number, y: number, R: number, rot = 0, z = 1, round = kind !== "cards"): Item => {
    const w = round ? R * 2 : R * 1.75;
    return { key: `${i}`, src: urls[i] ?? null, x, y, w, h: round ? w : w * 1.5, rot: round ? 0 : rot, z, round };
  };
  if (kind === "map") {
    const spots = [[19, -33, 11, -8], [80, -34, 12, 7], [14, 27, 12, 6], [86, 25, 12, -7], [50, 38, 10, -3]];
    return urls.slice(0, 5).map((_, i) => put(i, spots[i][0], c + spots[i][1], spots[i][2], 0, i % 2 ? 4 : 2));
  }
  if (layout === "around") {
    const spots = [[19, 43, 12, -7], [80, 154, 13, -7], [51, 40, 10.5, 4], [47, 149, 9.5, -5], [82, 46, 12.5, 8], [17, 152, 11, 7], [34, 67.5, 9, 5], [31, 184, 12.5, -6], [66, 70, 9.5, -6], [63, 187, 11.5, 6]];
    // With fewer posters the top and the foot are still both filled, as the spots take turns.
    return urls.slice(0, 10).map((_, i) => put(i, spots[i][0] + random() * 3 - 1.5, spots[i][1] + random() * 3 - 1.5, spots[i][2], spots[i][3]));
  }
  if (kind === "bubbles" || kind === "person") {
    const sizes = [20, 14.5, 13, 11, 9.5];
    const bubble = (item: Item, i: number): Item => {
      const a = i * 2.4 + random() * 6;
      return { ...item, x: 50 + Math.cos(a) * (i ? 24 : 0), y: c + Math.sin(a) * (i ? 26 : 0) };
    };
    if (kind === "person" && person) {
      const face: Item = { ...put(0, 50, c, 23), key: "face", src: person.photo, letter: person.name.slice(0, 1), main: true };
      return [face, ...urls.slice(0, 4).map((src, i) => bubble({ ...put(i, 0, 0, sizes[i + 1]), src }, i + 1))];
    }
    if (urls.length >= 3) return urls.slice(0, 5).map((_, i) => bubble(put(i, 0, 0, sizes[i]), i));
  }
  // A hand of cards: the most important in front, the others behind it on either side.
  const cards = urls.slice(0, 3);
  const fan = cards.length === 1 ? [[50, 0, 27, -2, 3]] : cards.length === 2 ? [[37, -1, 24, -6, 3], [66, 3, 21, 7, 1]] : [[50, 0, 23.5, 0, 3], [25, 4, 19, -8, 1], [75, 4, 19, 8, 2]];
  return cards.map((_, i) => ({ ...put(i, fan[i][0], c + fan[i][1], fan[i][2], fan[i][3], fan[i][4], false), badge: scene.ranked && i > 0 ? i + 1 : undefined }));
}
