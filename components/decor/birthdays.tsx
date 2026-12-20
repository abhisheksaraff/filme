// components/decor/birthdays.tsx
// The look of each "born today" theme: a small picture for the theme list, charms for headings and cards, a string of lights,
// and the few things that move along the edges of Home. Every picture is an original drawing on a 48px grid in flat colour.
import type { ReactNode } from "react";
import type { LightShape } from "./art";

/** Points of a flat spiral, drawn as one line. */
function spiralPath(): string {
  let d = "M24 24";
  for (let a = 0; a <= Math.PI * 7; a += 0.3) {
    const r = 1 + a * 0.95;
    d += ` L${(24 + r * Math.cos(a)).toFixed(1)} ${(24 + r * Math.sin(a)).toFixed(1)}`;
  }
  return d;
}

/** Every drawing, by name. Parts that move while their piece has its turn carry a `bd-p-…` class. */
const ART: Record<string, ReactNode> = {
  // Fritz Lang: a gold and silver machine-person, a gear and a searchlight.
  robot: (
    <>
      <path d="M17 7l3 4M24 4v6M31 7l-3 4" stroke="#d4af37" strokeWidth="2.200" strokeLinecap="round" />
      <ellipse cx="24" cy="15" rx="7.500" ry="8.500" fill="#cfd5dc" />
      <path d="M19 14h10" stroke="#3a4350" strokeWidth="2" strokeLinecap="round" />
      <rect x="22" y="23" width="4" height="3" fill="#8d99a8" />
      <path d="M13 26h22l-3 16H16z" fill="#d4af37" />
      <path d="M13 28L8 40M35 28l5 12" stroke="#cfd5dc" strokeWidth="3.200" strokeLinecap="round" />
      <circle className="bd-p-pulse" cx="24" cy="33" r="3.200" fill="#fff6b0" />
    </>
  ),
  gear: (
    <>
      <g stroke="#8d99a8" strokeWidth="6" strokeLinecap="butt">
        <path d="M24 5v38M5 24h38M10.500 10.500l27 27M37.500 10.500l-27 27" />
      </g>
      <circle cx="24" cy="24" r="13" fill="#8d99a8" />
      <circle cx="24" cy="24" r="6" fill="#2b3340" />
      <circle cx="24" cy="24" r="2.500" fill="#d4af37" />
    </>
  ),
  searchlight: (
    <>
      <path d="M24 30L8 2h32z" fill="#ffe9a8" fillOpacity=".4" />
      <path d="M19 46l2-13h6l2 13z" fill="#4b5563" />
      <rect x="17" y="28" width="14" height="6" rx="2" fill="#6b7686" />
      <circle cx="24" cy="30" r="2.600" fill="#fff6c8" />
    </>
  ),

  // Rajinikanth: black sunglasses with their stems, a bolt of lightning, a silver machine.
  sunglasses: (
    <>
      <path d="M8 21L2 17M40 21l6-4" stroke="#111" strokeWidth="2.600" strokeLinecap="round" />
      <path d="M6 21h14c1 0 2 1 2 2v3c0 5-3 8-8 8s-8-3-8-8z" fill="#15151a" />
      <path d="M28 21h14c1 0 2 1 2 2v3c0 5-3 8-8 8s-8-3-8-8z" fill="#15151a" transform="translate(-2 0)" />
      <path d="M21 22q3-3 6 0" stroke="#15151a" strokeWidth="2.400" fill="none" />
      <path d="M9 24l4-2M31 24l4-2" stroke="#fff" strokeOpacity=".5" strokeWidth="1.600" strokeLinecap="round" />
    </>
  ),
  lightning: <path className="bd-p-flash" d="M28 2L10 26h10l-4 20 22-28H27z" fill="#ffc400" stroke="#15151a" strokeWidth="1.600" strokeLinejoin="round" />,
  silverbot: (
    <>
      <path d="M24 3v5" stroke="#9aa4b0" strokeWidth="2" strokeLinecap="round" />
      <circle cx="24" cy="3" r="2" fill="#ff3b3b" />
      <rect x="12" y="8" width="24" height="18" rx="7" fill="#d5dae1" />
      <rect x="15" y="13" width="18" height="7" rx="3.500" fill="#1b1f27" />
      <circle className="bd-p-pulse" cx="20" cy="16.500" r="2" fill="#ff3b3b" />
      <circle className="bd-p-pulse" cx="28" cy="16.500" r="2" fill="#ff3b3b" />
      <path d="M11 30h26l-3 15H14z" fill="#b8c0ca" />
      <circle cx="11" cy="31" r="4" fill="#9aa4b0" />
      <circle cx="37" cy="31" r="4" fill="#9aa4b0" />
      <path d="M20 36h8" stroke="#8d99a8" strokeWidth="2" strokeLinecap="round" />
    </>
  ),

  // Steven Spielberg: a fin in the water, a moon with a bicycle wheel, a clapper board.
  sharkfin: (
    <>
      <path d="M8 38C18 34 22 22 25 8c3 13 9 25 19 30z" fill="#5f7a90" />
      <path d="M1 41q5-3 10 0t10 0 10 0 10 0 7 0" stroke="#bfe3ff" strokeWidth="2.400" fill="none" strokeLinecap="round" />
    </>
  ),
  moonbike: (
    <>
      <circle cx="22" cy="22" r="16" fill="#f5efd0" />
      <circle cx="16" cy="18" r="3" fill="#e4dcb8" />
      <circle cx="27" cy="27" r="2" fill="#e4dcb8" />
      <circle cx="33" cy="33" r="9" fill="none" stroke="#1b2536" strokeWidth="2.400" />
      <path d="M33 24v18M24 33h18M26.500 26.500l13 13M39.500 26.500l-13 13" stroke="#1b2536" strokeWidth="1.200" />
      <circle cx="33" cy="33" r="1.800" fill="#1b2536" />
    </>
  ),
  clapper: (
    <>
      <rect x="5" y="19" width="38" height="24" rx="2" fill="#26262c" />
      <path d="M10 27h28M10 33h28M10 39h20" stroke="#f5f5f5" strokeWidth="1.600" strokeLinecap="round" />
      <g className="bd-p-snap" style={{ transformOrigin: "5px 19px" }}>
        <path d="M5 7l38-2 1 9-39 3z" fill="#26262c" />
        <path d="M12 8l5 8M22 7l5 8M32 6l5 8" stroke="#f5f5f5" strokeWidth="3.200" />
      </g>
    </>
  ),

  // Salman Khan: a chain bracelet with a blue stone in the centre, a car, a blackbuck.
  bracelet: (
    <>
      <path d="M3 25h42" stroke="#cfd6de" strokeWidth="9" strokeLinecap="round" strokeDasharray="6 3" />
      <path d="M3 25h42" stroke="#8c97a4" strokeWidth="1.600" strokeLinecap="round" strokeDasharray="6 3" />
      <path d="M24 12l10 13-10 13-10-13z" fill="#1fa8e0" stroke="#e8edf2" strokeWidth="2.400" strokeLinejoin="round" />
      <path d="M24 12l10 13H14z" fill="#7fd6f5" />
      <path className="bd-p-pulse" d="M19 22l3-4" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  car: (
    <>
      <path d="M3 33h42v-6l-7-2-5-9H19l-6 9-10 2z" fill="#19b5c9" />
      <path d="M18 17h8v8H13zM28 17h4l5 8H28z" fill="#d9f3f7" />
      <circle cx="13" cy="34" r="5.500" fill="#1b1f27" />
      <circle cx="36" cy="34" r="5.500" fill="#1b1f27" />
      <circle cx="13" cy="34" r="2.200" fill="#cfd6de" />
      <circle cx="36" cy="34" r="2.200" fill="#cfd6de" />
      <rect x="40" y="28" width="5" height="3" rx="1.500" fill="#ffe9a8" />
    </>
  ),
  blackbuck: (
    <>
      <ellipse cx="21" cy="27" rx="13" ry="7" fill="#4a3a30" />
      <path d="M9 30a12 6 0 0 0 24 0z" fill="#f2e8dc" />
      <path d="M31 25l8-11 3 2-4 12z" fill="#4a3a30" />
      <circle cx="39.500" cy="16.500" r="1" fill="#fff" />
      <path d="M37 13c-3-4 1-7-1-10M40 13c1-4 5-6 2-11" stroke="#1b1b1b" strokeWidth="1.800" strokeLinecap="round" fill="none" />
      <path d="M12 31l-2 12M17 33v10M27 33v10M32 31l2 12" stroke="#4a3a30" strokeWidth="2.400" strokeLinecap="round" />
    </>
  ),

  // Akira Kurosawa: a katana, a red sun, a samurai helmet, rain.
  katana: (
    <>
      <path d="M5 43L37 9l3 3L8 45z" fill="#dfe5ec" />
      <path d="M7 41L36 10" stroke="#fff" strokeWidth="1.200" strokeLinecap="round" className="bd-p-flash" />
      <path d="M32 5l11 11" stroke="#c8a24a" strokeWidth="3.200" strokeLinecap="round" />
      <path d="M38 10l7-7" stroke="#26262c" strokeWidth="4.400" strokeLinecap="round" />
    </>
  ),
  sun: (
    <>
      <circle cx="24" cy="24" r="21" fill="#d4251c" fillOpacity=".18" />
      <circle cx="24" cy="24" r="15" fill="#d4251c" />
    </>
  ),
  helmet: (
    <>
      <path d="M24 13L13 2M24 13L35 2" stroke="#d4af37" strokeWidth="2.600" strokeLinecap="round" />
      <path d="M8 31c0-12 6-18 16-18s16 6 16 18z" fill="#2b2b33" />
      <path className="bd-p-pulse" d="M14 22q10-7 20 0" stroke="#fff" strokeOpacity=".5" strokeWidth="1.800" fill="none" strokeLinecap="round" />
      <path d="M5 31h38l-4 9H9z" fill="#8c1c1c" />
      <path d="M12 36h24" stroke="#d4af37" strokeWidth="1.600" />
    </>
  ),
  rain: <path d="M10 3l-3 13M22 10l-3 13M34 2l-3 13M16 26l-3 13M30 24l-3 13M42 14l-3 13M6 38l-2 8M26 41l-2 5M40 36l-2 8" stroke="#9fb3c8" strokeWidth="1.800" strokeLinecap="round" />,

  // Quentin Tarantino: a record, a cowboy hat, a film reel.
  record: (
    <>
      <circle cx="24" cy="24" r="21" fill="#15151a" />
      <circle cx="24" cy="24" r="16" fill="none" stroke="#2c2c36" strokeWidth="1.400" />
      <circle cx="24" cy="24" r="12" fill="none" stroke="#2c2c36" strokeWidth="1.400" />
      <circle cx="24" cy="24" r="7.500" fill="#e8a317" />
      <circle cx="24" cy="24" r="1.600" fill="#fff" />
      <path d="M9 15a17 17 0 0 1 11-8" stroke="#fff" strokeOpacity=".4" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
  cowboyhat: (
    <>
      <path d="M2 33c7-3 12-2 22-2s15-1 22 2c-4 7-18 7-22 7S6 40 2 33z" fill="#8b5a2b" />
      <path d="M13 32c0-13 4-19 11-19s11 6 11 19z" fill="#a8722f" />
      <path d="M13 27h22" stroke="#3a2410" strokeWidth="3" />
    </>
  ),
  reel: (
    <>
      <circle cx="24" cy="24" r="20" fill="#3a3a44" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <circle key={a} cx={24 + 11 * Math.cos((a * Math.PI) / 180)} cy={24 + 11 * Math.sin((a * Math.PI) / 180)} r="4.200" fill="#e6e6ea" />
      ))}
      <circle cx="24" cy="24" r="3.400" fill="#e6e6ea" />
    </>
  ),

  // Charlie Chaplin: a bowler hat, a cane, a film strip.
  bowler: (
    <>
      <ellipse cx="24" cy="34" rx="20" ry="5.500" fill="#1b1b1b" />
      <path d="M12 34c0-14 5-22 12-22s12 8 12 22z" fill="#2c2c2c" />
      <path d="M12 29h24" stroke="#666" strokeWidth="2.200" />
    </>
  ),
  cane: <path d="M31 44V15a8.500 8.500 0 1 0-17 0" stroke="#2c2c2c" strokeWidth="4.200" fill="none" strokeLinecap="round" />,
  filmstrip: (
    <>
      <rect x="3" y="11" width="42" height="26" fill="#24242a" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <g key={i}>
          <rect x={6 + i * 5} y="13" width="2.600" height="3" rx=".6" fill="#f5f5f5" />
          <rect x={6 + i * 5} y="32" width="2.600" height="3" rx=".6" fill="#f5f5f5" />
        </g>
      ))}
      {[0, 1, 2].map((i) => <rect key={i} x={6 + i * 13} y="18" width="11" height="12" fill="#dcdcdc" />)}
    </>
  ),

  // Christopher Nolan: a spinning top, an hourglass, a clock.
  top: (
    <>
      <circle cx="24" cy="6" r="3" fill="#8a929c" />
      <rect x="22" y="7" width="4" height="9" fill="#8a929c" />
      <ellipse cx="24" cy="26" rx="13" ry="10" fill="#b9c2cc" />
      <path d="M12 26h24" stroke="#4a5560" strokeWidth="2.200" />
      <path d="M17 35l7 11 7-11z" fill="#8a929c" />
    </>
  ),
  hourglass: (
    <>
      <path d="M11 5h26M11 43h26" stroke="#8a929c" strokeWidth="3.400" strokeLinecap="round" />
      <path d="M14 6h20c0 11-7 13-10 18 3 5 10 7 10 18H14c0-11 7-13 10-18-3-5-10-7-10-18z" fill="#d9eefc" fillOpacity=".55" stroke="#8a929c" strokeWidth="1.600" />
      <path d="M17 8h14c-1 7-5 9-7 13-2-4-6-6-7-13z" fill="#e8c36a" />
      <path d="M24 32l8 10H16z" fill="#e8c36a" />
      <path className="bd-p-flow" d="M24 22v10" stroke="#e8c36a" strokeWidth="1.600" strokeDasharray="3 3" />
    </>
  ),
  clock: (
    <>
      <circle cx="24" cy="24" r="20" fill="#f4f1e8" stroke="#4a5560" strokeWidth="3" />
      <path d="M24 7v4M24 37v4M7 24h4M37 24h4" stroke="#4a5560" strokeWidth="2" strokeLinecap="round" />
      <path d="M24 24V14" stroke="#22262b" strokeWidth="3" strokeLinecap="round" />
      <path className="bd-p-spin" style={{ transformOrigin: "24px 24px", transformBox: "view-box" }} d="M24 24V9" stroke="#22262b" strokeWidth="2" strokeLinecap="round" />
      <circle cx="24" cy="24" r="2" fill="#22262b" />
    </>
  ),

  // Alfred Hitchcock: a hand holding a knife at a right angle, a spiral, a bird.
  knifehand: (
    <>
      <path d="M17 33h14v15H17z" fill="#26262c" />
      <rect x="15" y="31" width="18" height="3" fill="#fff" />
      <rect x="15" y="13" width="18" height="19" rx="6" fill="#e8c7a8" />
      <path d="M18 18h12M18 23h12M18 28h12" stroke="#c9a07e" strokeWidth="1.400" strokeLinecap="round" />
      <path d="M33 19h12l-1 5H33z" fill="#dfe5ec" />
      <path d="M33 19h12" stroke="#fff" strokeWidth="1" />
      <rect x="31" y="17" width="3" height="9" rx="1" fill="#26262c" />
      <path className="bd-p-fall" d="M44 25c2 3 2 5 0 6-2-1-2-3 0-6z" fill="#c0111f" />
      <path d="M38 25c1.400 2 1.400 3.400 0 4-1.400-.6-1.400-2 0-4z" fill="#c0111f" />
    </>
  ),
  spiral: (
    <>
      <circle cx="24" cy="24" r="21" fill="#f5f5f5" />
      <path d={spiralPath()} stroke="#1b1b1b" strokeWidth="2.800" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  bird: <path d="M2 24c7 0 13-6 22-16 1 8 7 15 22 16-9 1-15 3-22 12C17 27 11 25 2 24z" fill="#1b1b1b" />,

  // Denis Villeneuve: two moons over the dunes, a floating slab, drifting sand.
  moons: (
    <>
      <circle cx="17" cy="22" r="12" fill="#efe3c8" />
      <circle cx="13" cy="19" r="2.600" fill="#dccdae" />
      <circle cx="21" cy="27" r="1.800" fill="#dccdae" />
      <circle cx="36" cy="13" r="6.500" fill="#d9c9a8" />
    </>
  ),
  slab: (
    <>
      <path d="M15 3l18 4v35l-18-4z" fill="#1e1e24" />
      <path d="M15 3l18 4" stroke="#55555f" strokeWidth="1.400" />
      <circle cx="24" cy="26" r="5.500" fill="none" stroke="#d9d9de" strokeWidth="1.800" />
      <circle className="bd-p-pulse" cx="24" cy="10" r="2" fill="#ff9a3d" />
    </>
  ),
  dune: (
    <>
      <path d="M0 40c8-14 16-14 24-4s16 6 24-8v20H0z" fill="#d9a05b" />
      <path d="M0 45c10-8 18-4 28 0s14 0 20-4v7H0z" fill="#b9803e" />
    </>
  ),
  sand: <path d="M2 14h24M10 24h36M4 34h20M30 40h16" stroke="#e0b27a" strokeWidth="2.800" strokeLinecap="round" strokeOpacity=".7" />,

  // S. S. Rajamouli: a shivling, a crown, a flame, a waterfall.
  shivling: (
    <>
      <path d="M5 40h38l-4 6H9z" fill="#8d8d95" />
      <ellipse cx="24" cy="38" rx="17" ry="5" fill="#a7a7b0" />
      <path d="M16 38V21c0-10 4-14 8-14s8 4 8 14v17z" fill="#43434d" />
      <path d="M16.500 23q7.500 4 15 0M16.500 28q7.500 4 15 0M16.500 33q7.500 4 15 0" stroke="#f0f0f0" strokeWidth="2" fill="none" />
    </>
  ),
  crown: (
    <>
      <path d="M5 37L3 14l10 10 11-15 11 15 10-10-2 23z" fill="#d4af37" />
      <rect x="5" y="37" width="38" height="5.500" rx="1.500" fill="#b8901f" />
      <circle className="bd-p-pulse" cx="24" cy="29" r="3.400" fill="#e0245e" />
      <circle cx="12" cy="31" r="2" fill="#2f9be0" />
      <circle cx="36" cy="31" r="2" fill="#2f9be0" />
    </>
  ),
  flame: (
    <>
      <path d="M24 3c8 9 12 14 12 23a12 12 0 0 1-24 0c0-6 4-9 6-14 2 4 4 5 6 3-1-4-1-7 0-12z" fill="#ff7a1a" />
      <path d="M24 22c4 4 6 7 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 2 3 1z" fill="#ffd54a" />
    </>
  ),
  waterfall: (
    <>
      <rect x="6" y="0" width="36" height="48" fill="#2a79ad" />
      <path className="bd-p-flow" d="M14 0v48M24 0v48M34 0v48" stroke="#e6f5ff" strokeWidth="3.400" strokeDasharray="7 9" />
      <path d="M0 0h8v48H0zM40 0h8v48h-8z" fill="#4a4036" />
    </>
  ),

  // Shah Rukh Khan: a cowbell, a rose, mustard flowers, a petal.
  cowbell: (
    <>
      <path d="M18 13c0-6 12-6 12 0" stroke="#8d6a10" strokeWidth="3" fill="none" />
      <path d="M14 14h20l6 26H8z" fill="#c9971c" />
      <path d="M17 17h5l-2 20h-6z" fill="#e8c14f" />
      <ellipse cx="24" cy="40" rx="16" ry="3.200" fill="#8d6a10" />
      <circle cx="24" cy="44" r="3" fill="#5b4300" />
    </>
  ),
  rose: (
    <>
      <path d="M24 31v16" stroke="#2f8f46" strokeWidth="3" strokeLinecap="round" />
      <path d="M24 39c7-7 11-4 11-4s-1 8-11 4z" fill="#3aa655" />
      <circle cx="24" cy="19" r="12" fill="#d6203a" />
      <path d="M24 19m-6 0a6 6 0 1 1 6 6M24 19m-2.500 0a2.500 2.500 0 1 1 2.500 2.500" stroke="#8f1226" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
  mustard: (
    <>
      <path d="M10 47V22M24 47V12M38 47V24" stroke="#3a9a4a" strokeWidth="2.200" strokeLinecap="round" />
      {[[10, 20], [7, 26], [13, 28], [24, 10], [20, 17], [28, 18], [24, 24], [38, 22], [35, 29], [41, 29]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="3.600" fill="#f2c200" />
      ))}
    </>
  ),
  petal: <path d="M24 6c10 6 14 16 8 28-3 6-10 8-16 4-6-6-4-22 8-32z" fill="#e8344f" />,
};

