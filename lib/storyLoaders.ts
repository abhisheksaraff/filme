// lib/storyLoaders.ts
// Everything a story needs before it can open: the AI's theme, the sticker pictures and the music. The story page asks for
// these when opened, and Home asks ahead of time for the stories it shows, so they are usually ready by the first tap.
import { CHRISTMAS_MUSIC, moodFor, type Mood } from "@/lib/domain/storyMood";
import { ART_NAMES, isArt } from "@/lib/domain/storyArt";
import { FESTIVE_CHANCE, freshness, isDowner, isHolidaySong, LIVELY_STYLES, orderedByChance, pickWeighted, songChance } from "@/lib/domain/storyMusic";
import { STORY_STYLES, styleById, type StoryStyle } from "@/lib/domain/storyStyles";
import { storyFacts, storyTitle, type Slide, type StoryKind } from "@/lib/domain/stories";
import { readStored, writeStored } from "@/lib/persistentCache";
import type { StoryTheme, StoryThemeInput } from "@/lib/ports/ai";
import type { MediaPicture, MediaTrack } from "@/lib/ports/media";
import { fail, type Result } from "@/lib/ports/result";
import type { StatRow } from "@/lib/domain/stats";
import { clearedPicture, stickerKind } from "@/lib/stickerPicture";
import { seeded } from "@/lib/story/flat";
import { keepMedia, keepStyle, keepTheme, keptMedia, keptStyle, keptTheme, openLook, seedOf } from "@/lib/storyLook";
import { loadStorySlides } from "@/lib/storySlides";
import { keptTracks, saveFirstTrack } from "@/lib/storyAudio";
import { readCachedMoving } from "@/lib/theme";
import { services } from "@/lib/services";
import { devLog, logging } from "@/lib/devLog";

export interface StoryMediaFound {
  stickers: MediaPicture[];
  tracks: MediaTrack[];
}

/** With no reply by then the story opens without the AI; a late answer is still kept for the next time. */
const GIVE_UP_MS = 30_000;
/** How long it is remembered which of a story's songs plays next. */
const SONG_KEEP_MS = 90 * 24 * 60 * 60 * 1000;
/** Stories saved without stickers look for them again, but not more than once a day. */
const RETRY_MS = 24 * 60 * 60 * 1000;
/** The styles and songs heard in the last few stories, so they come up less often. */
const RECENT_MUSIC = { key: "filme-story-music3", max: 12 };
const RECENT_SONGS = { key: "filme-story-songs", max: 12 };
/** How much likelier a style is when the AI thinks it suits the story. */
const SUITS = 4;
/** What the last few stories used, so the next one is told to pick something else. */
const RECENT_PICTURES = { key: "filme-story-pictures", max: 24 };
const RECENT_STYLES = { key: "filme-story-styles", max: 5 };
// Enough picture searches for plenty of stickers, well inside the app's registered Openverse limits.
const WANT_STICKERS = 16;
const MAX_SEARCHES = 10;
/** All of this many top results for each search are checked, and up to KEEP_EACH kept, picked at random, so no one thing fills a story. */
const POOL = 8;
const KEEP_EACH = 2;
const WANT_TRACKS = 4;
const MAX_MUSIC_SEARCHES = 7;

/** True for a title in a script other than Latin (Bengali, Hindi, Chinese…), which a story would not expect. */
const otherScript = (text: string) => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text);

/**
 * Pictures that loaded and cannot be stickers, remembered for a month so they are not checked again. One that only failed to
 * load is not among them.
 */
const REJECTED_KEY = "story-rejected-pictures2";
const REJECTED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const REJECTED_MAX = 500;
const rejected = (): Set<string> => new Set(readStored<string[]>(REJECTED_KEY, REJECTED_KEEP_MS) ?? []);
function reject(urls: string[]): void {
  if (urls.length === 0) return;
  writeStored(REJECTED_KEY, [...new Set([...(readStored<string[]>(REJECTED_KEY, REJECTED_KEEP_MS) ?? []), ...urls])].slice(-REJECTED_MAX));
}

/** A story's own chances, a different run for each purpose, so every device that has to search for itself picks alike. */
const chancesOf = (storyKey: string, purpose: number) => seeded(seedOf(storyKey) + purpose);

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** What the last few stories used, newest first. */
function recent({ key, max }: { key: string; max: number }): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, max) : [];
  } catch {
    return [];
  }
}

