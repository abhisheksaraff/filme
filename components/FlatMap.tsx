// components/FlatMap.tsx
// A flat map made of CARTO tiles with the app's own pins on top. Inline, one finger scrolls the page
// and two fingers move and pinch-zoom the map; full screen, one finger drags the map too. A mouse can
// drag, and its wheel zooms at the cursor (inline only with ctrl, so the page can still scroll).
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Icon, { type IconName } from "@/components/Icon";
import { useMapKey } from "@/hooks/useMapKey";
import { venueIcon } from "@/lib/domain/venueTypes";
import RoundButton from "@/components/RoundButton";
import type { VenuePoint } from "@/lib/ports/browse";

const TILE = 256;
const MIN_ZOOM = 1.5;
const MAX_ZOOM = 18;
/** Pins closer than this many pixels merge into one numbered circle. */
const CLUSTER_PX = 44;

export const KIND_ICON: Record<string, IconName> = { Movie: "film", "TV Show": "tv", Concert: "mic", "Live Event": "masks", home: "home" };

export interface View {
  lon: number;
  lat: number;
  zoom: number;
}

// Web Mercator, as a fraction of the whole world (0 to 1) so any zoom can scale it.
const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
};
const lonOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** One square of the map and where it goes; z, tx and ty are its zoom level, column and row. */
interface MapTile {
  key: string;
  src: string;
  x: number;
  y: number;
  size: number;
  z: number;
  tx: number;
  ty: number;
}
/** Still for this long, the map is at rest. */
const REST_MS = 120;
/** How near a fanned out group is shown. */
const FAN_ZOOM = 15;
const NO_FAN: ReadonlySet<string> = new Set();
/** How many pieces are remembered for showing under others. */
const KEPT_TILES = 300;

interface Pin {
  key: string;
  x: number;
  y: number;
  icon: IconName;
  count: number;
  /** Set for a single venue's pin; a merged pin has none. */
  point?: VenuePoint;
  category?: string;
  /** For a merged pin: where to zoom to. */
  members?: VenuePoint[];
}

/** Where the full-screen map keeps its buttons: the first one sits exactly where the other pages have their filter button (PageHeader). */
const MAP_BUTTONS =
  "z-30 top-[max(0.75rem,env(safe-area-inset-top))] homeapp:top-[calc(max(0.75rem,env(safe-area-inset-top))+12px)] " +
  "right-[max(1.5rem,calc(50vw_-_12.5rem))] md:right-[max(1.5rem,calc(50vw_-_22.5rem))] lg:right-[max(1.5rem,calc(50vw_-_30.5rem))] wide:right-[max(1rem,calc(50vw_-_31rem))]";
/** Lifts a button off the map so it is easy to see. */
export const MAP_SHADOW = "shadow-[0_2px_8px_rgba(0,0,0,0.25)]";

interface Props {
  points: VenuePoint[];
  onPick?: (point: VenuePoint, category: string | null) => void;
  className?: string;
  /** Fills the screen behind the page chrome: one finger drags the map, and controls sit below the top bar. */
  fullScreen?: boolean;
  /** Start centred here instead of framing every pin. */
  focus?: { lon: number; lat: number; zoom: number };
  /** A small picture of the map: no controls, no gestures; the page puts a link over it. */
  still?: boolean;
  /** The icon on the pin of a still map. */
  pinIcon?: IconName;
  /** Where the map was left, to start from there instead of framing the pins (for coming back to the page). */
  initialView?: View | null;
  /** More buttons, above and below the zoom ones. */
  controls?: ReactNode;
  controlsBelow?: ReactNode;
  /** Glides here each time it is given a new one. */
  goTo?: View | null;
  /** Told whenever the map is moved or zoomed by the user. */
  onViewChange?: (view: View) => void;
}

