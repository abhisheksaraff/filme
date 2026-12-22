// lib/stickerPicture.ts
// Tells whether a picture can be a sticker. Some free libraries send PNGs whose see-through part is painted as a white and
// pale grey checkerboard; that pattern is cleared here, on the device, so only the shape is left.

export type StickerKind =
  /** Truly see-through round its edges. */
  | "cutout"
  /** Has a painted checkerboard that clears to a clean shape. */
  | "painted"
  | "unusable"
  /** Could not be loaded this time, which says nothing about the picture. */
  | "failed";

/** Pictures are worked on at this size: sharp enough for a sticker, quick enough for a phone. */
const WORK_SIZE = 560;

function load(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** 0 for a pixel that is part of a shape, 1 for the checkerboard's white and 2 for its grey (between the two counts as white). */
function toneAt(data: Uint8ClampedArray, i: number): 0 | 1 | 2 {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const low = Math.min(r, g, b);
  if (low < 226 || Math.max(r, g, b) - low > 9) return 0;
  return low < 246 ? 2 : 1;
}

/** Whether the edges are the painted checkerboard: nearly all pale, with plenty of both its tones. */
export function hasPaintedEdges({ data, width, height }: Pixels): boolean {
  const count = [0, 0, 0];
  const look = (x: number, y: number) => count[toneAt(data, (y * width + x) * 4)]++;
  for (let x = 0; x < width; x++) { look(x, 0); look(x, height - 1); }
  for (let y = 0; y < height; y++) { look(0, y); look(width - 1, y); }
  const all = count[0] + count[1] + count[2];
  return count[0] / all < 0.12 && count[1] / all > 0.2 && count[2] / all > 0.2;
}

/**
 * Clears the checkerboard in place and says how much of the picture is left, from 0 to 1. Only areas joined to the edge go,
 * and enclosed ones that hold both tones (the hole in a ring), so a plain white part inside a shape stays.
 */
export function clearPainted({ data, width, height }: Pixels): number {
  const total = width * height;
  const seen = new Uint8Array(total);
  const cleared = new Uint8Array(total);
  const stack: number[] = [];
  for (let start = 0; start < total; start++) {
    if (seen[start] || toneAt(data, start * 4) === 0) continue;
    const area: number[] = [];
    const tones = [0, 0, 0];
    let edge = false;
    seen[start] = 1;
    stack.push(start);
    while (stack.length > 0) {
      const at = stack.pop() as number;
      area.push(at);
      tones[toneAt(data, at * 4)]++;
      const x = at % width, y = (at - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge = true;
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, y > 0 ? at - width : -1, y < height - 1 ? at + width : -1]) {
        if (next < 0 || seen[next] || toneAt(data, next * 4) === 0) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    const both = area.length > 150 && tones[1] / area.length > 0.25 && tones[2] / area.length > 0.25;
    if (edge || both) for (const at of area) cleared[at] = 1;
  }

  let left = 0;
  for (let at = 0; at < total; at++) {
    if (cleared[at]) {
      data[at * 4 + 3] = 0;
      continue;
    }
    left++;
    // The outline was blended with the pale background, so it is softened, and more so where it is still pale.
    const x = at % width;
    const beside = (x > 0 && cleared[at - 1]) || (x < width - 1 && cleared[at + 1]) || cleared[at - width] || cleared[at + width];
    if (beside) data[at * 4 + 3] = Math.min(data[at * 4], data[at * 4 + 1], data[at * 4 + 2]) > 170 ? 60 : 190;
  }
  return left / total;
}

function draw(img: HTMLImageElement, size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; pixels: ImageData } | null {
  try {
    const scale = Math.min(1, size / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, ctx, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height) };
  } catch {
    // The picture's server did not allow reading it.
    return null;
  }
}

/** True when the picture has see-through corners and edges and something solid in it. */
function isSeeThrough({ data, width, height }: Pixels): boolean {
  const right = width - 1, bottom = height - 1, midX = width >> 1, midY = height >> 1;
  const probes = [[0, 0], [right, 0], [0, bottom], [right, bottom], [midX, 0], [midX, bottom], [0, midY], [right, midY]];
  if (probes.filter(([x, y]) => data[(y * width + x) * 4 + 3] < 20).length < 7) return false;
  let solid = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 200) solid++;
  return solid > width * height * 0.1;
}

export async function stickerKind(url: string): Promise<StickerKind> {
  const img = await load(url);
  if (!img) return "failed";
  if (img.width < 120 || img.height < 120) return "unusable";
  const drawn = draw(img, WORK_SIZE);
  if (!drawn) return "unusable";
  if (isSeeThrough(drawn.pixels)) return "cutout";
  if (!hasPaintedEdges(drawn.pixels)) return "unusable";
  const left = clearPainted(drawn.pixels);
  // Almost nothing left means a pale shape went with the background; almost everything means it was not a background.
  return left > 0.05 && left < 0.85 ? "painted" : "unusable";
}

const clean = new Map<string, string>();

/** The address of a copy with its painted background cleared, made once per visit; null when it cannot be made. */
export async function clearedPicture(url: string): Promise<string | null> {
  const made = clean.get(url);
  if (made) return made;
  const img = await load(url);
  const drawn = img ? draw(img, WORK_SIZE) : null;
  if (!drawn) return null;
  clearPainted(drawn.pixels);
  drawn.ctx.putImageData(drawn.pixels, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => drawn.canvas.toBlob(resolve, "image/png"));
  if (!blob) return null;
  const address = URL.createObjectURL(blob);
  clean.set(url, address);
  return address;
}
