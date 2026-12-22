// lib/storySlides.ts
// A story's slides with the parts that need looking up: the collection you watched the most of, and a show's season posters
// and episode pictures for its walls. Each is a nicety: when it cannot be had in time, the story goes on without it.
import { isOut, loadCollection, partId } from "@/lib/collections";
import { buildStory, storyRows, whenOf, type Slide, type StoryKind } from "@/lib/domain/stories";
import type { StatRow } from "@/lib/domain/stats";
import { publicHours } from "@/lib/publicStats";
import { seeded } from "@/lib/story/flat";
import { services } from "@/lib/services";
import { keepFact } from "@/lib/storyLook";

const GIVE_UP_MS = 8000;
const inTime = <T>(work: Promise<T>): Promise<T | null> =>
  Promise.race([work.catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), GIVE_UP_MS))]);

/** The collection with the most different titles watched in these viewings, yours or TMDB's; null when none has two. */
async function topCollection(rows: StatRow[]): Promise<{ id: number; rows: StatRow[]; titles: number } | null> {
  const groups = new Map<number, StatRow[]>();
  const add = (id: number, row: StatRow) => groups.set(id, [...(groups.get(id) ?? []), row]);
  for (const row of rows) if (row.collectionId) add(row.collectionId, row);
  const mine = await services.myCollections.list();
  if (mine.ok) {
    for (const collection of mine.value) {
      const keys = new Set(collection.items.filter((i) => !i.removed).map((i) => (i.kind === "Custom" ? `id:${i.mediaId}` : `${i.kind}:${i.tmdbId}`)));
      for (const row of rows) if (keys.has(`id:${row.mediaId}`) || (row.tmdbId != null && keys.has(`${row.category}:${row.tmdbId}`))) add(collection.id, row);
    }
  }
  const ranked = [...groups].map(([id, list]) => ({ id, rows: list, titles: new Set(list.map((r) => r.mediaId)).size })).filter((g) => g.titles >= 2);
  // A tie goes to one of your own.
  return ranked.sort((a, b) => b.titles - a.titles || a.id - b.id)[0] ?? null;
}

async function collectionSlide(rows: StatRow[], kind: StoryKind, period: string): Promise<Slide | null> {
  const top = await topCollection(rows);
  if (!top) return null;
  const data = await loadCollection(top.id);
  if (!data.ok) return null;
  const { detail, passes, seenParts } = data.value;
  const left = detail.parts.filter((p) => isOut(p) && !seenParts.has(partId(p))).length;
  const done = passes.passes.some((pass) => pass.last.date?.startsWith(period));
  const word = top.rows.every((r) => r.category === "Movie") ? "movies" : "titles";
  const count = `${top.titles} ${word}`;
  const name = /collection$/i.test(detail.name.trim()) ? `the ${detail.name.trim().replace(/^the\s+/i, "")}` : detail.name.trim();
  const watched = [...new Set(top.rows.map((r) => r.posterPath))];
  const real = (list: (string | null)[]) => [...new Set(list)].filter((p): p is string => !!p);
  // A finished one shows all of it; otherwise what you watched, then what is left.
  const posters = done ? real([...watched, ...detail.parts.map((p) => p.posterPath)]) : real(watched);
  const rest = done ? [] : real(detail.parts.filter((p) => isOut(p) && !seenParts.has(partId(p))).map((p) => p.posterPath)).filter((p) => !posters.includes(p));
  if (posters.length === 0) return null;
  return {
    heading: "Collection",
    topic: "collection",
    big: done ? name : count,
    say: done ? `You finished ${name}` : `You watched ${count} from ${name}`,
    factKey: done ? count : `${left} left`,
    fact: done ? `You watched ${count} from it${whenOf(kind, period)}.` : left > 0 ? `You have ${left} left to finish it.` : null,
    posterPath: null,
    sessionIds: top.rows.map((r) => r.id),
    design: { type: "collection", name: detail.name, posters, left: rest, total: done ? Math.max(posters.length, detail.parts.length) : top.titles },
  };
}

/** Season posters and episode pictures of the show watched the most, when a show was watched more than any film. */
async function showPictures(rows: StatRow[]): Promise<{ posters: string[]; stills: string[] } | null> {
  const counts = new Map<string, StatRow[]>();
  for (const row of rows) counts.set(row.mediaId, [...(counts.get(row.mediaId) ?? []), row]);
  const top = [...counts.values()].sort((a, b) => b.length - a.length)[0];
  const first = top?.[0];
  if (!first || top.length < 2 || first.category !== "TV Show" || !first.tmdbId) return null;
  const seasons = [...new Set(top.map((r) => r.season).filter((n): n is number => n !== null))].slice(0, 3);
  const posters: string[] = [];
  const stills: string[] = [];
  for (const season of seasons.length > 0 ? seasons : [1]) {
    const detail = await services.catalog.season(first.tmdbId, season);
    if (!detail.ok) continue;
    if (detail.value.posterPath) posters.push(detail.value.posterPath);
    const seen = new Set(top.filter((r) => r.season === season && r.episode !== null).map((r) => r.episode));
    for (const episode of detail.value.episodes) if (episode.stillPath && (seen.size === 0 || seen.has(episode.episode))) stills.push(episode.stillPath);
  }
  return posters.length + stills.length > 0 ? { posters, stills: stills.slice(0, 8) } : null;
}

export async function loadStorySlides(rows: StatRow[], kind: StoryKind, period: string, look: { seed: number; fact: string | null }): Promise<Slide[]> {
  const build = (fact: string | null) => buildStory(rows, kind, period, seeded(look.seed), publicHours(), fact);
  let slides = build(look.fact);
  if (slides.length === 0) return slides;
  // The fun fact is picked once for a story; if another device picked first, its choice is used.
  const picked = slides.find((s) => s.fun)?.fun?.id;
  if (picked && picked !== look.fact) {
    const settled = await keepFact(`${kind}:${period}`, picked, look.fact !== null);
    if (settled !== picked) slides = build(settled);
  }
  const these = storyRows(rows, kind, period);
  const [collection, pictures] = await Promise.all([kind === "day" ? null : inTime(collectionSlide(these, kind, period)), inTime(showPictures(these))]);
  const out = slides.map((slide): Slide =>
    pictures && slide.design?.type === "busy" ? { ...slide, design: { ...slide.design, posters: [...new Set([...pictures.posters, ...slide.design.posters])].slice(0, 12), stills: pictures.stills } } : slide,
  );
  // Just before the end, so it is one of the last things seen.
  if (collection) out.splice(Math.max(1, out.length - 1), 0, collection);
  return out;
}