function rememberRecent(kind: { key: string; max: number }, used: string[]): void {
  try {
    localStorage.setItem(kind.key, JSON.stringify([...new Set([...used, ...recent(kind)])].slice(0, kind.max)));
  } catch {
    // Not remembered; the next story just may not be told to avoid it.
  }
}

/** What the app tells the AI apart from what recent stories used, which is added when it is asked. */
export type StoryInput = Omit<StoryThemeInput, "musicStyles" | "recentPictures" | "styles" | "recentStyles">;

/** The most common values first, each once. */
function mostCommon(values: (string | null | undefined)[], max: number): string[] {
  const counts = new Map<string, number>();
  for (const v of values) if (v && v.trim()) counts.set(v.trim(), (counts.get(v.trim()) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, max);
}

/** What the AI is told about a story, from the viewings in it: the titles, their genres, decades and languages, the places and formats, the festival and the season. */
export function storyThemeInput(rows: StatRow[], slides: Slide[], mood: Mood, kind: StoryKind, period: string): StoryInput {
  const ids = new Set(slides.flatMap((s) => s.sessionIds ?? []));
  const these = rows.filter((row) => ids.has(row.id));
  return {
    label: storyTitle(kind, period),
    facts: storyFacts(rows, kind, period, slides),
    remarkOn: slides.flatMap((s) => (s.topic ? [s.topic] : [])),
    stickers: [...ART_NAMES, ...mood.stickers],
    titles: mostCommon(these.map((row) => row.title), 25),
    genres: mostCommon(these.flatMap((row) => row.genres), 8),
    decades: mostCommon(these.map((row) => (row.releaseYear ? `${Math.floor(row.releaseYear / 10) * 10}s` : null)), 8),
    languages: mostCommon(these.map((row) => row.language), 6),
    places: mostCommon(these.map((row) => row.venue), 8),
    formats: mostCommon(these.flatMap((row) => [row.format, ...row.addons]), 6),
    festival: mood.holiday?.name ?? null,
    season: mood.season,
  };
}

/** Small words that only make a search miss. */
const FILLER = new Set(["a", "an", "and", "the", "of", "with", "in", "on", "for", "to", "or", "music", "song", "songs", "soundtrack", "track", "style"]);
const words = (term: string) => term.trim().toLowerCase().split(/\s+/).filter((w) => w && !FILLER.has(w));

/** Two lists taken in turn, so the few searches always include some of each. */
function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

/** A search the library can match: small words dropped, at most three words. */
const shortSearch = (term: string) => words(term).slice(0, 3).join(" ");

/**
 * Home gets the next story ready while the story page may ask for the same one, so a request already on its way is shared
 * rather than sent twice: one AI request and one set of searches per story.
 */
const asking = new Map<string, Promise<unknown>>();
function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const going = asking.get(key) as Promise<T> | undefined;
  if (going) return going;
  const started = run().finally(() => asking.delete(key));
  asking.set(key, started);
  return started;
}

/** The story's theme: the saved one when there is one, otherwise asked of the AI (and saved). */
export function loadStoryTheme(storyKey: string, input: StoryInput): Promise<Result<StoryTheme>> {
  return once(`theme:${storyKey}`, () => askTheme(storyKey, input));
}

async function askTheme(storyKey: string, input: StoryInput): Promise<Result<StoryTheme>> {
  const kept = keptTheme(storyKey);
  if (kept) {
    devLog("storyAi", `${storyKey}: using the theme saved before (refresh the story to ask again)`, kept);
    return { ok: true, value: kept };
  }
  const asked = { ...input, musicStyles: [...LIVELY_STYLES], recentPictures: recent(RECENT_PICTURES), styles: STORY_STYLES.map((s) => `${s.id}: ${s.about}`), recentStyles: recent(RECENT_STYLES) };
  // What the AI is sent and what it answers, for looking into a story's stickers and music.
  devLog("storyAi", `${storyKey}: asking the AI`, asked);
  const answer = services.ai.storyTheme(asked).then(async (res) => {
    if (!res.ok) {
      devLog("storyAi", `${storyKey}: the AI did not answer: ${res.error}`);
      return res;
    }
    devLog("storyAi", `${storyKey}: the AI answered`, res.value);
    // An answer without asides came from a server not yet updated; it is used but asked for again next time.
    const theme = res.value.remarks ? await keepTheme(storyKey, res.value) : res.value;
    rememberRecent(RECENT_PICTURES, theme.pictures.map((p) => p.word));
    return { ok: true as const, value: theme };
  });
  return Promise.race([answer, new Promise<Result<never>>((resolve) => setTimeout(() => resolve(fail("The AI took too long to answer.")), GIVE_UP_MS))]);
}

