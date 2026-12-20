// components/decor/BirthdayScene.tsx
// On a "born today" day, a few small drawings sit along the edges of Home and take turns to move: one at a time, slowly,
// then it rests and the next has its turn. Some wander the whole screen on a new random path each turn. They cannot be
// tapped, sit behind the page, and stay away when the phone asks for less motion.
"use client";

import { useEffect, useRef, useState } from "react";
import { LOOKS, SceneArt, type Motion, type SceneItem } from "./birthdays";
import { useDecor } from "./useDecor";

/** Pieces that cross, wander or fall are not there between their turns. */
const GONE_WHEN_RESTING: ReadonlySet<Motion> = new Set(["cross", "drift", "fall", "wander"]);
/** How long each piece has before the next one starts, in seconds. */
const TURN = 12;

type Point = { x: number; y: number };
const between = (min: number, max: number) => min + Math.random() * (max - min);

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
      let t = (Math.min(1, (now - started) / ms)) * total;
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

export default function BirthdayScene() {
  const { theme, animations } = useDecor();
  const look = theme?.person ? LOOKS[theme.slug] : undefined;
  // Counts every turn; a wandering piece starts a fresh path each time its turn comes round.
  const [round, setRound] = useState(0);
  const count = look?.scene.length ?? 0;

  useEffect(() => {
    if (!count || !animations) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setRound((now) => now + 1);
    }, TURN * 1000);
    return () => clearInterval(timer);
  }, [count, animations]);

  if (!look || !animations) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden motion-reduce:hidden">
      {look.scene.map((item, i) => {
        const active = round % count === i;
        if (item.motion === "wander") return active ? <Wander key={`${theme?.slug}-${i}-${round}`} item={item} /> : null;
        const crossing = item.motion === "cross" || item.motion === "drift";
        return (
          <div
            key={`${theme?.slug}-${i}`}
            className={`absolute will-change-transform ${active ? `bd-on bd-${item.motion}` : ""}`}
            style={{
              [crossing ? "left" : item.side]: crossing ? 0 : "1.5%",
              [item.edge]: item.offset,
              width: item.size,
              height: item.size,
              animationDuration: `${item.secs}s`,
              opacity: active ? 1 : GONE_WHEN_RESTING.has(item.motion) ? 0 : 0.5,
              transition: "opacity 1s",
            }}
          >
            <span className="block" style={item.mirror ? { transform: "scaleX(-1)" } : undefined}>
              <SceneArt name={item.art} size={item.size} className={item.inner ? `bd-${item.inner}` : ""} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
