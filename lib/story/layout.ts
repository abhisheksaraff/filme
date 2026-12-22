// lib/story/layout.ts
// Decides how each slide of a story is arranged: where the words go, what its pictures do and which variant of the look is behind
// them. Every choice comes from the story's random number, so a slide keeps its arrangement while it shows and in its saved picture.
// Places and sizes are in hundredths of the phone's width, on a phone 100 wide and 216.4 tall.
import type { Slide, SlidePicture } from "@/lib/domain/stories";
import type { StoryStyle } from "@/lib/domain/storyStyles";
import { seeded } from "@/lib/story/flat";
import type { SceneView } from "@/lib/story/scene";
import { lettersIn, type StoryPage } from "@/lib/story/pages";

/**
 * low: pictures on top, words below. high: the other way up. wall: tilted rows of posters sliding past above and below the words.
 * around: pictures all round the words. side: a column of posters going up the right, words on the left.
 */
export type Layout = "low" | "high" | "wall" | "around" | "side";

/**
 * What fills the picture part. A podium is the most watched movie over the next two; named pictures are round with a name under each; a
 * panel is something to read: a calendar, bars, a framed collection.
 */
export type PictureKind = "cards" | "bubbles" | "podium" | "named" | "map" | "person" | "tickets" | "panel";

export interface Scene {
  layout: Layout;
  kind: PictureKind;
  view: SceneView;
  /** This slide's pictures: one for each thing it counts, or its posters, each once. */
  pictures: SlidePicture[];
  /** The slide names a number, so every one of its pictures has to be there. */
  counted: boolean;
  stills: string[];
  /** The pictures fill their part of the screen, so nothing may lie over them. */
  crowded: boolean;
  /** On a podium, how many times each was watched. */
  times: number[];
  seed: number;
}

/** Slides whose pictures are round. */
const ROUND = new Set(["person", "clock", "time", "format"]);
/** How many different posters a layout needs before it stops looking repetitive. */
const NEEDS: Record<Layout, number> = { low: 0, high: 0, wall: 4, around: 5, side: 3 };
/** With something counted, a wall or a column, which repeat, only when there are enough that a repeat is not read as more. */
const NEEDS_COUNTED: Record<Layout, number> = { low: 0, high: 0, wall: 7, around: 5, side: 6 };
/** The most pictures each kind can show one by one; the last then says how many more there are. */
export const MOST = { cards: 12, bubbles: 12, around: 10, podium: 3, named: 9, map: 0, person: 8, tickets: 10, wall: 40, side: 8, panel: 12 };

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

/** What a slide shows: one picture for each thing it counts, otherwise its posters and those of the viewings it talks about. */
export function picturesFor(slide: Slide, posterOf: (sessionId: string) => string | null): SlidePicture[] {
  if (slide.pictures && slide.pictures.length > 0) return slide.pictures;
  const d = slide.design;
  if (d?.type === "podium") return d.ranked;
  const named = d && "posters" in d ? d.posters : [];
  // The last card is about its own few titles; the others may show more of what they talk about.
  const more = d?.type === "summary" ? [] : (slide.sessionIds ?? []).map(posterOf);
  return [...new Set([slide.posterPath, ...named, ...more])].flatMap((posterPath) => (posterPath ? [{ title: "", posterPath }] : [])).slice(0, 14);
}

function kindOf(slide: Slide, hasMap: boolean): PictureKind {
  switch (slide.design?.type) {
    case "week": case "calendar": case "collection": return "panel";
    case "tickets": return "tickets";
    case "podium": return "podium";
    case "named": return "named";
    case "person": return "person";
    case "place": return hasMap ? "map" : "bubbles";
    default: return ROUND.has(slide.topic ?? "") ? "bubbles" : "cards";
  }
}

