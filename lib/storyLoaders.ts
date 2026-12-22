// lib/storyLoaders.ts
// Everything a story needs before it can open: the AI's theme, the sticker pictures and the music. The story page asks for
// these when opened, and Home asks ahead of time for the stories it shows, so they are usually ready by the first tap.
import { moodFor, type Mood } from "@/lib/domain/storyMood";
import { ART_NAMES, isArt } from "@/lib/domain/storyArt";
import { cheerfulFirst } from "@/lib/domain/storyMusic";
import { fallbackStyle, STORY_STYLES, styleById, type StoryStyle } from "@/lib/domain/storyStyles";
import { storyFacts, storyTitle, type Slide, type StoryKind } from "@/lib/domain/stories";
import { clearStored, readStored, writeStored } from "@/lib/persistentCache";
import type { StoryTheme, StoryThemeInput } from "@/lib/ports/ai";
import type { MediaPicture, MediaTrack } from "@/lib/ports/media";
import { fail, type Result } from "@/lib/ports/result";
import type { StatRow } from "@/lib/domain/stats";
import { clearedPicture, stickerKind } from "@/lib/stickerPicture";
import { loadStorySlides } from "@/lib/storySlides";
import { keptTracks, saveFirstTrack } from "@/lib/storyAudio";
import { readCachedMoving } from "@/lib/theme";
import { services } from "@/lib/services";

export interface StoryMediaFound {
  stickers: MediaPicture[];
  tracks: MediaTrack[];
}

/** With no reply by then the story opens without the AI; a late answer is still kept for the next time. */
const GIVE_UP_MS = 30_000;
const THEME_KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const MEDIA_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** Stories saved without stickers look for them again, but not more than once a day. */
const RETRY_MS = 24 * 60 * 60 * 1000;
// The number in each key goes up when what is saved changes shape or an older answer should not be used again.
const themeKey = (storyKey: string) => `story-theme5:${storyKey}`;
const mediaKey = (storyKey: string) => `story-media5:${storyKey}`;
/** What the last few stories used, so the next one is told to pick something else. */
const RECENT_MUSIC = { key: "filme-story-music2", max: 12 };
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

function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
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
export type StoryInput = Omit<StoryThemeInput, "recentMusic" | "recentPictures" | "styles" | "recentStyles">;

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

/** Lively styles tried, in a random order, when the AI's own find too little. */
const LIVELY_MUSIC = ["funk", "disco", "dance pop", "happy pop", "latin dance", "salsa", "samba", "surf rock", "ska", "electro swing", "afrobeat", "rockabilly"];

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
  const kept = readStored<StoryTheme>(themeKey(storyKey), THEME_KEEP_MS);
  if (kept) {
    console.info("[story ai]", `${storyKey}: using the theme saved before (kept 90 days; refresh the story to ask again)`, kept);
    return { ok: true, value: kept };
  }
  const asked = { ...input, recentMusic: recent(RECENT_MUSIC), recentPictures: recent(RECENT_PICTURES), styles: STORY_STYLES.map((s) => `${s.id}: ${s.about}`), recentStyles: recent(RECENT_STYLES) };
  // What the AI is sent and what it answers, for looking into a story's stickers and music.
  console.info("[story ai]", `${storyKey}: asking the AI`, asked);
  const answer = services.ai.storyTheme(asked).then((res) => {
    if (!res.ok) {
      console.info("[story ai]", `${storyKey}: the AI did not answer: ${res.error}`);
      return res;
    }
    console.info("[story ai]", `${storyKey}: the AI answered`, res.value);
    // An answer without asides came from a server not yet updated; it is used but asked for again next time.
    if (res.value.remarks) writeStored(themeKey(storyKey), res.value);
    rememberRecent(RECENT_MUSIC, res.value.music);
    rememberRecent(RECENT_PICTURES, res.value.pictures.map((p) => p.word));
    if (res.value.style) rememberRecent(RECENT_STYLES, [res.value.style]);
    return res;
  });
  return Promise.race([answer, new Promise<Result<never>>((resolve) => setTimeout(() => resolve(fail("The AI took too long to answer.")), GIVE_UP_MS))]);
}

