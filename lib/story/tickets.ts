// lib/story/tickets.ts
// Fits tickets of any shape together. Yours may be upright, wide or square, so they are laid in rows of one height each, like photos
// in an album, and the way of dividing them into rows that shows them biggest is used.

/** A ticket's height divided by its width when nothing better is known: a wide paper stub. */
export const WIDE_STUB = 0.43;

export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The room there is, in hundredths of the phone's width. */
const WIDTH = 91, HEIGHT = 82, GAP = 2;
/** The biggest one ticket gets. */
const MOST_WIDE = 72, MOST_TALL = 72;

/** Each ticket's centre, measured from the middle of the picture part, and its size; `ratios` are heights divided by widths. */
export function packTickets(ratios: number[]): Spot[] {
  const n = ratios.length;
  if (n === 0) return [];
  // Upright ones sit with upright ones, so each row is even.
  const order = ratios.map((ratio, i) => ({ i, wide: 1 / Math.min(4, Math.max(0.2, ratio)) })).sort((a, b) => a.wide - b.wide || a.i - b.i);
  let best: { score: number; spots: Spot[] } = { score: -1, spots: [] };
  // Every way of cutting the line into rows; with ten tickets at most there are 512.
  for (let cuts = 0; cuts < 1 << (n - 1); cuts++) {
    const rows: (typeof order)[] = [[]];
    order.forEach((t, k) => {
      rows[rows.length - 1].push(t);
      if (k < n - 1 && cuts & (1 << k)) rows.push([]);
    });
    const tall = rows.map((row) => Math.min(MOST_TALL, MOST_WIDE / Math.max(...row.map((t) => t.wide)), (WIDTH - GAP * (row.length - 1)) / row.reduce((sum, t) => sum + t.wide, 0)));
    const fit = Math.min(1, (HEIGHT - GAP * (rows.length - 1)) / tall.reduce((sum, h) => sum + h, 0));
    const heights = tall.map((h) => h * fit);
    const areas = rows.flatMap((row, r) => row.map((t) => heights[r] ** 2 * t.wide));
    // Big overall, and none of them tiny.
    const score = areas.reduce((sum, a) => sum + a, 0) + Math.min(...areas) * n * 1.5;
    if (score <= best.score) continue;
    const spots: Spot[] = [];
    let y = -(heights.reduce((sum, h) => sum + h, 0) + GAP * (rows.length - 1)) / 2;
    rows.forEach((row, r) => {
      const h = heights[r];
      let x = -(row.reduce((sum, t) => sum + t.wide * h, 0) + GAP * (row.length - 1)) / 2;
      for (const t of row) {
        const w = t.wide * h;
        spots[t.i] = { x: x + w / 2, y: y + h / 2, w, h };
        x += w + GAP;
      }
      y += h + GAP;
    });
    best = { score, spots };
  }
  return best.spots;
}

/** The size of a single stub lying in a corner: about the same amount of paper whatever its shape. */
export function cornerSize(ratio: number): { w: number; h: number } {
  const w = Math.min(36, Math.sqrt(560 / ratio), 33 / ratio);
  return { w, h: w * ratio };
}