export default function FlatMap({ points, onPick, className = "h-[60vh]", fullScreen = false, focus, still = false, pinIcon, initialView = null, controls, controlsBelow, goTo = null, onViewChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  // CARTO's pictures show a watermark without a (free) key from carto.com/basemaps/apikey.
  const mapKey = useMapKey();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [custom, setCustom] = useState<View | null>(initialView);
  /** While the map is moving, the view it set off from; null once it rests. The costly work is only done at rest. */
  const [setOff, setSetOff] = useState<View | null>(null);
  useEffect(() => {
    if (custom && !setOff) onViewChange?.(custom);
  }, [custom, setOff, onViewChange]);
  const [dark, setDark] = useState(false);
  const [retina, setRetina] = useState(false);
  const viewRef = useRef<View | null>(null);
  const sizeRef = useRef(size);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    setDark(document.documentElement.classList.contains("dark"));
    setRetina(window.devicePixelRatio >= 1.5);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Until the user moves the map, it is framed around all pins.
  const fitted = useMemo<View>(() => {
    if (focus) return focus;
    if (points.length === 0 || !size) return { lon: -79.4, lat: 43.7, zoom: 3 };
    const xs = points.map((p) => mx(p.longitude));
    const ys = points.map((p) => my(p.latitude));
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    const zoomFor = (span: number, px: number) => (span > 0 ? Math.log2((px * 0.7) / (TILE * span)) : 13);
    return {
      lon: lonOf((Math.max(...xs) + Math.min(...xs)) / 2),
      lat: latOf((Math.max(...ys) + Math.min(...ys)) / 2),
      zoom: clampZoom(Math.min(zoomFor(spanX, size.w), zoomFor(spanY, size.h), 13)),
    };
  }, [points, size, focus]);

  const view = custom ?? fitted;
  /** Full screen, nothing is drawn until the page says where to start. */
  const waiting = fullScreen && !custom && !focus;
  /** The frame that will draw the newest position, and the timer that says the map has come to rest. */
  const frame = useRef(0);
  const resting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    // A position waiting to be drawn is newer than the one on screen.
    if (!frame.current) viewRef.current = view;
    sizeRef.current = size;
  });
  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    clearTimeout(resting.current);
  }, []);

  /** Moves the map, drawn once a frame however many times it is moved in between. */
  const show = useCallback((next: View) => {
    const before = viewRef.current;
    viewRef.current = next;
    setSetOff((from) => from ?? before);
    if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        setCustom(viewRef.current);
      });
    }
    clearTimeout(resting.current);
    resting.current = setTimeout(() => setSetOff(null), REST_MS);
  }, []);

  // Gliding: `glide` holds the animation that is running, and `zoomGoal` where a zoom is heading, so quick taps and wheel steps add up.
  const glide = useRef(0);
  const zoomGoal = useRef<number | null>(null);
  const stop = useCallback(() => {
    cancelAnimationFrame(glide.current);
    zoomGoal.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  /** Eases to a zoom level, keeping the place under `at` (a point in the box) where it is. */
  const zoomAt = useCallback((delta: number, at: { x: number; y: number }) => {
    const from = viewRef.current;
    if (!from) return;
    const goal = clampZoom((zoomGoal.current ?? from.zoom) + delta);
    cancelAnimationFrame(glide.current);
    zoomGoal.current = goal;
    let last = performance.now();
    const step = (now: number) => {
      const v = viewRef.current;
      const s = sizeRef.current;
      if (!v || !s) return;
      const left = goal - v.zoom;
      const near = Math.abs(left) < 0.005;
      const next = transform(v, s, at, at, 2 ** (near ? left : left * (1 - Math.exp(-Math.max(0, now - last) / 30))));
      last = now;
      show(next);
      if (near) zoomGoal.current = null;
      else glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  }, [show]);

  /** Glides to another place; one that is far away is flown to from higher up. */
  const flyTo = useCallback((to: View) => {
    const from = viewRef.current;
    const s = sizeRef.current;
    stop();
    if (!from || !s) return setCustom(to);
    const [ax, ay, bx, by] = [mx(from.lon), my(from.lat), mx(to.lon), my(to.lat)];
    const lower = Math.min(from.zoom, to.zoom);
    const screens = (Math.hypot(bx - ax, by - ay) * TILE * 2 ** lower) / Math.max(s.w, 1);
    const rise = Math.min(Math.max(0, Math.log2(screens)), lower - MIN_ZOOM);
    const ms = 600 + Math.min(900, rise * 120);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / ms);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      const next = t === 1 ? to : { lon: lonOf(ax + (bx - ax) * e), lat: latOf(ay + (by - ay) * e), zoom: clampZoom(from.zoom + (to.zoom - from.zoom) * e - rise * Math.sin(Math.PI * e)) };
      show(next);
      if (t < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  }, [show, stop]);
  useEffect(() => {
    if (goTo) flyTo(goTo);
  }, [goTo, flyTo]);

  // Two-finger gestures are handled here as native listeners so they can stop the page from scrolling.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let last: { x: number; y: number; d: number } | null = null;
    const read = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1] ?? e.touches[0]];
      return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
    };
    // Full screen has no page to scroll, so a single finger moves the map as well.
    const need = fullScreen ? 1 : 2;
    const start = (e: TouchEvent) => {
      last = e.touches.length >= need ? read(e) : null;
    };
    const move = (e: TouchEvent) => {
      const v = viewRef.current;
      const s = sizeRef.current;
      if (e.touches.length < need || !last || !v || !s) return;
      e.preventDefault();
      stop();
      const now = read(e);
      const rect = el.getBoundingClientRect();
      const ratio = e.touches.length >= 2 ? now.d / (last.d || 1) : 1;
      show(transform(v, s, { x: last.x - rect.left, y: last.y - rect.top }, { x: now.x - rect.left, y: now.y - rect.top }, ratio));
      last = now;
    };
    const end = (e: TouchEvent) => {
      last = e.touches.length >= need ? read(e) : null;
    };
    const wheel = (e: WheelEvent) => {
      const v = viewRef.current;
      const s = sizeRef.current;
      // In a page, plain scrolling stays with the page and only a pinch on a trackpad (ctrl + wheel) zooms; full screen, both do.
      if ((!e.ctrlKey && !fullScreen) || !v || !s) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      // A trackpad sends many small moves, which the map follows directly; a mouse wheel sends a few big ones, which are eased.
      if (e.ctrlKey || (e.deltaMode === 0 && Math.abs(e.deltaY) < 50)) {
        stop();
        return show(transform(v, s, at, at, 2 ** (-Math.max(-50, Math.min(50, e.deltaY)) * (e.ctrlKey ? 0.02 : 0.007))));
      }
      // Some mice count in lines; a big jump is held back so one turn of the wheel stays a step.
      const turn = Math.max(-150, Math.min(150, e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY));
      zoomAt(-turn * 0.01, at);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end, { passive: true });
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("wheel", wheel);
    };
  }, [fullScreen, show, stop, zoomAt]);

  const drag = useRef<{ x: number; y: number } | null>(null);
  /** Where a press began, to tell a click on the empty map from the end of a drag. */
  const pressed = useRef({ x: 0, y: 0 });
  /** Places too close together for any zoom, spread in a ring so each can be tapped. */
  const [fan, setFan] = useState<ReadonlySet<string>>(NO_FAN);

  /** A tap on a group: near enough to fill the screen with its places, or fanned out when no zoom would part them. */
  function openGroup(members: VenuePoint[]) {
    if (!size) return;
    const xs = members.map((m) => mx(m.longitude));
    const ys = members.map((m) => my(m.latitude));
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const middle = { lon: lonOf((left + right) / 2), lat: latOf((top + bottom) / 2) };
    if (Math.max(right - left, bottom - top) * TILE * 2 ** MAX_ZOOM < CLUSTER_PX * 1.2) {
      setFan(new Set(members.map((m) => m.id)));
      return flyTo({ ...middle, zoom: Math.max(view.zoom, FAN_ZOOM) });
    }
    setFan(NO_FAN);
    const fit = (span: number, px: number) => (span > 0 ? Math.log2(px / (TILE * span)) : MAX_ZOOM);
    flyTo({ ...middle, zoom: clampZoom(Math.min(fit(right - left, size.w * 0.6), fit(bottom - top, size.h * 0.5))) });
  }

  function zoomBy(delta: number) {
    if (size) zoomAt(delta, { x: size.w / 2, y: size.h / 2 });
  }

  // Which pins merge and how they are nudged apart is worked out at rest; while the map moves they travel along with it.
  const from = setOff ?? view;
  const groups = useMemo<Pin[]>(() => {
    if (!size) return [];
    const scale = TILE * 2 ** from.zoom;
    const cx = mx(from.lon) * scale;
    const cy = my(from.lat) * scale;
    // One item for each kind of place a venue was used as (a hall that hosted a film and a concert gets two), side by side.
    const items = points.flatMap((point) => {
      const x = mx(point.longitude) * scale - cx + size.w / 2;
      const y = my(point.latitude) * scale - cy + size.h / 2;
      // A screen's width around is kept ready, for when the map moves that way.
      if (x < -size.w || y < -size.h || x > size.w * 2 || y > size.h * 2) return [];
      if (still) return [{ point, x, y, icon: pinIcon ?? ("film" as IconName), count: point.count, category: undefined as string | undefined }];
      const types = point.types.length > 0 ? point.types : [{ category: point.type, count: point.count }];
      return types.map((kind, i) => ({ point, x: x + (i - (types.length - 1) / 2) * 56, y, icon: venueIcon(kind.category), count: kind.count, category: kind.category as string | undefined }));
    });

    // Only pins with the same icon merge (homes with homes, theatres with theatres); a merged pin keeps that icon and shows the total.
    const groups: { x: number; y: number; icon: IconName; category?: string; items: typeof items }[] = [];
    for (const item of items) {
      const near = groups.find((g) => g.icon === item.icon && g.category === item.category && Math.hypot(g.x - item.x, g.y - item.y) < CLUSTER_PX);
      if (near) near.items.push(item);
      else groups.push({ x: item.x, y: item.y, icon: item.icon, category: item.category, items: [item] });
    }

    // Pins of different kinds that still crowd each other are nudged apart so every one can be seen and tapped.
    const GAP = 50;
    for (let round = 0; round < 8; round++) {
      let moved = false;
      for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const dx = groups[j].x - groups[i].x;
          const dy = groups[j].y - groups[i].y;
          const d = Math.hypot(dx, dy);
          if (d >= GAP) continue;
          // Exactly on top of each other: split sideways.
          const [ux, uy] = d < 0.5 ? [1, 0] : [dx / d, dy / d];
          const push = (GAP - d) / 2;
          groups[i].x -= ux * push;
          groups[i].y -= uy * push;
          groups[j].x += ux * push;
          groups[j].y += uy * push;
          moved = true;
        }
      }
      if (!moved) break;
    }

    return groups.flatMap((g): Pin | Pin[] => {
      const count = g.items.reduce((n, i) => n + i.count, 0);
      if (g.items.length > 1 && g.items.every((i) => fan.has(i.point.id))) {
        // Far enough round for the pins not to touch, however many there are.
        const radius = Math.max(40, (g.items.length * 52) / (2 * Math.PI));
        return g.items.map((i, n) => {
          const turn = (n / g.items.length) * 2 * Math.PI - Math.PI / 2;
          return { key: `${i.point.id}-${g.category ?? "pin"}`, x: g.x + radius * Math.cos(turn), y: g.y + radius * Math.sin(turn), icon: g.icon, count: i.count, point: i.point, category: g.category };
        });
      }
      if (g.items.length > 1) return { key: `c-${g.icon}-${g.items[0].point.id}`, x: g.x, y: g.y, icon: g.icon, count, members: g.items.map((i) => i.point) };
      const { point } = g.items[0];
      return { key: `${point.id}-${g.category ?? "pin"}`, x: g.x, y: g.y, icon: g.icon, count, point, category: g.category };
    }).sort((a, b) => a.count - b.count);
  }, [points, size, from, still, pinIcon, fan]);
  const pins = useMemo(() => {
    if (!size || !setOff) return groups;
    const now = TILE * 2 ** view.zoom;
    const then = TILE * 2 ** setOff.zoom;
    return groups.map((pin) => {
      // The pin's own place on the map, and how far it was nudged from it.
      const own = pin.members ?? (pin.point ? [pin.point] : []);
      const wx = own.reduce((n, p) => n + mx(p.longitude), 0) / own.length;
      const wy = own.reduce((n, p) => n + my(p.latitude), 0) / own.length;
      return { ...pin, x: pin.x + (wx - mx(view.lon)) * now - (wx - mx(setOff.lon)) * then, y: pin.y + (wy - my(view.lat)) * now - (wy - my(setOff.lat)) * then };
    });
  }, [groups, size, view, setOff]);

  // The map pieces that have arrived, the newest last.
  const [loaded, setLoaded] = useState<ReadonlyMap<string, MapTile>>(new Map());
  /** Pieces that came in since the last frame, so a dozen arriving together are one redraw. */
  const incoming = useRef<MapTile[]>([]);
  const arrived = (tile: MapTile) => {
    if (incoming.current.push(tile) > 1) return;
    requestAnimationFrame(() => {
      const fresh = incoming.current;
      incoming.current = [];
      setLoaded((have) => new Map([...have, ...fresh.map((t) => [t.key, t] as const)].slice(-KEPT_TILES)));
    });
  };

  // Zooming in stretches the pieces already here and asks for sharper ones at rest, or once they would be stretched too far.
  const wanted = Math.min(19, Math.max(0, Math.floor(view.zoom)));
  const [heldLevel, setHeldLevel] = useState(wanted);
  const level = setOff && wanted > heldLevel && wanted - heldLevel <= 2 ? heldLevel : wanted;
  if (level !== heldLevel) setHeldLevel(level);

  const tiles = useMemo(() => {
    if (!size || !mapKey || waiting) return [];
    const zi = level;
    const tile = TILE * 2 ** (view.zoom - zi);
    const world = TILE * 2 ** view.zoom;
    const left = mx(view.lon) * world - size.w / 2;
    const top = my(view.lat) * world - size.h / 2;
    const n = 2 ** zi;
    const out: MapTile[] = [];
    for (let ty = Math.floor(top / tile); ty <= Math.floor((top + size.h) / tile); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(left / tile); tx <= Math.floor((left + size.w) / tile); tx++) {
        const wrapped = ((tx % n) + n) % n;
        out.push({
          key: `${zi}/${tx}/${ty}`,
          src: `https://basemaps.cartocdn.com/rastertiles/${dark ? "dark_all" : "light_all"}/${zi}/${wrapped}/${ty}${retina ? "@2x" : ""}.png?key=${encodeURIComponent(mapKey)}`,
          x: tx * tile - left,
          y: ty * tile - top,
          size: tile,
          z: zi,
          tx,
          ty,
        });
      }
    }
    // While pieces of this zoom level are still on their way, the ones already here from other levels show through, stretched to fit.
    if (out.every((t) => loaded.has(t.key))) return out;
    const under: MapTile[] = [];
    for (const t of loaded.values()) {
      if (t.z === zi || t.z - zi > 3) continue;
      const wide = TILE * 2 ** (view.zoom - t.z);
      const [x, y] = [t.tx * wide - left, t.ty * wide - top];
      if (x < size.w && y < size.h && x + wide > 0 && y + wide > 0) under.push({ ...t, x, y, size: wide });
    }
    return [...under.sort((a, b) => a.z - b.z), ...out];
  }, [size, view, level, dark, retina, mapKey, waiting, loaded]);

  return (
    <div
      ref={box}
      className={`relative w-full select-none overflow-hidden bg-neutral-200 dark:bg-neutral-800 ${fullScreen ? "" : "rounded-3xl"} ${className}`}
      // Inline, one finger keeps scrolling the page and two fingers are taken over above.
      style={{ touchAction: fullScreen ? "none" : "pan-y" }}
      aria-hidden={still || undefined}
      onPointerDown={(e) => {
        pressed.current = { x: e.clientX, y: e.clientY };
        if (e.pointerType === "mouse") drag.current = { x: e.clientX, y: e.clientY };
      }}
      onClick={(e) => {
        // A tap on the empty map gathers a fanned out group again.
        if (e.target === e.currentTarget && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) < 10) setFan(NO_FAN);
      }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !drag.current || !size) return;
        stop();
        const start = { x: drag.current.x, y: drag.current.y };
        drag.current = { x: e.clientX, y: e.clientY };
        show(transform(viewRef.current ?? view, size, start, { x: e.clientX, y: e.clientY }, 1));
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerLeave={() => { drag.current = null; }}
    >
      {tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={t.key} src={t.src} alt="" draggable={false} onLoad={() => arrived(t)} className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
          style={{ width: TILE, height: TILE, transform: `translate3d(${t.x}px, ${t.y}px, 0) scale(${(t.size + 0.5) / TILE})` }} />
      ))}

      {mapKey === "" && (
        <p className={`absolute inset-x-6 ${fullScreen ? "top-48" : "top-4"} rounded-2xl bg-white/90 px-3 py-2 text-center text-xs text-neutral-700 dark:bg-black/70 dark:text-neutral-200`}>
          Add a CARTO key under Profile → API keys to show the map.
        </p>
      )}

      {pins.map((pin) => (
        <button
          tabIndex={still ? -1 : undefined}
          key={pin.key}
          type="button"
          aria-label={pin.point ? `${pin.point.name}, ${pin.count}` : `${pin.count} venues`}
          onClick={() => {
            if (pin.point) onPick?.(pin.point, pin.category ?? null);
            else if (pin.members) openGroup(pin.members);
          }}
          data-nopress
          className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2"
          style={{ transform: `translate3d(${pin.x}px, ${pin.y}px, 0)` }}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-950 text-white shadow-lg ring-2 ring-white">
            <Icon name={pin.icon} size={18} />
          </span>
          {!still && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-semibold text-neutral-950 shadow">
              {pin.count}
            </span>
          )}
        </button>
      ))}

      {!still && <div className={`absolute flex flex-col ${fullScreen ? `gap-3.5 ${MAP_BUTTONS}` : "right-3 top-3 gap-2"}`}>
        {controls}
        <RoundButton icon="plus" label="Zoom in" onClick={() => zoomBy(1)} className={fullScreen ? MAP_SHADOW : ""} />
        <RoundButton icon="minus" label="Zoom out" onClick={() => zoomBy(-1)} className={fullScreen ? MAP_SHADOW : ""} />
        {controlsBelow}
      </div>}
    </div>
  );
}

/** Moves the map so the point under `from` ends up under `to`, zooming by `ratio` around it. */
function transform(view: View, size: { w: number; h: number }, from: { x: number; y: number }, to: { x: number; y: number }, ratio: number): View {
  const oldScale = TILE * 2 ** view.zoom;
  const zoom = clampZoom(view.zoom + Math.log2(ratio));
  const newScale = TILE * 2 ** zoom;
  // The world point that was under the first position, as a fraction of the world.
  const fx = (mx(view.lon) * oldScale + from.x - size.w / 2) / oldScale;
  const fy = (my(view.lat) * oldScale + from.y - size.h / 2) / oldScale;
  const x = (fx * newScale - (to.x - size.w / 2)) / newScale;
  const y = (fy * newScale - (to.y - size.h / 2)) / newScale;
  return { lon: lonOf(Math.min(1, Math.max(0, x))), lat: latOf(Math.min(0.999, Math.max(0.001, y))), zoom };
}
