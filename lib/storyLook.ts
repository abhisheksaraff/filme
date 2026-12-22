// lib/storyLook.ts
// A story's look: everything about it that is chosen rather than counted (its background style and order, wording, stickers, music
// and fun fact). It is kept on this device and in the database, and the database's copy wins, so every device shows the same
// story. Without a connection the device's own copy is used.
import { clearStored, readStored, writeStored } from "@/lib/persistentCache";
import type { StoryTheme } from "@/lib/ports/ai";
import type { SavedMedia, StoryLook } from "@/lib/ports/storyLooks";
import type { Result } from "@/lib/ports/result";
import { services } from "@/lib/services";
import { devLog } from "@/lib/devLog";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Goes up when what is saved changes shape or an older look should not be used again. */
const VERSION = 6;
/** The database is not waited for longer than this. */
const GIVE_UP_MS = 5000;

const KEEP_MS = { style: 400 * DAY_MS, theme: 90 * DAY_MS, media: 30 * DAY_MS, seed: 400 * DAY_MS, fact: 400 * DAY_MS };
type Part = keyof typeof KEEP_MS;
const keyOf = (part: Part, storyKey: string) => `story-${part}${part === "seed" ? "" : VERSION}:${storyKey}`;

const readPart = <K extends Part>(part: K, storyKey: string) => (readStored<StoryLook[K]>(keyOf(part, storyKey), KEEP_MS[part]) ?? null) as StoryLook[K] | null;
const writePart = <K extends Part>(part: K, storyKey: string, value: StoryLook[K]) => writeStored(keyOf(part, storyKey), value);
const clearLook = (storyKey: string) => (Object.keys(KEEP_MS) as Part[]).forEach((part) => clearStored(keyOf(part, storyKey)));

const newSeed = () => 1 + Math.floor(Math.random() * 1_000_000_000);

/** The story's own random number on this device, made the first time. */
export function seedOf(storyKey: string): number {
  const kept = readPart("seed", storyKey);
  if (kept) return kept;
  const made = newSeed();
  writePart("seed", storyKey, made);
  return made;
}

const inTime = <T>(work: Promise<Result<T>>): Promise<T | null> =>
  Promise.race([work.then((res) => (res.ok ? res.value : null), () => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), GIVE_UP_MS))]);

const partsOf = (storyKey: string) => storyKey.split(":") as [string, string];

/** The story's look as every device has it, saved here too. Called before anything about a story is made. */
export async function openLook(storyKey: string): Promise<StoryLook> {
  const mine: StoryLook = { seed: seedOf(storyKey), style: readPart("style", storyKey), theme: readPart("theme", storyKey), media: readPart("media", storyKey), fact: readPart("fact", storyKey) };
  const [kind, period] = partsOf(storyKey);
  const shared = await inTime(services.storyLooks.open(kind, period, VERSION, mine));
  if (!shared) {
    devLog("storySync", `${storyKey}: the shared story could not be read, so this device's own is used`);
    return mine;
  }
  const has = (look: StoryLook) => (["style", "theme", "media", "fact"] as const).filter((part) => look[part]).join(", ") || "nothing yet";
  devLog("storySync", `${storyKey}: ${shared.seed === mine.seed ? "this device already had the shared story" : "took the shared story, made on another device"}`, { shared: has(shared), here: has(mine) });
  // Made again on another device: nothing of the old look is kept.
  if (shared.seed !== mine.seed) {
    clearLook(storyKey);
    writePart("seed", storyKey, shared.seed);
  }
  if (shared.style) writePart("style", storyKey, shared.style);
  if (shared.theme) writePart("theme", storyKey, shared.theme);
  if (shared.media) writePart("media", storyKey, shared.media);
  if (shared.fact) writePart("fact", storyKey, shared.fact);
  // What was made here while there was no connection is passed on.
  return shared.seed === mine.seed ? { ...shared, ...(await passOn(storyKey, mine, shared)) } : shared;
}

async function passOn(storyKey: string, mine: StoryLook, shared: StoryLook): Promise<Partial<StoryLook>> {
  const out: Partial<StoryLook> = {};
  if (!shared.style && mine.style) out.style = await keepPart(storyKey, "style", mine.style);
  if (!shared.theme && mine.theme) out.theme = await keepPart(storyKey, "theme", mine.theme);
  if (!shared.media && mine.media) out.media = await keepPart(storyKey, "media", mine.media);
  if (!shared.fact && mine.fact) out.fact = await keepPart(storyKey, "fact", mine.fact);
  return out;
}

/** Saves a part of the look here and for the other devices. Answers with the one to use: another device's, when it was first. */
async function keepPart<K extends "style" | "theme" | "media" | "fact">(storyKey: string, part: K, value: NonNullable<StoryLook[K]>, replace = false): Promise<NonNullable<StoryLook[K]>> {
  const seed = seedOf(storyKey);
  const [kind, period] = partsOf(storyKey);
  const shared = await inTime(services.storyLooks.fill(kind, period, seed, part, value, replace));
  const settled = (shared && shared.seed === seed ? shared[part] : null) ?? value;
  devLog("storySync", `${storyKey}: ${part} ${!shared ? "kept on this device only, as it could not be shared" : shared.seed !== seed ? "not shared, as the story was made again meanwhile" : JSON.stringify(shared[part]) === JSON.stringify(value) ? "shared" : "taken from another device, which was first"}`);
  // The story may have been made again while this was being found.
  if (seedOf(storyKey) === seed) writePart(part, storyKey, settled);
  return settled;
}

export const keptStyle = (storyKey: string): string | null => readPart("style", storyKey);
export const keepStyle = (storyKey: string, style: string) => keepPart(storyKey, "style", style);

export const keptTheme = (storyKey: string): StoryTheme | null => readPart("theme", storyKey);
export const keepTheme = (storyKey: string, theme: StoryTheme) => keepPart(storyKey, "theme", theme);

export const keptMedia = (storyKey: string): SavedMedia | null => readPart("media", storyKey);
/** `replace` when an earlier search had found only some of it. */
export const keepMedia = (storyKey: string, media: SavedMedia, replace: boolean) => keepPart(storyKey, "media", media, replace);

/** `replace` when the fact it had no longer fits what was watched. */
export const keepFact = (storyKey: string, fact: string, replace: boolean) => keepPart(storyKey, "fact", fact, replace);

/** Throws away a story's look on every device, so it is made again. */
export async function restartLook(storyKey: string): Promise<void> {
  clearLook(storyKey);
  const seed = seedOf(storyKey);
  const [kind, period] = partsOf(storyKey);
  const done = await inTime(services.storyLooks.restart(kind, period, VERSION, seed).then((res) => (res.ok ? { ok: true as const, value: true } : res)));
  devLog("storySync", `${storyKey}: made again${done ? " for every device" : " on this device only, as the others could not be told"}`);
}
