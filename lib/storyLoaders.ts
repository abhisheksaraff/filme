// lib/storyLoaders.ts
// Everything a story needs before it can open: the AI's theme, the sticker pictures and the music. The story page asks for
// these when opened, and Home asks ahead of time for the stories it shows, so they are usually ready by the first tap.
import { isCutout } from "@/lib/color";
import { moodFor, type Mood } from "@/lib/domain/storyMood";
import { buildStory, storyTitle, type Slide, type StoryKind } from "@/lib/domain/stories";
import { clearStored, readStored, writeStored } from "@/lib/persistentCache";
import type { StoryTheme, StoryThemeInput } from "@/lib/ports/ai";
import type { MediaPicture, MediaTrack } from "@/lib/ports/media";
import { fail, type Result } from "@/lib/ports/result";
import type { StatRow } from "@/lib/domain/stats";
import { saveFirstTrack } from "@/lib/storyAudio";
import { readCachedMoving } from "@/lib/theme";
import { services } from "@/lib/services";

export interface StoryMediaFound {
  stickers: MediaPicture[];
  tracks: MediaTrack[];
}

/** A request with no reply by then counts as failed, so a story never waits for ever. */
const GIVE_UP_MS = 60_000;
const THEME_KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const MEDIA_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const RECENT_KEY = "filme-story-music";
// Six picture searches, well inside the app's registered Openverse limits, and room for plenty of stickers.
const WANT_STICKERS = 20;
const MAX_SEARCHES = 6;
/** All of this many top results for each search are checked, and up to KEEP_EACH cut-outs kept, picked at random. */
const POOL = 8;
const KEEP_EACH = 4;

/** True for a title in a script other than Latin (Bengali, Hindi, Chinese…), which a story would not expect. */
const otherScript = (text: string) => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text);

/**
 * Pictures already found unusable: a dead link (a file its site has since removed) or one that is not a cut-out. They are
 * remembered for a month and not loaded again, so a dead link shows its error in the console once, not on every story.
 */
const REJECTED_KEY = "story-rejected-pictures";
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

/** Music searches used for the last few stories, newest first. */
function recentMusic(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, 3) : [];
  } catch {
    return [];
  }
}

function rememberMusic(term: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([term, ...recentMusic().filter((t) => t !== term)].slice(0, 3)));
  } catch {
    // Not remembered; the next story just may not be told to avoid it.
  }
}

