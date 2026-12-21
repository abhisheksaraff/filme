// components/PressFeedback.tsx
// Everything you can tap shows it for a moment when pressed, in a shade that fits it. One listener for the whole app:
// a filled button or row turns a shade darker (a black or dark one a shade lighter, so its text stays readable), plain text
// and icons fade, and pictures (posters, covers, map previews, a whole Watched card) dim softly instead of turning into a grey slab.
// A dropdown or a checkbox row shows it on the pill or row drawn behind it. Switched-off buttons never flash.
"use client";

import { useEffect } from "react";

const HOLD_MS = 160;
const SELECTOR = 'button, a[href], [data-press], .press, select, label:has(input[type="checkbox"]), label:has(input[type="radio"])';

type Look = { el: HTMLElement; kind: "shade"; color: string } | { el: HTMLElement; kind: "soft" | "dim" };

const transparent = (c: string) => c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);

/** One shade darker for a light colour, one lighter for a dark one, so the text on it stays as readable. */
function pressedShade(color: string): string | null {
  const m = color.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
  if (!m) return null;
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5;
  const step = (v: number) => Math.round(light ? v * 0.88 : v + (255 - v) * 0.2);
  // A see-through tint (a soft grey wash) gets a little stronger instead.
  if (alpha < 1) return `rgba(${r}, ${g}, ${b}, ${Math.min(1, alpha + 0.15)})`;
  return `rgb(${step(r)}, ${step(g)}, ${step(b)})`;
}

const filled = (el: Element | null | undefined): el is HTMLElement => !!el && el instanceof HTMLElement && !transparent(getComputedStyle(el).backgroundColor);

/** What to show the press on, and how. */
function lookOf(target: HTMLElement): Look | null {
  if (target.matches(":disabled, [aria-disabled='true'], [data-nopress]") || target.closest("[data-nopress]")) return null;
  // A dropdown is invisible over its pill; a checkbox row is a label inside its row: show it on what is drawn.
  if (target.matches("select, label")) {
    const drawn = [target.previousElementSibling, target.parentElement, target.parentElement?.parentElement].find(filled);
    return drawn ? { el: drawn, kind: "shade", color: getComputedStyle(drawn).backgroundColor } : { el: target, kind: "soft" };
  }
  if (target.querySelector("img, video, canvas")) return { el: target, kind: "dim" };
  const bg = getComputedStyle(target).backgroundColor;
  if (!transparent(bg)) return { el: target, kind: "shade", color: bg };
  // A see-through button spread over a whole card (tap the card to open it): the card itself dims a little.
  const box = target.getBoundingClientRect();
  if (box.height > 110 && target.parentElement) return { el: target.parentElement, kind: "dim" };
  return { el: target, kind: "soft" };
}

export default function PressFeedback() {
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const target = (e.target as Element | null)?.closest?.(SELECTOR) as HTMLElement | null;
      if (!target) return;
      const look = lookOf(target);
      if (!look) return;
      const { el } = look;
      const since = Date.now();
      let undo: () => void;
      if (look.kind === "shade") {
        const next = pressedShade(look.color);
        if (!next) return;
        const before = el.style.getPropertyValue("background-color");
        const priority = el.style.getPropertyPriority("background-color");
        el.style.setProperty("background-color", next, "important");
        undo = () => (before ? el.style.setProperty("background-color", before, priority) : el.style.removeProperty("background-color"));
      } else {
        const cls = look.kind === "dim" ? "is-pressed-dim" : "is-pressed-soft";
        el.classList.add(cls);
        undo = () => el.classList.remove(cls);
      }
      const release = () => {
        document.removeEventListener("pointerup", release, true);
        document.removeEventListener("pointercancel", release, true);
        setTimeout(undo, Math.max(0, HOLD_MS - (Date.now() - since)));
      };
      document.addEventListener("pointerup", release, true);
      document.addEventListener("pointercancel", release, true);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, []);
  return null;
}