/** Whether so many pictures leave no room round them. */
function fills(slide: Slide, kind: PictureKind, count: number): boolean {
  if (slide.design?.type === "tickets") return slide.design.outings.reduce((sum, o) => sum + o.count, 0) > 3;
  return count > { cards: 3, bubbles: 6, podium: 1, named: 2, person: 6, map: Infinity, tickets: 3, panel: Infinity }[kind];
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
    const pictures = picturesFor(slide, posterOf);
    const counted = (slide.pictures?.length ?? 0) > 0;
    const stills = slide.design?.type === "busy" ? slide.design.stills ?? [] : [];
    const kind = kindOf(slide, slide.design?.type === "place" && hasMap(slide.design.name));
    // A fun fact counts as long as they get, so the arrangement does not depend on which one comes up this time.
    const letters = Math.max(...mine.map((p) => (p.fun ? 84 : lettersIn(p))));
    // Maps, tickets, people and panels are one thing to look at, so their words go above or below.
    const free = kind === "cards" || kind === "bubbles";
    const can = (layout: Layout) =>
      (free || layout === "low" || layout === "high") &&
      (counted ? pictures.length >= NEEDS_COUNTED[layout] && !(layout === "around" && pictures.length > MOST.around) && !(layout === "side" && pictures.length > MOST.side) : pictures.length + stills.length >= NEEDS[layout]) &&
      letters <= ROOM[layout] &&
      !(layout === "high" && style.upright?.includes(variant)) &&
      !(layout === "side" && style.wide?.includes(variant)) &&
      !(layout === "side" && mine.some((p) => p.fun || (p.lines || p.words.key.split(/\s+/).some((word) => word.length > 10))));
    const options = (["wall", "around", "side", "high", "low"] as const).filter(can);
    const fresh = options.filter((o) => o !== before);
    // Too many to show one by one: the wall has them all sliding past.
    const crowd = counted && pictures.length > MOST.cards && can("wall") && before !== "wall";
    // The least used so far, so a story goes through all of them; the wall is always the busiest month's.
    const least = Math.min(...fresh.map((o) => used[o]));
    const layout: Layout = (crowd || (slide.design?.type === "busy" && slide.topic === "busy")) && can("wall") ? "wall"
      : shuffled(fresh.filter((o) => used[o] === least), random)[0] ?? "low";
    used[layout]++;
    before = layout;
    const place = layout === "high" ? 1 : layout === "low" || style.framed?.includes(variant) ? 0 : 2;
    return {
      layout, kind, pictures, counted, stills,
      crowded: (layout === "low" || layout === "high") && fills(slide, kind, pictures.length),
      times: slide.design?.type === "podium" ? slide.design.ranked.map((p) => p.times) : [],
      seed: seed + i * 7919,
      // After six slides the variants come round again, mirrored.
      view: { style, variant, place, mirror: Math.floor(i / 6) % 2 === 1, seed: (seed + i * 131) % 1_000_003 },
    };
  });
}

export interface Item {
  key: string;
  /** A picture's address; without one the text is shown instead. */
  src: string | null;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  z: number;
  round: boolean;
  /** Round white marks on it: its place, or how many times it was watched. */
  marks?: { text: string; at: "left" | "right"; big?: boolean }[];
  /** A name under it. */
  name?: string;
  /** Stands for this many more that did not fit. */
  more?: number;
  /** The person this slide is about. */
  main?: boolean;
}

/** The height of the middle of the picture part. */
export const pictureMiddle = (layout: Layout): number => (layout === "high" ? 146 : 72);

/** A picture ready to show: its address, or its title when it has none. */
export interface Shown {
  url: string | null;
  title: string;
}

/** Cards in tidy rows, as big as fits, each tilted a little: the way to show four or more at once. */
function rowsOf(n: number): { cols: number; w: number } {
  let best = { cols: n, w: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min(30, 90 / cols - 1.5, (82 / rows - 1.5) / 1.5);
    if (w > best.w) best = { cols, w };
  }
  return best;
}

