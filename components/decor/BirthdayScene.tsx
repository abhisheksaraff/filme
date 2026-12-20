// components/decor/BirthdayScene.tsx
// On a "born today" day, that person's drawings take turns on Home: two at a time, each at a new random place, moving
// slowly before fading out for the next pair. Some wander the whole screen on a fresh random path. Nothing shows between
// turns. They cannot be tapped, sit behind the page, and stay away when the phone asks for less motion.
"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LOOKS, SceneArt, type SceneItem } from "./birthdays";
import { useDecor } from "./useDecor";

/** How long each pair has before the next pair starts, in seconds. */
const TURN = 12;
/** How many drawings move at once. */
const AT_ONCE = 2;

type Point = { x: number; y: number };
const between = (min: number, max: number) => min + Math.random() * (max - min);

/** Where one drawing shows on this turn, as a fraction of the screen. */
interface Spot {
  index: number;
  x: number;
  y: number;
}

/** Picks drawings for the next turn: different ones from last time, never the same drawing twice at once. */
function nextSpots(scene: readonly SceneItem[], previous: readonly Spot[]): Spot[] {
  const before = new Set(previous.map((s) => s.index));
  const order = scene.map((_, i) => i).sort(() => Math.random() - 0.5);
  const fresh = [...order.filter((i) => !before.has(i)), ...order.filter((i) => before.has(i))];
  const picked: number[] = [];
  for (const i of fresh) {
    if (picked.length === AT_ONCE) break;
    if (!picked.some((j) => scene[j].art === scene[i].art)) picked.push(i);
  }
  // Two at once are kept apart: one in the left half of the screen, one in the right, at different heights.
  const left = Math.random() < 0.5;
  return picked.map((index, n) => ({
    index,
    x: (n === 0) === left ? between(0.02, 0.4) : between(0.5, 0.88),
    y: n === 0 ? between(0.04, 0.45) : between(0.5, 0.88),
  }));
}

/** A smooth curve through the points, so the path bends instead of zig-zagging. */
function through(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}

/** Runs about the screen on a random path: in from one side, a few sharp turns at uneven speeds, then out at a side. */
function Wander({ item }: { item: SceneItem }) {
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const s = item.size;
    const off = (left: boolean) => (left ? -s * 1.5 : W + s * 0.5);
    const fromLeft = Math.random() < 0.5;
    const points: Point[] = [{ x: off(fromLeft), y: between(0.2, 0.85) * H }];
    for (let i = 0; i < 5; i++) points.push({ x: between(0.05, 0.95) * W - s / 2, y: between(0.12, 0.88) * H - s / 2 });
    points.push({ x: off(Math.random() < 0.5), y: between(0.2, 0.85) * H });
    // Each stretch gets its own share of the time, so it speeds up and slows down as it goes.
    const shares = points.slice(1).map(() => between(0.6, 1.6));
    const total = shares.reduce((a, b) => a + b, 0);
    const ms = item.secs * 1000;
    const started = performance.now();
    let face = fromLeft ? 1 : -1;
    let last = points[0];
    let frame = 0;

    const step = (now: number) => {
      let t = Math.min(1, (now - started) / ms) * total;
      let i = 0;
      while (i < shares.length - 1 && t > shares[i]) {
        t -= shares[i];
        i++;
      }
      const p = through(points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)], Math.min(1, t / shares[i]));
      if (Math.abs(p.x - last.x) > 0.5) face = p.x >= last.x ? 1 : -1;
      last = p;
      el.style.transform = `translate(${p.x}px, ${p.y}px) scaleX(${face})`;
      if (now - started < ms) frame = requestAnimationFrame(step);
      else el.style.opacity = "0";
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [item]);

  return (
    <div ref={holder} className="bd-on absolute left-0 top-0 will-change-transform" style={{ transform: "translate(-400px, -400px)" }}>
      <SceneArt name={item.art} size={item.size} className={item.inner ? `bd-${item.inner}` : ""} />
    </div>
  );
}

/** One drawing in place for its turn: it fades in at its spot, moves, then fades out. */
function Placed({ item, spot }: { item: SceneItem; spot: Spot }) {
  const crossing = item.motion === "cross" || item.motion === "drift";
  // A crossing piece only takes a height and travels the width; a falling one starts high and drops; the rest stay at their spot.
  const place: CSSProperties = {
    left: crossing ? 0 : `${spot.x * 100}%`,
    top: item.motion === "fall" ? `${spot.y * 30}%` : `${spot.y * 100}%`,
    animationDuration: `${Math.min(item.secs + 0.6, TURN)}s`,
  };
  return (
    <div className="bd-life absolute" style={place}>
      <div className={`bd-on bd-${item.motion} will-change-transform`} style={{ width: item.size, height: item.size, animationDuration: `${item.secs}s` }}>
        <span className="block" style={item.mirror ? { transform: "scaleX(-1)" } : undefined}>
          <SceneArt name={item.art} size={item.size} className={item.inner ? `bd-${item.inner}` : ""} />
        </span>
      </div>
    </div>
  );
}

export default function BirthdayScene() {
  const { theme, animations } = useDecor();
  const look = theme?.person ? LOOKS[theme.slug] : undefined;
  const [turn, setTurn] = useState<{ round: number; spots: Spot[] }>({ round: 0, spots: [] });

  useEffect(() => {
    if (!look || !animations) return;
    const advance = () => setTurn((now) => ({ round: now.round + 1, spots: nextSpots(look.scene, now.spots) }));
    const first = setTimeout(advance, 1500);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") advance();
    }, TURN * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [look, animations]);

  if (!look || !animations) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden motion-reduce:hidden">
      {turn.spots.map((spot) => {
        const item = look.scene[spot.index];
        if (!item) return null;
        const key = `${theme?.slug}-${turn.round}-${spot.index}`;
        return item.motion === "wander" ? <Wander key={key} item={item} /> : <Placed key={key} item={item} spot={spot} />;
      })}
    </div>
  );
}
