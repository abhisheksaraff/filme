// lib/story/ready.ts
// Fetches what a story's pictures need before it opens: the places on its map, the face of the person in it and the posters
// themselves. Slow ones are not waited for.
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import type { Slide } from "@/lib/domain/stories";
import type { VenuePoint } from "@/lib/ports/browse";
import { services } from "@/lib/services";
import { MOST, picturesFor } from "@/lib/story/layout";

const GIVE_UP_MS = 7000;

export interface StoryPictures {
  points: Record<string, VenuePoint>;
  /** Photos by name; null when there is none. */
  faces: Record<string, string | null>;
}

const loaded = async (url: string): Promise<void> => {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
  } catch {
    // It is simply hidden later.
  }
};

async function pointsFor(names: string[]): Promise<Record<string, VenuePoint>> {
  if (names.length === 0) return {};
  const res = await services.browse.venuePoints();
  return res.ok ? Object.fromEntries(res.value.filter((p) => names.includes(p.name)).map((p) => [p.name, p])) : {};
}

async function faceOf(name: string): Promise<string | null> {
  const res = await services.catalog.searchPeople(name);
  const match = res.ok ? res.value.find((p) => p.name === name) ?? res.value[0] : undefined;
  return tmdbImageUrl(match?.profilePath ?? null, "w342");
}

export async function readyPictures(slides: Slide[], posterOf: (sessionId: string) => string | null): Promise<StoryPictures> {
  const out: StoryPictures = { points: {}, faces: {} };
  const places = slides.flatMap((s) => (s.design?.type === "place" ? [s.design.name] : []));
  const people = slides.flatMap((s) => (s.design?.type === "person" ? [s.design.name] : []));
  const paths = new Set(slides.flatMap((s) => [...picturesFor(s, posterOf).slice(0, MOST.wall).flatMap((p) => p.posterPath ?? []), ...(s.design?.type === "busy" ? s.design.stills ?? [] : []), ...(s.design?.type === "collection" ? [...s.design.posters, ...s.design.left].slice(0, MOST.panel) : [])]));
  const work = Promise.all([
    pointsFor(places).then((points) => { out.points = points; }).catch(() => undefined),
    ...people.map((name) => faceOf(name).then(async (url) => {
      if (url) await loaded(url);
      out.faces[name] = url;
    }).catch(() => undefined)),
    ...[...paths].flatMap((path) => { const url = tmdbImageUrl(path, "w342"); return url ? [loaded(url)] : []; }),
  ]);
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, GIVE_UP_MS))]);
  return { ...out };
}
