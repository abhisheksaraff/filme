// lib/domain/storyStyles.ts
// The sixteen looks a story can have. A whole story keeps one look; each of its pages uses another of the look's six variants, with
// its own colours, so no two pages in a row feel the same.
import type { FlatLook } from "@/lib/story/flat";
import type { ShaderLook } from "@/lib/story/shaders";

export interface StoryStyle {
  id: string;
  /** What the look is, in plain words, for the AI to choose by. */
  about: string;
  /** Drawn by the graphics chip; left out for the looks made only of flat shapes. */
  shader?: ShaderLook;
  /** Flat shapes: the whole background, or drawn over the shader on the variants listed. */
  flat?: { look: FlatLook; variants?: readonly number[] };
  /** Soft enough to be drawn at a lower sharpness without it showing. */
  soft?: boolean;
  /** The way its words come in: a class in globals.css. */
  words: string;
  /** The text colour of each variant: light or dark. */
  ink: readonly ("light" | "dark")[];
  /** Five colours for each variant. */
  colours: readonly (readonly string[])[];
  /** Variants that only look right the usual way up, so their words are never at the top. */
  upright?: readonly number[];
  /** Variants framed all the way round, which stay where they are when the words move to the middle. */
  framed?: readonly number[];
  /** Variants with a panel behind the words, which need the whole width. */
  wide?: readonly number[];
}

