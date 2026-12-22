// components/StoryPictures.tsx
// The pictures of one story slide, arranged the way its layout says: a hand of posters, bubbles that drift and gently push each other
// apart, pictures all round the words, a tilted wall sliding past, a column going up the side, a map, or a panel to read. The next
// slide's pictures are already here, unseen, so nothing loads after a tap.
"use client";

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import FlatMap from "@/components/FlatMap";
import StoryDesign, { hideBroken, Stubs, type Ticket } from "@/components/StoryDesign";
import { Accent } from "@/components/decor/art";
import { useStoryMemories } from "@/hooks/useStoryMemories";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { spokenDay } from "@/lib/domain/dates";
import type { Slide } from "@/lib/domain/stories";
import type { MediaPicture } from "@/lib/ports/media";
import type { StoryClock } from "@/lib/story/clock";
import { extrasFor, type Extra } from "@/lib/story/extras";
import { arrange, MOST, pictureMiddle, type Item, type Scene, type Shown } from "@/lib/story/layout";
import type { StoryPictures as Ready } from "@/lib/story/ready";
import { cornerSize, WIDE_STUB } from "@/lib/story/tickets";

/** Where a picture is, in hundredths of the phone's width from the top left. */
const placed = (x: number, y: number, w: number, h: number, rot: number) => `translate(${x - w / 2}cqw, ${y - h / 2}cqw) rotate(${rot}deg)`;

/** Bubbles drift towards the middle, push each other apart and keep clear of the stickers. */
function drift(items: Item[], stops: { x: number; y: number; r: number }[], middle: number, now: number, k: number): void {
  for (const [i, b] of items.entries()) {
    b.x += ((50 - b.x) * 0.012 + 0.05 * Math.sin(now * 0.6 + i * 2.4)) * k;
    b.y += ((middle - b.y) * 0.009 + 0.06 * Math.cos(now * 0.5 + i * 4.1)) * k;
  }
  const push = Math.min(1, 0.5 * k);
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const over = (a.w + b.w) / 2 + 2 - d;
      if (over <= 0) continue;
      // The bigger one moves less.
      const share = a.w / (a.w + b.w);
      a.x -= (dx / d) * over * (1 - share) * push;
      a.y -= (dy / d) * over * (1 - share) * push;
      b.x += (dx / d) * over * share * push;
      b.y += (dy / d) * over * share * push;
    }
    for (const s of stops) {
      const b = items[i];
      const dx = b.x - s.x, dy = b.y - s.y, d = Math.hypot(dx, dy) || 1;
      const over = b.w / 2 + s.r - d;
      if (over > 0) {
        b.x += (dx / d) * over * push;
        b.y += (dy / d) * over * push;
      }
    }
  }
  for (const b of items) {
    const r = b.w / 2;
    b.x = Math.min(97 - r, Math.max(3 + r, b.x));
    b.y = Math.min(middle + 50 - r, Math.max(middle - 44 + r, b.y));
  }
}

const stopsOf = (extras: Extra[]) => extras.map((e) => ({ x: e.slot.x, y: e.slot.y, r: e.kind !== "memory" ? 8.5 : e.memory.kind === "photo" ? 14 : Math.max(...Object.values(cornerSize(e.memory.ratio))) * 0.42 }));

/** The items where they come to rest, for the first picture and for a saved one. */
export function settled(items: Item[], extras: Extra[], scene: Scene): Item[] {
  const out = items.map((i) => ({ ...i }));
  if (!drifts(scene, items)) return out;
  for (let n = 0; n < 260; n++) drift(out, stopsOf(extras), pictureMiddle(scene.layout), n * 0.03, 1);
  return out;
}

const drifts = (scene: Scene, items: Item[]) =>
  (scene.kind === "bubbles" || scene.kind === "person") && (scene.layout === "low" || scene.layout === "high") && items.length > 0 && items.every((i) => i.round);

function Extras({ extras }: { extras: Extra[] }) {
  /** Pictures that would not load, left out so no broken-picture box shows. */
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const drop = (url: string) => setBroken((all) => new Set([...all, url]));
  return extras.map((extra, k) => {
    const url = extra.kind === "memory" ? extra.memory.url : extra.kind === "picture" ? extra.url : null;
    if (url && broken.has(url)) return null;
    const { x, y, size, rot } = extra.slot;
    return (
      <div key={k} className="absolute z-[5]" style={{ left: `${x}cqw`, top: `${y}cqw`, width: `${size}cqw`, transform: `translate(-50%, -50%) rotate(${rot}deg)`, "--k": k + 4 } as CSSProperties}>
        <div className="pic-pop drop-shadow-[0_2cqw_3cqw_rgba(0,0,0,0.38)]">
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
      </div>
    );
  });
}