/** What a story uses when the AI cannot be reached: its own sentences, the app's own stickers and lively music. */
export const themeWithoutAi = (): StoryTheme => ({ lines: {}, picks: {}, pictures: [], music: shuffled(LIVELY_MUSIC).slice(0, 4), style: null });

/** The look of a story: the AI's choice, or one that is always the same for that story. */
export const styleFor = (storyKey: string, theme: StoryTheme | null): StoryStyle => styleById(theme?.style) ?? fallbackStyle(storyKey);

/** Up to two stickers for one search, picked at random from its top results. */
async function stickersNamed(query: string, festival: boolean): Promise<MediaPicture[]> {
  const skip = rejected();
  // Pictures labelled in another script are skipped unless the story is for a festival, where they may well belong (rangoli at Diwali).
  const pool = shuffled((await services.media.pictures(query)).slice(0, POOL).filter((c) => !skip.has(c.url) && (festival || !otherScript(c.credit.title))));
  const kinds = await Promise.all(pool.map((c) => stickerKind(c.url)));
  reject(pool.filter((_, i) => kinds[i] === "unusable").map((c) => c.url));
  const good = pool.flatMap((c, i): MediaPicture[] => (kinds[i] === "cutout" ? [c] : kinds[i] === "painted" ? [{ ...c, painted: true }] : []));
  const count = (kind: string) => kinds.filter((k) => k === kind).length;
  console.info("[story pictures]", `"${query}": ${pool.length} checked, ${count("cutout")} cut-outs, ${count("painted")} with a painted background to clear, ${count("failed")} did not load; keeping ${Math.min(KEEP_EACH, good.length)}`);
  return good.slice(0, KEEP_EACH);
}

/** Stickers for a list of things. A pair is looked for by its one combined word, and by its separate parts only when that finds nothing. */
async function findStickers(things: { word: string; parts: string[] }[], festival: boolean): Promise<MediaPicture[]> {
  const found = new Map<string, MediaPicture>();
  let searches = 0;
  for (const { word, parts } of things) {
    for (const [i, term] of [word, ...parts].entries()) {
      if (found.size >= WANT_STICKERS || searches >= MAX_SEARCHES) return [...found.values()];
      const query = shortSearch(term);
      if (!query) continue;
      searches++;
      const good = await stickersNamed(query, festival);
      // Filed under the word the AI used, whichever search found it.
      for (const picture of good) found.set(picture.url, { ...picture, word });
      if (i === 0 && good.length > 0) break;
    }
  }
  return [...found.values()];
}

/** One track from each style, picked at random from its matches, until there are four; lively styles fill in for any that find nothing. */
async function findTracks(styles: string[]): Promise<MediaTrack[]> {
  const found = new Map<string, MediaTrack>();
  const queries = [...new Set([...styles, ...shuffled(LIVELY_MUSIC)].map(shortSearch).filter(Boolean))].slice(0, MAX_MUSIC_SEARCHES);
  for (const query of queries) {
    if (found.size >= WANT_TRACKS) break;
    // At random, but songs that sound cheerful from what is written about them come before the rest, and sad ones are left out.
    const track = cheerfulFirst(shuffled(await services.media.music(query)), (t) => t.about ?? t.credit.title.toLowerCase()).find((t) => !found.has(t.url));
    if (!track) continue;
    found.set(track.url, track);
    console.info("[story music]", `"${query}": picked ${track.credit.title}`);
  }
  if (found.size === 0) console.info("[story music]", "no music found");
  return [...found.values()];
}

/**
 * The story's sticker pictures and music: the saved ones, or searched for using the AI's picks. With `keep` off (the story opened
 * without the AI) nothing is remembered, so the next opening gets the full story.
 */
export function loadStoryMedia(storyKey: string, mood: Mood, theme: StoryTheme, keep = true): Promise<StoryMediaFound> {
  return once(`media:${storyKey}:${keep}`, async () => {
    const found = await findMedia(storyKey, mood, theme, keep);
    // No song could be found: ones other stories kept on the phone are played instead.
    return found.tracks.length > 0 ? found : { ...found, tracks: shuffled(await keptTracks()) };
  });
}