/** What a story uses when the AI cannot be reached: its own sentences, the app's own stickers and lively music. */
export const themeWithoutAi = (): StoryTheme => ({ lines: {}, picks: {}, pictures: [], music: [], style: null });

/**
 * The background style of a story: the one it already has, on any device, or a new one, which it then keeps until it is made again.
 * A new one is the AI's choice unless another recent story had it, so making a story again changes it.
 */
export async function storyStyle(storyKey: string, theme: StoryTheme): Promise<StoryStyle> {
  const own = styleById(keptStyle(storyKey));
  if (own) {
    // It may have been picked on another device; noted here too, so making the story again does not pick it.
    rememberRecent(RECENT_STYLES, [own.id]);
    return own;
  }
  const used = recent(RECENT_STYLES);
  const others = shuffled(STORY_STYLES.filter((s) => !used.includes(s.id)), chancesOf(storyKey, 5));
  const wanted = styleById(theme.style);
  const picked = wanted && !used.includes(wanted.id) ? wanted : others[0];
  const settled = styleById(await keepStyle(storyKey, picked.id)) ?? picked;
  devLog("storyPictures", `${storyKey}: background style ${settled.id}`, { aiWanted: theme.style ?? "none", usedLately: used });
  rememberRecent(RECENT_STYLES, [settled.id]);
  return settled;
}

/** Up to two stickers for one search, picked at random from its top results. */
async function stickersNamed(query: string, festival: boolean, random: () => number): Promise<MediaPicture[]> {
  const skip = rejected();
  // Pictures labelled in another script are skipped unless the story is for a festival, where they may well belong (rangoli at Diwali).
  const pool = shuffled((await services.media.pictures(query)).slice(0, POOL).filter((c) => !skip.has(c.url) && (festival || !otherScript(c.credit.title))), random);
  const kinds = await Promise.all(pool.map((c) => stickerKind(c.url)));
  reject(pool.filter((_, i) => kinds[i] === "unusable").map((c) => c.url));
  const good = pool.flatMap((c, i): MediaPicture[] => (kinds[i] === "cutout" ? [c] : kinds[i] === "painted" ? [{ ...c, painted: true }] : []));
  const count = (kind: string) => kinds.filter((k) => k === kind).length;
  devLog("storyPictures", `"${query}": ${pool.length} checked, ${count("cutout")} cut-outs, ${count("painted")} with a painted background to clear, ${count("failed")} did not load; keeping ${Math.min(KEEP_EACH, good.length)}`);
  return good.slice(0, KEEP_EACH);
}

/** Stickers for a list of things. A pair is looked for by its one combined word, and by its separate parts only when that finds nothing. */
async function findStickers(things: { word: string; parts: string[] }[], festival: boolean, random: () => number): Promise<MediaPicture[]> {
  const found = new Map<string, MediaPicture>();
  let searches = 0;
  for (const { word, parts } of things) {
    for (const [i, term] of [word, ...parts].entries()) {
      if (found.size >= WANT_STICKERS || searches >= MAX_SEARCHES) return [...found.values()];
      const query = shortSearch(term);
      if (!query) continue;
      searches++;
      const good = await stickersNamed(query, festival, random);
      // Filed under the word the AI used, whichever search found it.
      for (const picture of good) found.set(picture.url, { ...picture, word });
      if (i === 0 && good.length > 0) break;
    }
  }
  return [...found.values()];
}

/** What a song is about, from everything known of it. */
const aboutSong = (t: MediaTrack) => t.about ?? t.credit.title.toLowerCase();

/** The festival's phrases to search for when this story's chance of a holiday song comes up, or null. */
function festiveSearch(mood: Mood, storyKey: string, random: () => number): string[] | null {
  const roll = random();
  if (mood.music.length > 0) return roll < FESTIVE_CHANCE.onTheDay ? mood.music : null;
  const december = new Date().getMonth() === 11 && !storyKey.startsWith("day:");
  return december && roll < FESTIVE_CHANCE.inDecember ? CHRISTMAS_MUSIC : null;
}

