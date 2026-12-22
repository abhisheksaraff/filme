// lib/domain/storyArt.ts
// The app's own simple stickers: a few bold shapes drawn here, so a story always has some that load at once.

const SHAPES = {
  crown: '<path d="M45 235V85l58 62 47-97 47 97 58-62v150z" fill="#ffc21a"/><rect x="45" y="215" width="210" height="28" rx="8" fill="#f09a0a"/><circle cx="45" cy="80" r="14" fill="#ffc21a"/><circle cx="150" cy="46" r="15" fill="#ffc21a"/><circle cx="255" cy="80" r="14" fill="#ffc21a"/>',
  heart: '<path d="M150 265C25 180 25 60 105 55c25 0 40 18 45 35 5-17 20-35 45-35 80 5 80 125-45 210z" fill="#ff4b4b"/><path d="M80 105c4-16 14-24 28-25" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="13" stroke-linecap="round"/>',
  star: '<path d="M150 25l38 80 88 12-64 61 16 87-78-42-78 42 16-87-64-61 88-12z" fill="#ff5d8f" stroke="#ff5d8f" stroke-width="14" stroke-linejoin="round"/>',
  lightning: '<path d="M180 20L62 168h72l-26 112 132-160h-78z" fill="#ffe14d" stroke="#ffe14d" stroke-width="10" stroke-linejoin="round"/>',
  smiley: '<circle cx="150" cy="150" r="122" fill="#ffd23f"/><circle cx="108" cy="122" r="15" fill="#2b2118"/><circle cx="192" cy="122" r="15" fill="#2b2118"/><path d="M88 176q62 66 124 0" fill="none" stroke="#2b2118" stroke-width="14" stroke-linecap="round"/>',
  popcorn: '<g fill="#fff1c4"><circle cx="88" cy="105" r="36"/><circle cx="150" cy="78" r="44"/><circle cx="212" cy="105" r="36"/><circle cx="122" cy="112" r="34"/><circle cx="180" cy="112" r="34"/></g><path d="M58 128h184l-24 150H82z" fill="#fff"/><path d="M58 128h38l10 150H82zM132 128h36l-4 150h-28zM204 128h38l-24 150h-24z" fill="#f0353b"/>',
  balloon: '<path d="M150 218c-60-12-88-60-88-104a88 88 0 01176 0c0 44-28 92-88 104z" fill="#4aa8ff"/><path d="M150 214l-14 20h28z" fill="#2f86db"/><path d="M150 234c-16 20 14 30 0 52" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M96 98c4-20 16-32 34-36" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="12" stroke-linecap="round"/>',
  rainbow: '<g fill="none" stroke-width="24"><path d="M38 215a112 112 0 01224 0" stroke="#ff5b5b"/><path d="M62 215a88 88 0 01176 0" stroke="#ffc93c"/><path d="M86 215a64 64 0 01128 0" stroke="#3ecf8e"/><path d="M110 215a40 40 0 0180 0" stroke="#4aa8ff"/></g><g fill="#fff"><circle cx="48" cy="222" r="26"/><circle cx="82" cy="226" r="30"/><circle cx="218" cy="226" r="30"/><circle cx="252" cy="222" r="26"/></g>',
  sunglasses: '<path d="M30 105h240" stroke="#1d1d24" stroke-width="20" stroke-linecap="round"/><path d="M36 105h102c4 60-14 92-52 92s-54-36-50-92zM162 105h102c4 56-12 92-50 92s-56-32-52-92z" fill="#1d1d24"/><path d="M60 124l34 46M186 124l34 46" stroke="#8fd3ff" stroke-width="12" stroke-linecap="round"/>',
  rocket: '<path d="M150 20c52 42 62 110 44 180h-88c-18-70-8-138 44-180z" fill="#f4f4fa"/><path d="M150 20c24 20 39 45 47 72h-94c8-27 23-52 47-72z" fill="#ff4b4b"/><circle cx="150" cy="125" r="22" fill="#4aa8ff"/><path d="M104 150l-40 62 46-10zM196 150l40 62-46-10z" fill="#ff4b4b"/><path d="M122 206h56l-28 74z" fill="#ffc21a"/>',
} as const;

export type ArtName = keyof typeof SHAPES;

export const ART_NAMES = Object.keys(SHAPES) as ArtName[];

export const isArt = (name: string): name is ArtName => Object.hasOwn(SHAPES, name);

/** The sticker as a picture address, for the page and for saved pictures alike. */
export const artUrl = (name: ArtName): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">${SHAPES[name]}</svg>`)}`;