/** Every drawing as a charm for headings and cards, named `bd-…`. */
export const BIRTHDAY_ACCENTS: Record<string, { viewBox: string; body: ReactNode }> = Object.fromEntries(
  Object.entries(ART).map(([name, body]) => [`bd-${name}`, { viewBox: "0 0 48 48", body }]),
);

export type Motion = "sweep" | "spin" | "pulse" | "flash" | "cross" | "sway" | "swing" | "fall" | "sink" | "tip" | "snap" | "flip" | "wobble" | "drift" | "still";

export interface SceneItem {
  art: string;
  size: number;
  /** Which side edge it sits at, and how far from the top or bottom. Pieces that cross the page ignore the side. */
  side: "left" | "right";
  edge: "top" | "bottom";
  offset: string;
  motion: Motion;
  /** How long its turn of movement lasts, in seconds. */
  secs: number;
  /** An extra up-and-down while it crosses: a leap or the beat of wings. */
  inner?: "hop" | "flap";
}

interface Look {
  /** Picture for the theme list, and the two charms. The first drawing is the icon. */
  art: [string, string, string?];
  lights: { shape: LightShape; colors: string[] };
  scene: SceneItem[];
}

export const LOOKS: Record<string, Look> = {
  "born-lang": {
    art: ["robot", "gear", "searchlight"],
    lights: { shape: "star", colors: ["#d4af37", "#9aa7b5", "#ffe9a8"] },
    scene: [
      { art: "searchlight", size: 70, side: "left", edge: "bottom", offset: "2%", motion: "sweep", secs: 8 },
      { art: "gear", size: 56, side: "right", edge: "top", offset: "14%", motion: "spin", secs: 9 },
      { art: "robot", size: 62, side: "right", edge: "bottom", offset: "3%", motion: "still", secs: 6 },
    ],
  },
  "born-rajinikanth": {
    art: ["silverbot", "sunglasses", "lightning"],
    lights: { shape: "bulb", colors: ["#ffc400", "#f5f5f5", "#9aa4b0"] },
    scene: [
      { art: "lightning", size: 64, side: "right", edge: "top", offset: "10%", motion: "flash", secs: 5 },
      { art: "silverbot", size: 62, side: "left", edge: "bottom", offset: "3%", motion: "still", secs: 6 },
      { art: "sunglasses", size: 54, side: "right", edge: "bottom", offset: "8%", motion: "tip", secs: 5 },
    ],
  },
  "born-spielberg": {
    art: ["moonbike", "sharkfin", "clapper"],
    lights: { shape: "star", colors: ["#8ab4ff", "#f5efd0", "#5cc8ff"] },
    scene: [
      { art: "sharkfin", size: 56, side: "left", edge: "bottom", offset: "1%", motion: "cross", secs: 10 },
      { art: "moonbike", size: 64, side: "right", edge: "top", offset: "10%", motion: "pulse", secs: 6 },
      { art: "clapper", size: 54, side: "left", edge: "bottom", offset: "4%", motion: "snap", secs: 4 },
    ],
  },
  "born-salman": {
    art: ["bracelet", "car", "blackbuck"],
    lights: { shape: "bulb", colors: ["#19b5c9", "#7ee8f5", "#cfd6de"] },
    scene: [
      { art: "car", size: 56, side: "left", edge: "bottom", offset: "1%", motion: "cross", secs: 9 },
      { art: "blackbuck", size: 58, side: "left", edge: "bottom", offset: "5%", motion: "cross", secs: 9, inner: "hop" },
      { art: "bracelet", size: 60, side: "right", edge: "top", offset: "12%", motion: "still", secs: 6 },
    ],
  },
  "born-kurosawa": {
    art: ["katana", "helmet", "sun"],
    lights: { shape: "flag", colors: ["#d4251c", "#f5f5f5", "#2b2b33"] },
    scene: [
      { art: "rain", size: 80, side: "left", edge: "top", offset: "0%", motion: "fall", secs: 8 },
      { art: "sun", size: 64, side: "right", edge: "top", offset: "8%", motion: "sink", secs: 9 },
      { art: "helmet", size: 58, side: "right", edge: "bottom", offset: "4%", motion: "still", secs: 6 },
    ],
  },
  "born-tarantino": {
    art: ["record", "cowboyhat", "reel"],
    lights: { shape: "bulb", colors: ["#fbbf24", "#c2410c", "#e8a317"] },
    scene: [
      { art: "record", size: 58, side: "right", edge: "bottom", offset: "3%", motion: "spin", secs: 8 },
      { art: "katana", size: 60, side: "left", edge: "top", offset: "12%", motion: "flash", secs: 5 },
      { art: "cowboyhat", size: 58, side: "right", edge: "top", offset: "10%", motion: "tip", secs: 5 },
    ],
  },
  "born-chaplin": {
    art: ["bowler", "cane", "filmstrip"],
    lights: { shape: "flag", colors: ["#f5f5f5", "#9ca3af", "#2a2a2a"] },
    scene: [
      { art: "filmstrip", size: 60, side: "left", edge: "bottom", offset: "2%", motion: "drift", secs: 10 },
      { art: "cane", size: 58, side: "right", edge: "bottom", offset: "3%", motion: "spin", secs: 7 },
      { art: "bowler", size: 56, side: "right", edge: "top", offset: "10%", motion: "tip", secs: 5 },
    ],
  },
  "born-nolan": {
    art: ["top", "hourglass", "clock"],
    lights: { shape: "bulb", colors: ["#7fc4ee", "#b9c2cc", "#e8c36a"] },
    scene: [
      { art: "top", size: 58, side: "right", edge: "bottom", offset: "3%", motion: "wobble", secs: 8 },
      { art: "hourglass", size: 60, side: "left", edge: "top", offset: "12%", motion: "flip", secs: 6 },
      { art: "clock", size: 58, side: "right", edge: "top", offset: "10%", motion: "still", secs: 8 },
    ],
  },
  "born-hitchcock": {
    art: ["knifehand", "spiral", "bird"],
    lights: { shape: "flag", colors: ["#c0111f", "#f5f5f5", "#1b1b1b"] },
    scene: [
      { art: "bird", size: 40, side: "left", edge: "top", offset: "8%", motion: "cross", secs: 10, inner: "flap" },
      { art: "spiral", size: 58, side: "right", edge: "bottom", offset: "3%", motion: "spin", secs: 9 },
      { art: "knifehand", size: 66, side: "left", edge: "bottom", offset: "3%", motion: "still", secs: 6 },
    ],
  },
  "born-villeneuve": {
    art: ["moons", "slab", "dune"],
    lights: { shape: "star", colors: ["#f4b266", "#efe3c8", "#d9a05b"] },
    scene: [
      { art: "sand", size: 70, side: "left", edge: "bottom", offset: "2%", motion: "drift", secs: 10 },
      { art: "moons", size: 64, side: "right", edge: "top", offset: "20%", motion: "sink", secs: 9 },
      { art: "slab", size: 70, side: "left", edge: "bottom", offset: "5%", motion: "still", secs: 6 },
    ],
  },
  "born-rajamouli": {
    art: ["shivling", "crown", "flame"],
    lights: { shape: "bulb", colors: ["#ff7a1a", "#ffd54a", "#d4af37"] },
    scene: [
      { art: "waterfall", size: 70, side: "left", edge: "top", offset: "0%", motion: "still", secs: 9 },
      { art: "flame", size: 56, side: "right", edge: "bottom", offset: "3%", motion: "sway", secs: 6 },
      { art: "crown", size: 58, side: "right", edge: "top", offset: "10%", motion: "still", secs: 6 },
    ],
  },
  "born-srk": {
    art: ["cowbell", "rose", "mustard"],
    lights: { shape: "heart", colors: ["#d6203a", "#f2c200", "#ff8a80"] },
    scene: [
      { art: "mustard", size: 70, side: "left", edge: "bottom", offset: "0%", motion: "sway", secs: 8 },
      { art: "cowbell", size: 54, side: "right", edge: "top", offset: "10%", motion: "swing", secs: 7 },
      { art: "petal", size: 22, side: "right", edge: "top", offset: "0%", motion: "fall", secs: 9 },
    ],
  },
};

/** The picture for each theme in the list: the first drawing, scaled to the 32px grid the other icons use. */
export const BIRTHDAY_ICONS: Record<string, ReactNode> = Object.fromEntries(
  Object.entries(LOOKS).map(([slug, look]) => [slug, <g key={slug} transform="scale(0.6667)">{ART[look.art[0]]}</g>]),
);

/** The charms each birthday theme may hang on a heading, a field or a card. */
export const BIRTHDAY_CHARMS: Record<string, string[]> = Object.fromEntries(
  Object.entries(LOOKS).map(([slug, look]) => [slug, [...look.art.filter((name): name is string => !!name).slice(0, 3).map((name) => `bd-${name}`), "icon"]]),
);

export const BIRTHDAY_LIGHTS: Record<string, { shape: LightShape; colors: string[] }> = Object.fromEntries(
  Object.entries(LOOKS).map(([slug, look]) => [slug, look.lights]),
);

/** One of the scene's drawings at its size. */
export function SceneArt({ name, size, className = "" }: { name: string; size: number; className?: string }) {
  return <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className={`overflow-visible ${className}`}>{ART[name]}</svg>;
}