/** Four songs, one from each of a few styles. Only when its chance comes up is one of them a holiday song, in a random place among them. */
async function findTracks(mood: Mood, storyKey: string, suited: string[], heard: { styles: string[]; songs: string[] }): Promise<MediaTrack[]> {
  const random = chancesOf(storyKey, 3);
  const found = new Map<string, MediaTrack>();
  const add = async (style: string, holiday: boolean) => {
    const songs = (await services.media.music(shortSearch(style))).filter((t) => !found.has(t.url) && (holiday || !isHolidaySong(aboutSong(t))));
    if (logging("storyMusic")) {
      const all = (await services.media.music(shortSearch(style))).map(aboutSong);
      devLog("storyMusic", `"${style}": ${all.length} songs, ${all.filter(isDowner).length} sad and ${holiday ? 0 : all.filter(isHolidaySong).length} holiday ones skipped, ${songs.filter((t) => heard.songs.includes(t.url)).length} heard lately and less likely`);
    }
    const song = pickWeighted(songs, (t) => songChance(aboutSong(t), freshness(t.url, heard.songs, RECENT_SONGS.max)), random);
    if (!song) return;
    found.set(song.url, { ...song, style });
    devLog("storyMusic", `"${style}": picked ${song.credit.title}`);
  };
  const festive = festiveSearch(mood, storyKey, random);
  devLog("storyMusic", `${storyKey}: ${festive ? "one of the songs is a holiday one this time" : "no holiday song this time"}`);
  for (const phrase of festive ?? []) if (found.size === 0) await add(phrase, true);
  const styles = orderedByChance(LIVELY_STYLES, (s) => freshness(s, heard.styles, RECENT_MUSIC.max) * (suited.includes(s) ? SUITS : 1), random);
  devLog("storyMusic", "styles in the order drawn", { drawn: styles.slice(0, MAX_MUSIC_SEARCHES), suited, heardLately: heard.styles });
  for (const style of styles.slice(0, MAX_MUSIC_SEARCHES)) {
    if (found.size >= WANT_TRACKS) break;
    await add(style, false);
  }
  if (found.size === 0) devLog("storyMusic", "no music found");
  const [first, ...others] = [...found.values()];
  if (!festive || !first || festive.every((phrase) => phrase !== first.style)) return [...found.values()];
  others.splice(Math.floor(random() * (others.length + 1)), 0, first);
  return others;
}

/** Remembers a song as heard, so it and its style come up less often in the next stories. */
export function heardSong(track: MediaTrack | undefined): void {
  if (!track) return;
  rememberRecent(RECENT_SONGS, [track.url]);
  if (track.style) rememberRecent(RECENT_MUSIC, [track.style]);
}

/**
 * A story's songs starting with the next one to play. The songs are the same on every device, and each time the story is opened
 * (`opening`) it moves on to the next of them.
 */
export function nextSong(storyKey: string, tracks: MediaTrack[], opening: boolean): MediaTrack[] {
  if (tracks.length < 2) return tracks;
  const key = `story-song:${storyKey}`;
  const seed = seedOf(storyKey);
  const kept = readStored<{ seed: number; opened: number }>(key, SONG_KEEP_MS);
  // A story made again has a new number, so it starts from its first song.
  const opened = kept?.seed === seed ? kept.opened : 0;
  if (opening) writeStored(key, { seed, opened: opened + 1 });
  const from = opened % tracks.length;
  return [...tracks.slice(from), ...tracks.slice(0, from)];
}

/**
 * The story's sticker pictures and music: the saved ones, or searched for using the AI's picks. With `keep` off (the story opened
 * without the AI) nothing is remembered, so the next opening gets the full story.
 */
export function loadStoryMedia(storyKey: string, mood: Mood, theme: StoryTheme, keep = true): Promise<StoryMediaFound> {
  return once(`media:${storyKey}:${keep}`, async () => {
    const found = await findMedia(storyKey, mood, theme, keep);
    // No song could be found: ones other stories kept on the phone are played instead.
    if (found.tracks.length === 0) return { ...found, tracks: shuffled((await keptTracks()).filter((t) => !isHolidaySong(aboutSong(t))), chancesOf(storyKey, 4)) };
    return found;
  });
}