/** The most common values first, each once. */
function mostCommon(values: (string | null | undefined)[], max: number): string[] {
  const counts = new Map<string, number>();
  for (const v of values) if (v && v.trim()) counts.set(v.trim(), (counts.get(v.trim()) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, max);
}

/** What the AI is told about a story, from the viewings in it: the titles, their genres, decades and languages, the places and formats, the festival and the season. */
export function storyThemeInput(rows: StatRow[], slides: Slide[], mood: Mood, label: string): Omit<StoryThemeInput, "recentMusic"> {
  const ids = new Set(slides.flatMap((s) => s.sessionIds ?? []));
  const these = rows.filter((row) => ids.has(row.id));
  return {
    label,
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

/** Tried last for music, when nothing more fitting is found: broad searches that almost always find something. */
const FALLBACK_MUSIC = ["calm instrumental", "soft piano"];

/** Small words that only make a search miss. */
const FILLER = new Set(["a", "an", "and", "the", "of", "with", "in", "on", "for", "to", "or", "music", "song", "songs", "soundtrack", "track", "style"]);
const words = (term: string) => term.trim().toLowerCase().split(/\s+/).filter((w) => w && !FILLER.has(w));

/** A music search the library can match: the genre or instrument words (at most two), then "instrumental". */
const shortMusic = (term: string) => [...words(term).filter((w) => w !== "instrumental").slice(0, 2), "instrumental"].join(" ");

/** The AI's words and the season's taken in turn, so the few searches always include some of each. */
function interleave(a: string[], b: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) out.push(a[i]);
    if (b[i]) out.push(b[i]);
  }
  return [...new Set(out)];
}

/** A picture search the library can match: small words dropped ("bow and arrow" becomes "bow arrow"), at most three words. */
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
export function loadStoryTheme(storyKey: string, input: Omit<StoryThemeInput, "recentMusic">): Promise<Result<StoryTheme>> {
  return once(`theme:${storyKey}`, () => askTheme(storyKey, input));
}

async function askTheme(storyKey: string, input: Omit<StoryThemeInput, "recentMusic">): Promise<Result<StoryTheme>> {
  // "story-theme2": replies saved before the AI was asked for short words are not used again.
  const kept = readStored<StoryTheme>(`story-theme2:${storyKey}`, THEME_KEEP_MS);
  if (kept) {
    console.info("[story ai]", `${storyKey}: using the theme saved before (kept 90 days; refresh the story to ask again)`, kept);
    return { ok: true, value: kept };
  }
  const asked = { ...input, recentMusic: recentMusic() };
  // What the AI is sent and what it answers, for looking into a story's stickers and music.
  console.info("[story ai]", `${storyKey}: asking the AI`, asked);
  const res = await Promise.race([
    services.ai.storyTheme(asked),
    new Promise<Result<never>>((resolve) => setTimeout(() => resolve(fail("The AI took too long to answer.")), GIVE_UP_MS)),
  ]);
  if (!res.ok) {
    console.info("[story ai]", `${storyKey}: the AI did not answer: ${res.error}`);
    return res;
  }
  console.info("[story ai]", `${storyKey}: the AI answered`, res.value);
  writeStored(`story-theme2:${storyKey}`, res.value);
  rememberMusic(res.value.music);
  return res;
}

/**
 * Up to four cut-outs for each search, picked at random from its top results. Pictures labelled in another script are skipped
 * unless the story is for a festival, where they may well belong (rangoli at Diwali).
 */
async function findStickers(queries: string[], festival: boolean): Promise<MediaPicture[]> {
  const found: MediaPicture[] = [];
  for (const query of queries.slice(0, MAX_SEARCHES)) {
    if (found.length >= WANT_STICKERS) break;
    const skip = rejected();
    const results = (await services.media.pictures(query)).slice(0, POOL);
    const unusable = results.filter((c) => skip.has(c.url)).length;
    const script = results.filter((c) => !skip.has(c.url) && !festival && otherScript(c.credit.title)).length;
    const pool = results.filter((c) => !skip.has(c.url) && (festival || !otherScript(c.credit.title)));
    if (unusable + script > 0) console.info("[story pictures]", `"${query}": left out ${unusable} already found unusable and ${script} labelled in another script`);
    const candidates = shuffled(pool);
    const clean = await Promise.all(candidates.map(async (c) => ((await isCutout(c.url)) ? c : null)));
    reject(candidates.filter((_, i) => clean[i] === null).map((c) => c.url));
    const good = clean.filter((c): c is MediaPicture => c !== null);
    console.info("[story pictures]", `"${query}": ${pool.length} to choose from, ${candidates.length} checked, ${good.length} are cut-outs, keeping ${Math.min(KEEP_EACH, good.length)}`, good.slice(0, KEEP_EACH).map((g) => g.url));
    found.push(...good.slice(0, KEEP_EACH));
  }
  return found;
}

async function findTracks(queries: string[]): Promise<MediaTrack[]> {
  console.info("[story music]", "searching for:", queries.slice(0, 4));
  for (const query of queries.slice(0, 4)) {
    const tracks = await services.media.music(query);
    if (tracks.length > 0) {
      console.info("[story music]", `using ${Math.min(4, tracks.length)} tracks from "${query}"`);
      return tracks.slice(0, 4);
    }
  }
  console.info("[story music]", "no music found");
  return [];
}

/** The story's sticker pictures and music: the saved ones, or searched for using the AI's picks. */
export function loadStoryMedia(storyKey: string, mood: Mood, theme: StoryTheme): Promise<StoryMediaFound> {
  return once(`media:${storyKey}`, () => findMedia(storyKey, mood, theme));
}

async function findMedia(storyKey: string, mood: Mood, theme: StoryTheme): Promise<StoryMediaFound> {
  const kept = readStored<StoryMediaFound>(`story-media2:${storyKey}`, MEDIA_KEEP_MS);
  const musicSearches = [...new Set([shortMusic(theme.music), ...mood.music, ...FALLBACK_MUSIC])];
  if (kept && kept.tracks.length > 0) {
    console.info("[story music]", `${storyKey}: using what was saved before, ${kept.tracks.length} tracks`);
    return kept;
  }
  // Stickers saved before with no music: the stickers are kept and only the music is looked for again.
  if (kept) {
    console.info("[story music]", `${storyKey}: stickers saved before, no music then; looking again`);
    const tracks = await findTracks(musicSearches);
    const found = { stickers: kept.stickers, tracks };
    if (tracks.length > 0) writeStored(`story-media2:${storyKey}`, found);
    return found;
  }
  const [stickers, tracks] = await Promise.all([findStickers(interleave(theme.pictures.map(shortSearch).filter(Boolean), mood.stickers), mood.holiday !== null), findTracks(musicSearches)]);
  const found = { stickers, tracks };
  console.info("[story pictures]", `${storyKey}: ${stickers.length} stickers found`);
  // Nothing found is not remembered, so a slow moment does not leave the story bare for a month; missing music is looked for again next time.
  if ((stickers.length > 0 || tracks.length > 0)) writeStored(`story-media2:${storyKey}`, found);
  return found;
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

/** Throws away a story's saved theme, stickers and music, so it is made again. */
export function forgetStory(storyKey: string): void {
  clearStored(`story-theme2:${storyKey}`);
  clearStored(`story-media2:${storyKey}`);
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
      const slides = buildStory(rows, kind, period);
      if (slides.length === 0) continue;
      const mood = moodFor(kind, period, readCachedMoving());
      const theme = await loadStoryTheme(storyKey, storyThemeInput(rows, slides, mood, storyTitle(kind, period)));
      if (!theme.ok) {
        prepared.delete(storyKey);
        continue;
      }
      const media = await loadStoryMedia(storyKey, mood, theme.value);
      await warmPictures(media.stickers.map((s) => s.url));
      // The track that could be saved goes first, so opening the story plays from the phone's own copy.
      const tracks = await saveFirstTrack(media.tracks);
      if (tracks.length > 0 && tracks[0].url !== media.tracks[0]?.url) writeStored(`story-media2:${storyKey}`, { ...media, tracks });
    } catch {
      prepared.delete(storyKey);
    }
  }
}
