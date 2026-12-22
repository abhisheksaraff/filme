// lib/story/savePicture.ts
// Draws a story screen as a picture to keep: the same background, pictures, extras and words, laid out as on the phone.
import { settled } from "@/components/StoryPictures";
import { keySize } from "@/components/StoryWords";
import { services } from "@/lib/services";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import type { Extra } from "@/lib/story/extras";
import { arrange, type Item, type Scene } from "@/lib/story/layout";
import type { StoryPage } from "@/lib/story/pages";
import { StoryRenderer } from "@/lib/story/scene";

const WIDTH = 1080, HEIGHT = 1920;
/** Dots per hundredth of the phone's width, on a stage 216.4 of those tall. */
const UNIT = HEIGHT / 216.4;
const LEFT = (WIDTH - 100 * UNIT) / 2;

/** Loads a picture that may be drawn; null when it cannot be had. */
async function pictureAt(address: string): Promise<HTMLImageElement | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = address;
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

export async function savePicture({ page, scene, extras, person, time, name, font }: {
  page: StoryPage;
  scene: Scene;
  extras: Extra[];
  person?: { photo: string | null; name: string };
  /** The moment of the background to keep. */
  time: number;
  /** The file's name. */
  name: string;
  /** The serif and plain typefaces the words are set in. */
  font: { serif: string; plain: string };
}): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const renderer = new StoryRenderer(document.createElement("canvas"), document.createElement("canvas"));
  renderer.draw(scene.view, time, WIDTH, HEIGHT, 1);
  renderer.copyTo(ctx, WIDTH, HEIGHT);
  renderer.close();

  /** Draws a picture round its centre, tilted, filling its shape, with a soft shadow. */
  const place = (img: HTMLImageElement, x: number, y: number, w: number, h: number, rot: number, { round = false, print = false, plain = false } = {}) => {
    ctx.save();
    ctx.translate(LEFT + x * UNIT, y * UNIT);
    ctx.rotate((rot * Math.PI) / 180);
    const W = w * UNIT, H = h * UNIT;
    ctx.shadowColor = "rgba(0,0,0,0.38)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    if (plain) {
      ctx.drawImage(img, -W / 2, -H / 2, W, H);
      ctx.restore();
      return;
    }
    ctx.beginPath();
    if (round) ctx.arc(0, 0, W / 2, 0, Math.PI * 2);
    else ctx.roundRect(-W / 2, -H / 2, W, H, print ? 0 : 2.6 * UNIT);
    ctx.fillStyle = "#ffffff";
    if (print) ctx.fillRect(-W / 2 - 12, -H / 2 - 12, W + 24, H + 54);
    else ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.clip();
    const cover = Math.max(W / img.width, H / img.height);
    ctx.drawImage(img, -(img.width * cover) / 2, -H / 2 - (img.height * cover - H) * 0.25, img.width * cover, img.height * cover);
    ctx.restore();
  };

  const shown = scene.pictures.map((p) => ({ url: tmdbImageUrl(p.posterPath, "w342"), title: p.title }));
  /** A dark tile with words, for a title without a poster and for how many more there are. */
  const label = (item: Item) => {
    ctx.save();
    ctx.translate(LEFT + item.x * UNIT, item.y * UNIT);
    ctx.rotate((item.rot * Math.PI) / 180);
    const W = item.w * UNIT, H = item.h * UNIT;
    ctx.beginPath();
    if (item.round) ctx.arc(0, 0, W / 2, 0, Math.PI * 2);
    else ctx.roundRect(-W / 2, -H / 2, W, H, 2.6 * UNIT);
    ctx.fillStyle = "#1c1b20";
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `400 ${(item.more || item.main ? 0.32 : 0.13) * W}px ${font.serif}`;
    ctx.fillText(item.more ? `+${item.more}` : item.text, 0, 0, W * 0.9);
    ctx.restore();
  };
  if (scene.layout === "wall" || scene.layout === "side") {
    const wall = scene.layout === "wall";
    const pictures = (await Promise.all(shown.flatMap((p) => p.url ?? []).slice(0, 12).map(pictureAt))).filter((p) => p !== null);
    if (pictures.length > 0) {
      ctx.save();
      const turn = ((wall ? -10 : 5) * Math.PI) / 180;
      const cx = LEFT + (wall ? 50 : 85) * UNIT, cy = 108.2 * UNIT;
      ctx.translate(cx, cy);
      ctx.rotate(turn);
      ctx.translate(-cx, -cy);
      if (wall) for (const [r, y] of [6, 60, 164, 218].entries()) for (let k = 0; k < 6; k++) place(pictures[(k + r * 3) % pictures.length], -42 + k * 37 + (r % 2) * 12, y - 3, 34, 51, 0);
      else for (let k = 0; k < 5; k++) place(pictures[k % pictures.length], 85, -8 + k * 60, 38, scene.kind === "bubbles" ? 38 : 57, 0, { round: scene.kind === "bubbles" });
      ctx.restore();
    }
  } else {
    // A map, tickets or a panel cannot be copied into a picture, so posters stand in for them.
    const stand: Scene = scene.kind === "map" || scene.kind === "panel" || scene.kind === "tickets" ? { ...scene, kind: "cards" } : scene;
    const items = settled(arrange(stand, shown, person), extras, stand).sort((a, b) => a.z - b.z);
    for (const item of items) {
      const img = item.src ? await pictureAt(item.src) : null;
      if (img) place(img, item.x, item.y, item.w, item.h, item.rot, { round: item.round });
      else if (item.more || item.text) label(item);
    }
  }

  for (const extra of extras) {
    const { x, y, size, rot } = extra.slot;
    if (extra.kind === "picture") {
      const img = await pictureAt(extra.url);
      if (img) place(img, x, y, size, (img.height / img.width) * size, rot, { plain: true });
    } else if (extra.kind === "memory") {
      // The file itself is fetched through the server, since the store's links can be shown but not copied into a picture.
      const file = await services.images.file(extra.memory.id);
      if (!file.ok) continue;
      const address = URL.createObjectURL(file.value);
      const img = await pictureAt(address);
      URL.revokeObjectURL(address);
      if (img) place(img, x, y, size, extra.memory.kind === "photo" ? size * 1.25 : (img.height / img.width) * size, rot, extra.memory.kind === "photo" ? { print: true } : { plain: true });
    }
  }

  // The words, measured first so they can be centred between the pictures.
  const side = scene.layout === "side";
  const wide = (side ? 52 : 86) * UNIT;
  const { before, key, after } = page.words;
  const blocks = [
    { text: before, size: key ? 5.2 : 7.4, lead: key ? 1.35 : 1.25, font: font.serif, gap: 0, fade: 1 },
    { text: key, size: key ? keySize(key, scene.layout) : 0, lead: 1.16, font: font.serif, gap: 0, fade: 1 },
    { text: after, size: 5.2, lead: 1.35, font: font.serif, gap: 0, fade: 1 },
    { text: page.small ?? "", size: 3.9, lead: 1.4, font: font.plain, gap: 2.4, fade: 0.85 },
  ].filter((b) => b.text).map((b) => {
    ctx.font = `400 ${b.size * UNIT}px ${b.font}`;
    const lines: string[] = [];
    for (const word of b.text.split(/\s+/)) {
      const longer = lines.length > 0 ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length > 0 && ctx.measureText(longer).width <= wide) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return { ...b, lines, tall: (lines.length * b.size * b.lead + b.gap) * UNIT };
  });
  const tall = blocks.reduce((sum, b) => sum + b.tall, 0);
  let y = scene.layout === "low" ? 0.6 * HEIGHT : scene.layout === "high" ? 0.18 * HEIGHT : (HEIGHT - tall) / 2;
  const ink = scene.view.style.ink[scene.view.variant] === "light" ? "#ffffff" : "#17131c";
  ctx.textAlign = side ? "left" : "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  const x = side ? LEFT + 7 * UNIT : WIDTH / 2;
  for (const b of blocks) {
    ctx.font = `400 ${b.size * UNIT}px ${b.font}`;
    ctx.globalAlpha = b.fade;
    y += b.gap * UNIT;
    for (const line of b.lines) {
      ctx.fillText(line, x, y + (b.size * b.lead * UNIT) / 2);
      y += b.size * b.lead * UNIT;
    }
  }
  ctx.globalAlpha = 0.5;
  ctx.textAlign = "center";
  ctx.font = `400 36px ${font.plain}`;
  ctx.fillText("filmè", WIDTH / 2, HEIGHT - 60);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