/** Two rows of posters above the words and two below, tilted and sliding opposite ways; or one column going up the right side. */
function Run({ scene, shown, stills }: { scene: Scene; shown: Shown[]; stills: string[] }) {
  const wall = scene.layout === "wall";
  const tiles = [...shown.slice(0, wall ? MOST.wall : MOST.side).map((s) => ({ ...s, wide: false })), ...stills.map((url) => ({ url, title: "", wide: true }))];
  const rows = wall ? [0, 1, 2, 3] : [0];
  const round = scene.kind === "bubbles" && !wall;
  return (
    <div className={`pic-fade absolute ${wall ? "story-wall" : "story-side"}`}>
      {rows.map((r) => {
        // The pictures are dealt out over the rows so every one of them is there, at least seven in each, and each row is shown
        // twice so it can loop without a jump.
        const start = Math.floor((tiles.length * r) / rows.length);
        const row = Array.from({ length: Math.max(7, Math.ceil(tiles.length / rows.length)) }, (_, k) => tiles[(start + k) % tiles.length]);
        return (
          <div key={r} className="story-run" style={{ "--seconds": `${Math.round((34 + r * 5) * (row.length / 7))}s`, "--way": r % 2 ? "reverse" : "normal" } as CSSProperties}>
            {[...row, ...row].map((t, i) => t.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={t.url} alt="" onError={hideBroken} className={`tile ${t.wide ? "wide" : round ? "round" : ""}`} />
            ) : <span key={i} className={`tile flex items-center justify-center bg-neutral-800 p-[2cqw] text-center font-serif text-[4cqw] leading-tight text-white ${round ? "round" : ""}`}>{t.title}</span>)}
          </div>
        );
      })}
    </div>
  );
}

export interface StoryPicturesProps {
  slide: Slide;
  scene: Scene;
  /** On screen, rather than waiting its turn. */
  active: boolean;
  clock: StoryClock;
  animate: boolean;
  ready: Ready;
  picks: string[] | undefined;
  found: MediaPicture[];
  charms: string[];
  fallbackSessions: string[] | undefined;
}