export const STORY_STYLES: readonly StoryStyle[] = [
  {
    id: "aurora",
    about: "soft beams of coloured light on black",
    shader: "beams",
    soft: true,
    words: "words-sweep",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#050208", "#c41fd0", "#5a16b8", "#f4c430", "#ff3b9a"],
      ["#02060a", "#0fb5c9", "#2146d9", "#c8f560", "#7b3bff"],
      ["#080204", "#ff4a3d", "#b3127a", "#ffc93c", "#ff8a2a"],
      ["#02080a", "#14c98a", "#0a6fd0", "#f1f56b", "#19d3ff"],
      ["#060210", "#7a3bff", "#1b2fd0", "#ff7ad0", "#38a0ff"],
      ["#0a0402", "#ff7a1f", "#c2183f", "#ffe08a", "#ff3b6b"],
    ],
  },
  {
    id: "northern",
    about: "rippling curtains of northern lights over a starry sky",
    shader: "north",
    soft: true,
    words: "words-curtain",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#030b1a", "#2df5a0", "#19b8c9", "#8a4bff", "#d3ffe8"],
      ["#070518", "#ff5fa8", "#8a4bff", "#38c6ff", "#ffe0f2"],
      ["#02100f", "#b9f547", "#1fd18a", "#1c8fd6", "#f4ffd0"],
      ["#040818", "#38c6ff", "#3b5bff", "#b04bff", "#dff4ff"],
      ["#0d0410", "#ff7a4a", "#e02f7a", "#7a3bff", "#ffe6d0"],
      ["#021014", "#5cf5e0", "#1f9fe0", "#4b4bff", "#e0fffa"],
    ],
  },
  {
    id: "silk",
    about: "slow folds of rich colour, like fabric",
    shader: "silk",
    soft: true,
    words: "words-silk",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#3b0d5e", "#ff5c7a", "#ff9d5c", "#5b2bd9", "#1b0833"],
      ["#062a4f", "#19b3b1", "#5ce0c0", "#1b4fd6", "#04142b"],
      ["#4a0d24", "#ff6a3d", "#ffb84d", "#b3125a", "#230512"],
      ["#0c3b2a", "#3ecf7a", "#d3ea6a", "#0f7a8a", "#04190f"],
      ["#1a1250", "#6a7bff", "#ff9be0", "#3b1fa8", "#0b0726"],
      ["#4a2408", "#f0a63a", "#ffe09a", "#a8401f", "#1f0d03"],
    ],
  },
  {
    id: "glass",
    about: "two-thousands glass: glossy waves, green hills, bubbles",
    shader: "aero",
    flat: { look: "glass", variants: [0, 1] },
    words: "words-bubble",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#0b5fb8", "#35b6f2", "#8be36b", "#053a7a", "#ffffff"],
      ["#1f7fe0", "#9adcff", "#7ed13c", "#14561a", "#ffffff"],
      ["#0d7a86", "#35e0d0", "#b8ff6a", "#053038", "#ffffff"],
      ["#1c63b8", "#7fd0ff", "#c8f0ff", "#0a2a63", "#ffffff"],
      ["#5a2fc0", "#b48bff", "#ff9be0", "#2a1168", "#ffffff"],
      ["#c2402a", "#ff9a4a", "#ffe08a", "#6a1a35", "#ffffff"],
    ],
    upright: [1],
    wide: [3],
  },
  {
    id: "chrome",
    about: "melted metal with a pearly sheen, around the year 2000",
    shader: "chrome",
    words: "words-melt",
    ink: ["dark", "dark", "light", "dark", "dark", "dark"],
    colours: [
      ["#e9ecf7", "#a9b4e8", "#f3b8e4", "#b9f0ea", "#6d74a8"],
      ["#ffffff", "#c9c9d6", "#ff9ad0", "#ffd08a", "#55506e"],
      ["#f4f6ff", "#aab6dc", "#c8b0ff", "#8fe8ff", "#4a5078"],
      ["#f7f4f2", "#cfd6dd", "#ffd9b0", "#f2b9a0", "#5f6672"],
      ["#f6f7ff", "#ff9fe0", "#8fd8ff", "#fff08a", "#8a7fd0"],
      ["#ffffff", "#a8f0c8", "#8fc8ff", "#d8f7a0", "#4a6a78"],
    ],
  },
  {
    id: "pop",
    about: "nineties colour: squiggles, bursts, bold flat shapes",
    flat: { look: "pop" },
    words: "words-toss",
    ink: ["dark", "dark", "dark", "dark", "dark", "dark"],
    colours: [
      ["#ffd84a", "#ff4f8b", "#19b8b0", "#5b3df5", "#ff7a2f"],
      ["#ff8fb8", "#3f7bff", "#ffe14d", "#0fc79e", "#ff5b3a"],
      ["#7ce0d3", "#ffe14d", "#ff5a4a", "#8a5cf5", "#ff7ac0"],
      ["#8f7bff", "#b3a5ff", "#ff5fa8", "#ffe14d", "#35d0c0"],
      ["#fff3d6", "#ff5a4a", "#2fb8ff", "#ffd23f", "#7a5cff"],
      ["#a8ec5a", "#ff4f8b", "#ffd23f", "#3f7bff", "#ff7a2f"],
    ],
    wide: [2, 3],
  },
  {
    id: "checker",
    about: "nineties skate look: warped black and white checks on bright colour",
    shader: "check",
    words: "words-turn",
    ink: ["dark", "dark", "dark", "dark", "dark", "dark"],
    colours: [
      ["#b7f34a", "#1b1623", "#ffffff", "#7d8cf0", "#ff5b3e"],
      ["#8fd0ff", "#1b1440", "#ffffff", "#ff7ab8", "#ffe14d"],
      ["#ffb03a", "#1d1a2b", "#ffffff", "#4bd6b0", "#f24b8a"],
      ["#ff9ad5", "#2a1233", "#ffffff", "#ffe14d", "#ff6fb0"],
      ["#ffe14d", "#241a10", "#ffffff", "#ff6a3d", "#35b8e0"],
      ["#c9b3ff", "#1a1030", "#ffffff", "#b7f34a", "#ff7a4a"],
    ],
    wide: [3, 5],
  },
  {
    id: "atomic",
    about: "fifties diner: boomerangs, starbursts, atoms",
    flat: { look: "atomic" },
    words: "words-swing",
    ink: ["dark", "dark", "dark", "dark", "dark", "dark"],
    colours: [
      ["#f3e7cb", "#1f8a8a", "#e0563a", "#e5a823", "#2a2a2a"],
      ["#f8d9cf", "#2b7f79", "#f0b429", "#e2603a", "#2a2326"],
      ["#e9efe0", "#d8434e", "#f0b429", "#4a9a9a", "#26262b"],
      ["#f7dfa0", "#e0705a", "#3a8f8a", "#f2f0dc", "#2a2a2a"],
      ["#cfe8e0", "#d8434e", "#f0b429", "#2c6d8c", "#26262b"],
      ["#f6e3d8", "#e58a2a", "#3a7d6a", "#c74a5a", "#2f2430"],
    ],
    upright: [5],
    wide: [3],
  },
  {
    id: "groove",
    about: "seventies: warm rainbow bands and big flowers",
    shader: "groove",
    words: "words-roll",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#3a1410", "#d9481f", "#f08a24", "#f5c242", "#8c2b1a"],
      ["#14303a", "#e0642a", "#f2b03c", "#f3e0b0", "#1f7a78"],
      ["#2d1537", "#c23b6b", "#ef7a3c", "#f7c65a", "#6a2a78"],
      ["#3a2410", "#b8571f", "#e8a03a", "#f5dfa8", "#6f7a2a"],
      ["#4a1420", "#e0503a", "#f29a4a", "#f7dca0", "#a02a4a"],
      ["#17382c", "#f0903a", "#f6d06a", "#e0553a", "#fff0d0"],
    ],
    wide: [3],
  },
  {
    id: "minimal",
    about: "modern and minimal: white space, one glowing colour, thin lines",
    shader: "minimal",
    flat: { look: "lines", variants: [0] },
    words: "words-rise",
    ink: ["dark", "dark", "dark", "dark", "dark", "light"],
    colours: [
      ["#f4f3ee", "#ff4b2b", "#ffb199", "#1a1a1a", "#ffd0a0"],
      ["#f1f3f5", "#2a4bff", "#a9c0ff", "#1a1a1a", "#9a5bff"],
      ["#f5f2f4", "#0f9d6c", "#b5ecd2", "#1a1a1a", "#f0c23a"],
      ["#f6f1ea", "#ff6a3d", "#ffd0b8", "#1a1a1a", "#ff6a3d"],
      ["#f3f1f8", "#7a3bff", "#ffc2e0", "#1a1a1a", "#ff5fa0"],
      ["#0b0b0f", "#ff5a3d", "#ffb199", "#ffffff", "#6a7bff"],
    ],
  },
  {
    id: "neon",
    about: "eighties night: neon lines, striped sun, city lights",
    shader: "neon",
    words: "words-neon",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#12042e", "#ff3fa4", "#27e0ff", "#ffd34a", "#5a1fb0"],
      ["#040a2a", "#27e0ff", "#ff3fa4", "#b6ff5a", "#14309a"],
      ["#1a0326", "#ff5a3d", "#b04bff", "#ffd34a", "#7a1470"],
      ["#021a24", "#2affc6", "#ff4fd8", "#ffe14d", "#0a5a70"],
      ["#1c0838", "#ff5f8a", "#5ad1ff", "#ffc14a", "#3a1a8a"],
      ["#0a0420", "#b04bff", "#2affc6", "#ff7a4a", "#2a1a80"],
    ],
    upright: [0, 4],
    wide: [5],
  },
  {
    id: "deco",
    about: "twenties luxury: gold fans and frames on deep colours",
    shader: "deco",
    words: "words-title",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#0c1f2c", "#c99a3f", "#14505c", "#f5dfa0", "#12303f"],
      ["#12241c", "#c9a24a", "#7a2f2a", "#f7e6b0", "#1a3a2c"],
      ["#1c1420", "#d0a04a", "#6a2440", "#f7dfae", "#2c1e34"],
      ["#0e1426", "#c99a3f", "#27407a", "#f5dfa0", "#1a2646"],
      ["#241012", "#d2a24c", "#1f5a58", "#f8e4b4", "#3a181c"],
      ["#101010", "#c9a24a", "#1f5a4a", "#f7e6b0", "#242424"],
    ],
    framed: [3],
    wide: [2, 3, 5],
  },
  {
    id: "pixel",
    about: "eighties arcade: chunky pixels, blocks and little creatures",
    shader: "pixel",
    words: "words-blink",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#1f2a7a", "#6fb8ff", "#5ad15a", "#ffe14d", "#2a4a3a"],
      ["#14122a", "#ff5a5a", "#3fd0ff", "#ffd23f", "#7aff6a"],
      ["#08081c", "#7aff6a", "#ff5fd0", "#3fd0ff", "#ffd23f"],
      ["#0c1440", "#3f7bff", "#35e0c0", "#ffd23f", "#ff5a8a"],
      ["#241040", "#ff5a8a", "#ff9a3f", "#b04bff", "#3f7bff"],
      ["#101820", "#35e08a", "#d8ff4a", "#ff4f8b", "#ffb03a"],
    ],
    upright: [0],
  },
  {
    id: "paper",
    about: "layered cut paper, soft and handmade",
    shader: "paper",
    words: "words-settle",
    ink: ["dark", "dark", "dark", "dark", "dark", "dark"],
    colours: [
      ["#fff4e2", "#ffb35c", "#ff7a59", "#d9486a", "#6a3a7a"],
      ["#eafaf4", "#1f7a7a", "#35a58f", "#7fd0a8", "#0f4a5a"],
      ["#fdeef4", "#ff9ab8", "#ff6a8a", "#ffd07a", "#8a5ad0"],
      ["#fdf3dc", "#8fc6b0", "#2f7a78", "#ff9a5a", "#55a08e"],
      ["#eef2ff", "#7fa8ff", "#ffcf5a", "#ff8a6a", "#4a5fd0"],
      ["#e4f4ff", "#ffffff", "#ffc4d8", "#bfe0ff", "#7fa8d8"],
    ],
    upright: [3],
    wide: [1],
  },
  {
    id: "cinema",
    about: "old cinema: projector beam, red curtains, film strips, bulbs",
    shader: "cinema",
    words: "words-fade",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#0b0a10", "#ffb45a", "#7a1420", "#fff0cc", "#ff6a3d"],
      ["#14060a", "#e8a83a", "#b3182a", "#ffe9b0", "#ff6a3d"],
      ["#0e0c14", "#e8953a", "#c0304a", "#fff0d8", "#3a7a9a"],
      ["#16120e", "#c9a06a", "#7a1420", "#f7ead0", "#e8953a"],
      ["#120810", "#ff8a3a", "#ff3f6a", "#fff0cc", "#b03aff"],
      ["#1a0608", "#e8a83a", "#a81c30", "#fff2c0", "#ff6a3d"],
    ],
    upright: [1],
    framed: [5],
    wide: [5],
  },
  {
    id: "space",
    about: "planets, galaxies and starlight",
    shader: "space",
    words: "words-drift",
    ink: ["light", "light", "light", "light", "light", "light"],
    colours: [
      ["#05060f", "#ff9a5a", "#a8406a", "#ffe0a8", "#5ab0ff"],
      ["#04040e", "#5a7bff", "#ff7ad0", "#fff0d0", "#35e0c0"],
      ["#07040f", "#b03aff", "#ff5a7a", "#ffd08a", "#2a6aff"],
      ["#020814", "#1f5ac0", "#5ad8ff", "#ffd89a", "#c0705a"],
      ["#030610", "#7ad0ff", "#b48bff", "#ffb0d8", "#2a3aa0"],
      ["#080510", "#ff7a5a", "#5ad0c0", "#ffd88a", "#8a6aff"],
    ],
    upright: [3],
  },
];

/** A number from a piece of text, the same every time. */
const numberFrom = (text: string): number => [...text].reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0, 7);

export const styleById = (id: string | null | undefined): StoryStyle | null => STORY_STYLES.find((s) => s.id === id) ?? null;

/** A look for a story nobody chose one for: always the same for that story, and not one of the last few used. */
export function fallbackStyle(storyKey: string, recent: readonly string[] = []): StoryStyle {
  const free = STORY_STYLES.filter((s) => !recent.includes(s.id));
  const from = free.length > 0 ? free : STORY_STYLES;
  return from[numberFrom(storyKey) % from.length];
}