/** The pictures of a slide that are placed one by one; the wall, the column, tickets and panels are drawn by their own parts. */
export function arrange(scene: Scene, all: Shown[], person?: { photo: string | null; name: string }): Item[] {
  const { layout, kind } = scene;
  if (layout === "wall" || layout === "side" || kind === "panel" || kind === "tickets" || kind === "map") return [];
  const random = seeded(scene.seed);
  const c = pictureMiddle(layout);
  // Everything counted is shown up to a limit; past it the last one says how many more there are.
  const most = layout === "around" ? MOST.around : MOST[kind];
  const shown = all.slice(0, all.length > most ? most - 1 : most);
  const more = scene.counted ? all.length - shown.length : 0;
  const n = shown.length + (more > 0 ? 1 : 0);
  const put = (i: number, x: number, y: number, R: number, rot = 0, z = 1, round = kind !== "cards"): Item => {
    const w = round ? R * 2 : R * 1.75;
    const one = shown[i];
    return { key: `${i}`, src: one?.url ?? null, text: one?.title ?? "", more: one ? undefined : more, x, y, w, h: round ? w : w * 1.5, rot: round ? 0 : rot, z, round };
  };
  const list = Array.from({ length: n }, (_, i) => i);
  if (kind === "podium") {
    const times = (i: number) => `×${(scene.times[i] ?? 0).toLocaleString("en")}`;
    // Alone it has the whole part; otherwise it leaves the foot of it to the other two.
    const first = n === 1 ? put(0, 46, c, 28, -2, 3, false) : put(0, 46, c - 14, 23, -2, 3, false);
    const spots = n === 2 ? [50] : [34, 66];
    return [
      { ...first, marks: [{ text: times(0), at: "right", big: true }] },
      ...list.slice(1).map((i): Item => ({ ...put(i, spots[i - 1], c + 33, 10.5, i === 1 ? -4 : 4, 1, false), marks: [{ text: `#${i + 1}`, at: "left" }, { text: times(i), at: "right" }] })),
    ];
  }
  if (kind === "named") {
    // Rows of circles with room for a name under each, as big as fits.
    let best = { cols: 1, R: 0 };
    for (let cols = 1; cols <= n; cols++) {
      const R = Math.min(27, (92 / cols) * 0.43, (84 / Math.ceil(n / cols) - 8) / 2);
      if (R > best.R) best = { cols, R };
    }
    const { cols, R } = best, rows = Math.ceil(n / cols), across = Math.min(92 / cols, R * 2 + 10), down = Math.min(84 / rows, R * 2 + 11);
    return list.map((i) => {
      const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols;
      return { ...put(i, 50 + ((i % cols) - (inRow - 1) / 2) * across, c - 3 + (row - (rows - 1) / 2) * down, R, 0, 1, true), name: shown[i]?.url ? shown[i].title : undefined };
    });
  }
  if (layout === "around") {
    const spots = [[19, 43, 12, -7], [80, 154, 13, -7], [51, 40, 10.5, 4], [47, 149, 9.5, -5], [82, 46, 12.5, 8], [17, 152, 11, 7], [34, 67.5, 9, 5], [31, 184, 12.5, -6], [66, 70, 9.5, -6], [63, 187, 11.5, 6]];
    // With fewer posters the top and the foot are still both filled, as the spots take turns.
    return list.map((i) => put(i, spots[i][0] + random() * 3 - 1.5, spots[i][1] + random() * 3 - 1.5, spots[i][2], spots[i][3]));
  }
  if (kind === "bubbles" || kind === "person") {
    const few = [20, 14.5, 13, 11, 9.5];
    const beside = kind === "person" ? 1 : 0;
    // The more there are the smaller they get, some a little bigger than others.
    const sizeAt = (i: number) => (n + beside <= 5 ? few[i + beside] : Math.sqrt((beside ? 2300 : 4000) / (n * Math.PI)) * (1.16 - ((i * 7) % 5) * 0.08));
    const bubble = (item: Item, i: number): Item => {
      const a = i * 2.4 + random() * 6;
      return { ...item, x: 50 + Math.cos(a) * (i ? 26 : 0), y: c + Math.sin(a) * (i ? 28 : 0) };
    };
    if (kind === "person" && person) {
      const face: Item = { ...put(0, 50, c, n > 4 ? 20 : 23), key: "face", src: person.photo, text: person.name.slice(0, 1), more: undefined, main: true };
      return [face, ...list.map((i) => bubble(put(i, 0, 0, sizeAt(i)), i + 1))];
    }
    if (n >= 3 || scene.counted) return n === 1 ? [put(0, 50, c, 30)] : list.map((i) => bubble(put(i, 0, 0, sizeAt(i)), i));
  }
  if (n > 3) {
    const { cols, w } = rowsOf(n);
    const rows = Math.ceil(n / cols);
    return list.map((i) => {
      const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols;
      const x = 50 + ((i % cols) - (inRow - 1) / 2) * (w + 2), y = c + (row - (rows - 1) / 2) * (w * 1.5 + 2);
      return put(i, x, y, w / 1.75, (random() - 0.5) * 8, 1, false);
    });
  }
  // A hand of cards: the most important in front, the others behind it on either side.
  const fan = n === 1 ? [[50, 0, 27, -2, 3]] : n === 2 ? [[34, -1, 22, -5, 3], [68, 2, 20, 6, 1]] : [[50, 0, 23.5, 0, 3], [25, 4, 19, -8, 1], [75, 4, 19, 8, 2]];
  return list.map((i) => put(i, fan[i][0], c + fan[i][1], fan[i][2], fan[i][3], fan[i][4], false));
}