async function findMedia(storyKey: string, mood: Mood, theme: StoryTheme, keep: boolean): Promise<StoryMediaFound> {
  const kept = readStored<StoryMediaFound & { lookedAt: number }>(mediaKey(storyKey), MEDIA_KEEP_MS);
  // What was found before stays; whichever of the two is missing is looked for again, once a day.
  if (kept && ((kept.stickers.length > 0 && kept.tracks.length > 0) || Date.now() - kept.lookedAt < RETRY_MS)) {
    console.info("[story media]", `${storyKey}: using what was saved before, ${kept.stickers.length} stickers and ${kept.tracks.length} tracks`);
    return kept;
  }
  const plain = (list: string[]) => list.map((word) => ({ word, parts: [] as string[] }));
  // Only what the AI put on a slide is looked for; the app's own stickers need no search.
  const wanted = new Set(Object.values(theme.picks).flat().filter((name) => !isArt(name)));
  const things = interleave(plain(mood.stickers), theme.pictures.map((p) => ({ ...p, word: p.word.toLowerCase() }))).filter((t) => wanted.has(t.word));
  // A festival gets one song of its own among the lively ones.
  const styles = [...mood.music.slice(0, 1), ...theme.music];
  const [stickers, tracks] = await Promise.all([
    kept?.stickers.length ? kept.stickers : findStickers(things, mood.holiday !== null),
    kept?.tracks.length ? kept.tracks : findTracks(styles),
  ]);
  console.info("[story pictures]", `${storyKey}: ${stickers.length} stickers found`);
  const found = { stickers, tracks, lookedAt: Date.now() };
  // Nothing found at all is not remembered, so a slow moment does not leave the story bare.
  if (keep && (stickers.length > 0 || tracks.length > 0)) writeStored(mediaKey(storyKey), found);
  return found;
}

/** The stickers ready to show: painted backgrounds cleared, and any that cannot be read this time left out. */
export async function readyStickers(stickers: MediaPicture[]): Promise<MediaPicture[]> {
  const ready = await Promise.all(stickers.map(async (s) => (s.painted ? { ...s, url: (await clearedPicture(s.url)) ?? "" } : s)));
  return ready.filter((s) => s.url !== "");
}

/** The tracks starting with a different one each time the story opens, so it does not always play the same song. */
export function nextSong(storyKey: string, tracks: MediaTrack[]): MediaTrack[] {
  if (tracks.length < 2) return tracks;
  const key = `story-song:${storyKey}`;
  const opened = readStored<number>(key, MEDIA_KEEP_MS) ?? 0;
  writeStored(key, opened + 1);
  const from = opened % tracks.length;
  return [...tracks.slice(from), ...tracks.slice(0, from)];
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

const seedKey = (storyKey: string) => `story-seed:${storyKey}`;

/** A story's own random number: it settles which extra slides it has, their order, backgrounds and layouts, so it looks the same each time it is opened. */
export function storySeed(storyKey: string): number {
  const kept = readStored<number>(seedKey(storyKey), 400 * 24 * 60 * 60 * 1000);
  if (kept) return kept;
  const made = 1 + Math.floor(Math.random() * 1_000_000_000);
  writeStored(seedKey(storyKey), made);
  return made;
}

/** Throws away a story's saved theme, stickers, music and look, so it is made again. */
export function forgetStory(storyKey: string): void {
  clearStored(themeKey(storyKey));
  clearStored(mediaKey(storyKey));
  clearStored(`story-song:${storyKey}`);
  clearStored(seedKey(storyKey));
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
      const slides = await loadStorySlides(rows, kind, period, storySeed(storyKey));
      if (slides.length === 0) continue;
      const mood = moodFor(kind, period, readCachedMoving());
      const theme = await loadStoryTheme(storyKey, storyThemeInput(rows, slides, mood, kind, period));
      if (!theme.ok) {
        prepared.delete(storyKey);
        continue;
      }
      const media = await loadStoryMedia(storyKey, mood, theme.value);
      await warmPictures(media.stickers.map((s) => s.url));
      // The track that could be saved goes first, so opening the story plays from the phone's own copy.
      const tracks = await saveFirstTrack(media.tracks);
      if (tracks.length > 0 && tracks[0].url !== media.tracks[0]?.url) writeStored(mediaKey(storyKey), { ...media, tracks });
    } catch {
      prepared.delete(storyKey);
    }
  }
}
