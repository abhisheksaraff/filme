// components/decor/PageAccents.tsx
// Now and then, a small festival charm perches on something already on the page: the end of a heading, the corner of
// a text field, or the corner of a card. They are picked fresh on each visit, so it feels found, never fixed; some
// visits have nothing at all. Charms are drawn in a layer of their own above the page (below popups and the bottom bar), so
// nothing on the page can cover them; each one follows the thing it sits on as the page scrolls.
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ThemeIcon from "@/components/ThemeIcon";
import { Accent } from "./art";
import { CHARMS } from "./charms";
import { Falls, Piece } from "./Touchy";
import { useDecor } from "./useDecor";

/** Pages that carry their own picture or have nothing to perch on. */
const HIDE = ["/", "/login/", "/story/", "/map/"];
/** Pages that open on a cover photo: their big title sits over it, so only the smaller headings are used. */
const OVER_COVER = ["/title/", "/preview/", "/season/", "/episode/"];

type Kind = "heading" | "field" | "card";
interface Spot {
  id: number;
  kind: Kind;
  host: HTMLElement;
  name: string;
  size: number;
}

const FIELD_SELECTOR = 'main input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="hidden"]), main textarea, main select';
const CARD_SELECTOR = 'main ul > li[class*="rounded"], main section[class*="rounded"]';

const shuffle = <T,>(list: T[]): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
const visible = (el: HTMLElement) => {
  const box = el.getBoundingClientRect();
  return box.width > 24 && box.height > 8 && !el.closest('nav, [role="dialog"], [aria-hidden="true"]');
};

/** Chooses up to three things on the page to hang charms on. */
function chooseSpots(slug: string, path: string): Spot[] {
  const names = CHARMS[slug];
  if (!names) return [];
  const pickName = () => names[Math.floor(Math.random() * names.length)];
  const headings = [...document.querySelectorAll<HTMLElement>(OVER_COVER.includes(path) ? "main h2" : "main h1, main h2")].filter(visible);
  const fields = [...document.querySelectorAll<HTMLElement>(FIELD_SELECTOR)].filter(visible);
  const cards = [...document.querySelectorAll<HTMLElement>(CARD_SELECTOR)].filter(visible);
  let id = 0;

  const spots: Spot[] = [
    ...shuffle(headings).slice(0, 2).map((el): Spot => ({ id: id++, kind: "heading", host: el, name: pickName(), size: el.tagName === "H1" ? 34 : 26 })),
    ...shuffle(fields).slice(0, 1).map((el): Spot => ({ id: id++, kind: "field", host: el, name: pickName(), size: 30 })),
    ...shuffle(cards).slice(0, 1).map((el): Spot => ({ id: id++, kind: "card", host: el, name: pickName(), size: 34 })),
  ];
  return shuffle(spots).slice(0, 1 + Math.floor(Math.random() * 3));
}

/** Where a charm sits on screen right now: after the last line of a heading, or over the top-right corner of a field or card. */
function placeOf(spot: Spot): { x: number; y: number } | null {
  if (!spot.host.isConnected) return null;
  const box = spot.host.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return null;
  if (spot.kind === "heading") {
    const range = document.createRange();
    range.selectNodeContents(spot.host);
    const lines = range.getClientRects();
    const last = lines[lines.length - 1] ?? box;
    return { x: last.right + 8, y: last.top + (last.height - spot.size) / 2 };
  }
  if (spot.kind === "field") return { x: box.right - 34, y: box.top - 20 };
  return { x: box.right - 52, y: box.top - 16 };
}

function Charm({ spot, slug }: { spot: Spot; slug: string }) {
  const body = spot.name === "icon" ? <ThemeIcon slug={slug} size={spot.size} /> : <Accent name={spot.name} size={spot.size} />;
  // A string of firecrackers pops instead of falling.
  return spot.name === "firecrackers"
    ? <Piece colors={["#ffd54a", "#e5322d", "#ff8a2a", "#fff3b0"]} back={600000} slop={14} className="relative inline-block">{body}</Piece>
    : <Falls slop={14}>{body}</Falls>;
}

/** The layer the charms are drawn in, kept in line with the things they sit on as the page scrolls and changes. */
function CharmLayer({ spots, slug }: { spots: Spot[]; slug: string }) {
  const holders = useRef(new Map<number, HTMLSpanElement>());

  useEffect(() => {
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const spot of spots) {
          const el = holders.current.get(spot.id);
          if (!el) continue;
          const at = placeOf(spot);
          el.style.opacity = at ? "1" : "0";
          if (at) el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
        }
      });
    };
    place();
    // Scrolling anywhere (the page or a row inside it), resizing, and content arriving can all move what a charm sits on.
    window.addEventListener("scroll", place, { passive: true, capture: true });
    window.addEventListener("resize", place);
    const watcher = new ResizeObserver(place);
    watcher.observe(document.body);
    const timer = setInterval(place, 500);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      watcher.disconnect();
      clearInterval(timer);
    };
  }, [spots]);

  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[15] overflow-hidden">
      {spots.map((spot) => (
        <span
          key={spot.id}
          ref={(el) => {
            if (el) holders.current.set(spot.id, el);
            else holders.current.delete(spot.id);
          }}
          className="absolute left-0 top-0 opacity-0"
        >
          <Charm spot={spot} slug={slug} />
        </span>
      ))}
    </div>,
    document.body,
  );
}

export default function PageAccents() {
  const path = usePathname() ?? "/";
  const { theme, decorations } = useDecor();
  const [spots, setSpots] = useState<Spot[]>([]);
  const slug = theme?.slug ?? null;

  useEffect(() => {
    if (!slug || !decorations || HIDE.includes(path)) {
      const clear = setTimeout(() => setSpots([]), 0);
      return () => clearTimeout(clear);
    }
    // Some visits get nothing at all; the page is also given a moment to fill in before things are chosen.
    const nothing = Math.random() < 0.2;
    const timers: ReturnType<typeof setTimeout>[] = [setTimeout(() => setSpots([]), 0)];
    if (!nothing) {
      const scan = () => setSpots((now) => (now.length > 0 ? now : chooseSpots(slug, path)));
      timers.push(setTimeout(scan, 900), setTimeout(scan, 2600));
    }
    return () => timers.forEach(clearTimeout);
  }, [path, slug, decorations]);

  if (!slug || !decorations || HIDE.includes(path)) return null;
  return spots.length > 0 ? <CharmLayer spots={spots} slug={slug} /> : null;
}