async function findMedia(storyKey: string, mood: Mood, theme: StoryTheme, keep: boolean): Promise<StoryMediaFound> {
  const kept = keptMedia(storyKey);
  // What was found before stays; whichever of the two is missing is looked for again, once a day.
  // Songs saved without their style were picked before holiday ones were kept rare, so they are picked again.
  const songsKept = kept?.tracks.every((t) => t.style) ? kept.tracks : [];
  if (kept && songsKept.length === kept.tracks.length && ((kept.stickers.length > 0 && kept.tracks.length > 0) || Date.now() - kept.lookedAt < RETRY_MS)) {
    devLog("storyMusic", `${storyKey}: using what was saved before, ${kept.stickers.length} stickers and ${kept.tracks.length} tracks`);
    return kept;
  }
  const plain = (list: string[]) => list.map((word) => ({ word, parts: [] as string[] }));
  // Only what the AI put on a slide is looked for; the app's own stickers need no search.
  const wanted = new Set(Object.values(theme.picks).flat().filter((name) => !isArt(name)));
  const things = interleave(plain(mood.stickers), theme.pictures.map((p) => ({ ...p, word: p.word.toLowerCase() }))).filter((t) => wanted.has(t.word));
  // Without the AI nothing is shared, so what this device heard lately is left out and every device picks alike.
  const heard = { styles: keep ? recent(RECENT_MUSIC) : [], songs: keep ? recent(RECENT_SONGS) : [] };
  const [stickers, songs] = await Promise.all([
    kept?.stickers.length ? kept.stickers : findStickers(things, mood.holiday !== null, chancesOf(storyKey, 2)),
    songsKept.length > 0 ? songsKept : findTracks(mood, storyKey, theme.music, heard),
  ]);
  devLog("storyPictures", `${storyKey}: ${stickers.length} stickers found`);
  // The song that can be downloaded goes first, before the list is shared, so every device plays the same one.
  const tracks = await saveFirstTrack(songs);
  const found = { stickers, tracks, lookedAt: Date.now() };
  // Nothing found at all is not remembered, so a slow moment does not leave the story bare.
  return keep && (stickers.length > 0 || tracks.length > 0) ? keepMedia(storyKey, found, kept !== null) : found;
}

/** The stickers ready to show: painted backgrounds cleared, and any that cannot be read this time left out. */
export async function readyStickers(stickers: MediaPicture[]): Promise<MediaPicture[]> {
  const ready = await Promise.all(stickers.map(async (s) => (s.painted ? { ...s, url: (await clearedPicture(s.url)) ?? "" } : s)));
  return ready.filter((s) => s.url !== "");
}

/** Fetches the sticker pictures so they are in the browser's cache when the story opens; a slow one is not waited for. */
export async function warmPictures(urls: string[]): Promise<void> {
  const loads = urls.map(async (url) => {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url;
      await img.decode();
    } catch {
      // A picture that will not load is simply not shown later.
    }
  });
  await Promise.race([Promise.all(loads), new Promise((resolve) => setTimeout(resolve, 8000))]);
}

const prepared = new Set<string>();

/**
 * Gets the given stories ready in the background, one after another so the picture and music searches stay within their
 * limits: the theme, the stickers and a music file kept on the phone. A story already prepared this visit is skipped, and
 * any failure just leaves that story to be prepared when it is opened.
 */
export async function prepareStories(rows: StatRow[], stories: { kind: StoryKind; period: string }[]): Promise<void> {
  // Only the next story is got ready ahead: preparing several used up Openverse's searches before any was opened.
  for (const { kind, period } of stories.slice(0, 1)) {
    const storyKey = `${kind}:${period}`;
    if (prepared.has(storyKey)) continue;
    prepared.add(storyKey);
    try {
      const slides = await loadStorySlides(rows, kind, period, await openLook(storyKey));
      if (slides.length === 0) continue;
      const mood = moodFor(kind, period, readCachedMoving());
      const theme = await loadStoryTheme(storyKey, storyThemeInput(rows, slides, mood, kind, period));
      if (!theme.ok) {
        prepared.delete(storyKey);
        continue;
      }
      const media = await loadStoryMedia(storyKey, mood, theme.value);
      await warmPictures(media.stickers.map((s) => s.url));
      // Kept on this device, so opening the story plays from its own copy.
      await saveFirstTrack(nextSong(storyKey, media.tracks, false));
    } catch {
      prepared.delete(storyKey);
    }
  }
}
