// components/StoryBackground.tsx
// The moving background of a story, filling its frame. It moves with the story's clock, fades from one slide's variant to the next,
// and draws a little less sharply on a phone that cannot keep up, so it never stutters.
"use client";

import { useLayoutEffect, useRef } from "react";
import type { StoryClock } from "@/lib/story/clock";
import { StoryRenderer, type SceneView } from "@/lib/story/scene";

const FADE_MS = 550;
/** Pictures timed together before deciding whether the phone keeps up. */
const SAMPLE = 45;
/** Slower than this on average, in seconds a picture, is too slow. */
const TOO_SLOW = 1 / 45;

export default function StoryBackground({ view, clock, animate }: { view: SceneView; clock: StoryClock; animate: boolean }) {
  const chip = useRef<HTMLCanvasElement>(null);
  const flat = useRef<HTMLCanvasElement>(null);
  const old = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<StoryRenderer | null>(null);
  const shown = useRef<SceneView | null>(null);

  useLayoutEffect(() => {
    const a = chip.current, b = flat.current;
    if (!a || !b) return;
    const made = new StoryRenderer(a, b);
    renderer.current = made;
    return () => {
      renderer.current = null;
      shown.current = null;
      // Only when the story really closed; React may set the same canvas up twice while developing.
      setTimeout(() => {
        if (!a.isConnected) made.close();
      }, 0);
    };
  }, []);

  useLayoutEffect(() => {
    const draw = renderer.current, box = chip.current?.parentElement;
    if (!draw || !box) return;
    const paint = (v: SceneView) => draw.draw(v, clock.now, box.clientWidth, box.clientHeight, window.devicePixelRatio || 1);
    // The last picture of the slide before lies on top and fades away.
    const before = shown.current, cover = old.current;
    if (before && cover && animate && before !== view) {
      cover.width = Math.round(box.clientWidth);
      cover.height = Math.round(box.clientHeight);
      const ctx = cover.getContext("2d");
      paint(before);
      if (ctx) draw.copyTo(ctx, cover.width, cover.height);
      cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: "ease-out", fill: "both" });
    }
    shown.current = view;
    draw.prepare(view.style);
    paint(view);

    const watch = new ResizeObserver(() => paint(view));
    watch.observe(box);
    if (!animate) return () => watch.disconnect();

    let taken = 0, total = 0, last = 0, settled = false;
    const remove = clock.add((_, passed) => {
      paint(view);
      if (settled || passed <= 0) return;
      total += passed;
      if (++taken < SAMPLE) return;
      const each = total / taken;
      taken = total = 0;
      if (each <= TOO_SLOW) return;
      // Less sharp did not help, so it is the phone's own limit (Low Power Mode); the sharpness is put back.
      if (last > 0 && each > last * 0.88) {
        draw.quality = 1;
        settled = true;
      } else if (!draw.ease()) settled = true;
      last = each;
    });
    return () => {
      remove();
      watch.disconnect();
    };
  }, [view, clock, animate]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: view.style.colours[view.variant][0] }}>
      <canvas ref={chip} className="absolute inset-0 h-full w-full" />
      <canvas ref={flat} className="absolute inset-0 h-full w-full" />
      <canvas ref={old} className="absolute inset-0 h-full w-full opacity-0" />
    </div>
  );
}