function StoryPictures({ slide, scene, active, clock, animate, ready, picks, found, charms, fallbackSessions }: StoryPicturesProps) {
  const memories = useStoryMemories(slide.sessionIds?.length ? slide.sessionIds : fallbackSessions);
  // One for every ticket: the stubs you kept first, then a drawn one for each of the others.
  const tickets = useMemo((): Ticket[] | null => {
    if (slide.design?.type !== "tickets") return null;
    if (memories === null) return [];
    // The drawn ones take the usual shape of your own.
    const shapes = memories.filter((m) => m.kind === "stub").map((m) => m.ratio).sort((a, b) => a - b);
    const usual = shapes[Math.floor(shapes.length / 2)] ?? WIDE_STUB;
    const mine: Ticket[] = [], drawn: Ticket[] = [];
    for (const { id, title, venue, date, count, ratio } of slide.design.outings) {
      const kept = memories.filter((m) => m.kind === "stub" && m.sessionId === id).slice(0, count);
      mine.push(...kept.map((m) => ({ url: m.url, ratio: m.ratio })));
      for (let k = kept.length; k < count; k++) drawn.push({ title, venue, date: date?.length === 10 ? spokenDay(date, false) : null, ratio: ratio ?? usual });
    }
    return [...mine, ...drawn];
  }, [memories, slide.design]);
  const shown = useMemo(() => scene.pictures.map((p): Shown => ({ url: (p.person ? ready.faces[p.title] : null) ?? tmdbImageUrl(p.posterPath, scene.pictures.length > MOST.cards ? "w185" : "w342"), title: p.title })), [scene.pictures, ready.faces]);
  const stills = useMemo(() => scene.stills.flatMap((path) => tmdbImageUrl(path, "w342") ?? []), [scene.stills]);
  // Nothing lies round the pictures until it is known what you have, so nothing changes places later.
  const extras = useMemo(
    () => memories === null ? [] : extrasFor({
      picks, found, charms, seed: scene.seed, layout: scene.layout, panel: scene.kind === "panel", crowded: scene.crowded,
      // The tickets slide already shows its stubs big.
      memories: scene.kind === "tickets" ? memories.filter((m) => m.kind === "photo") : memories,
    }),
    [memories, picks, found, charms, scene],
  );
  const person = slide.design?.type === "person" ? { name: slide.design.name, photo: ready.faces[slide.design.name] ?? null } : undefined;
  const face = person?.photo, name = person?.name;
  const items = useMemo(
    () => settled(arrange(scene, shown, name ? { name, photo: face ?? null } : undefined), extras, scene),
    [scene, shown, extras, name, face],
  );

  const nodes = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (!active || !animate || items.length === 0) return;
    const live = items.map((i) => ({ ...i }));
    const loose = drifts(scene, live);
    const stops = stopsOf(extras), middle = pictureMiddle(scene.layout);
    return clock.add((now, passed) => {
      if (loose) drift(live, stops, middle, now, passed * 30);
      for (const [i, item] of live.entries()) {
        const node = nodes.current[i];
        if (!node) continue;
        const sway = loose ? 0 : 1;
        node.style.transform = placed(item.x + sway * 0.5 * Math.sin(now * 0.6 + i * 2), item.y + sway * 0.8 * Math.cos(now * 0.7 + i * 2), item.w, item.h, item.rot && item.rot + 0.8 * Math.sin(now * 0.5 + i * 2));
      }
    });
  }, [active, animate, items, extras, scene, clock]);

  const middle = pictureMiddle(scene.layout);
  const point = slide.design?.type === "place" ? ready.points[slide.design.name] : undefined;
  return (
    <div aria-hidden className={`absolute inset-0 ${active ? (animate ? "story-arrive" : "") : "invisible"}`}>
      {(scene.layout === "wall" || scene.layout === "side") && <Run scene={scene} shown={shown} stills={stills} />}
      {scene.kind === "map" && point && (
        <div className="absolute left-1/2 z-[3] h-[62cqw] w-[72cqw] -translate-x-1/2 -translate-y-1/2 -rotate-2" style={{ top: `${middle}cqw` }}>
          {/* The map's own corners are the frame's less its width, so the white edge is even all the way round. */}
          <div className="pic-pop isolate h-full w-full rounded-[5cqw] bg-white p-[1.3cqw] shadow-2xl" style={{ "--k": 0 } as CSSProperties}>
            <FlatMap points={[point]} focus={{ lon: point.longitude, lat: point.latitude, zoom: 14 }} still pinIcon="film" className="h-full !rounded-[3.7cqw]" />
          </div>
        </div>
      )}
      {(scene.kind === "panel" || tickets) && (
        <div className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 ${tickets ? "" : "[@media(max-height:740px)]:scale-[0.82]"}`} style={{ top: `${middle}cqw` }}>
          <div className="pic-pop" style={{ "--k": 0 } as CSSProperties}>{tickets ? <Stubs tickets={tickets} /> : <StoryDesign design={slide.design} />}</div>
        </div>
      )}
      {items.map((item, i) => (
        <div key={item.key} ref={(el) => { nodes.current[i] = el; }} className="absolute left-0 top-0 will-change-transform"
          style={{ width: `${item.w}cqw`, height: `${item.h}cqw`, zIndex: item.z, transform: placed(item.x, item.y, item.w, item.h, item.rot), "--k": i } as CSSProperties}>
          <div className={`pic-pop h-full w-full overflow-hidden shadow-[0_2cqw_6cqw_rgba(0,0,0,0.4)] ${item.round ? "rounded-full" : "rounded-[2.6cqw]"} ${item.main ? "border-[1.1cqw] border-white" : ""}`}>
            {item.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.src} alt="" onError={hideBroken} className="h-full w-full object-cover object-[50%_25%]" />
            ) : (
              <span className={`flex h-full w-full items-center justify-center p-[6%] text-center font-serif leading-tight text-white ${item.more ? "bg-neutral-950" : "bg-neutral-800"}`} style={{ fontSize: `${item.main ? 16 : item.more ? item.w * 0.32 : Math.max(2.4, item.w * 0.15)}cqw` }}>
                {item.more ? `+${item.more}` : item.text}
              </span>
            )}
          </div>
          {item.marks?.map((m) => (
            <span key={m.text} className={`pic-pop absolute flex items-center justify-center rounded-full bg-white font-bold text-neutral-950 shadow-lg ${m.big ? "-right-[10cqw] top-[9cqw] h-[17cqw] min-w-[17cqw] px-[3cqw] text-[7.6cqw]" : `h-[6.4cqw] min-w-[6.4cqw] px-[1.4cqw] text-[3cqw] ${m.at === "left" ? "-left-[2.4cqw] -top-[2.4cqw]" : "-bottom-[2cqw] -right-[3cqw]"}`}`}>{m.text}</span>
          ))}
          {item.name && <span className="pic-pop absolute left-1/2 top-full mt-[1.2cqw] w-max max-w-[28cqw] -translate-x-1/2 truncate rounded-full bg-[var(--panel)] px-[2.2cqw] py-[0.6cqw] text-[3.1cqw] leading-tight">{item.name}</span>}
        </div>
      ))}
      <Extras extras={extras} />
    </div>
  );
}

export default memo(StoryPictures);
