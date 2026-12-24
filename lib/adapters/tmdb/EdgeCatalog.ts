// lib/adapters/tmdb/EdgeCatalog.ts
// Asks TMDB questions through the `tmdb` Edge Function so the key never reaches the phone.
import type { BrowseSpec, Catalog, CatalogCredit, CatalogDetails, CatalogHit, CatalogKind, CatalogMatch, CatalogPerson, CatalogPersonHit, EpisodeRef, ListedTitle, ScopeCredit, SeasonDetail, ShowStatus } from "@/lib/ports/catalog";
import { fail, ok, type Result } from "@/lib/ports/result";
import { callFunction } from "../supabase/functions";
import { readStored, writeStored } from "@/lib/persistentCache";
import { tmdbImageUrl } from "./images";
import { localDay } from "@/lib/domain/dates";
import { devLog } from "@/lib/devLog";

interface Named {
  name: string;
}

interface CreditRow extends SearchRow {
  media_type?: string;
  character?: string;
  vote_count?: number;
  vote_average?: number;
}

/** Most cast members saved for one title. */
const MAX_CAST = 60;

const year = (date?: string) => (date ? parseInt(date.slice(0, 4), 10) || null : null);

interface SearchRow {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  genre_ids?: number[];
  original_language?: string;
  vote_average?: number;
}

function toHit(row: SearchRow, kind: CatalogKind): CatalogHit {
  return {
    tmdbId: row.id,
    kind,
    title: (kind === "TV Show" ? row.name : row.title) ?? "Untitled",
    year: (row.release_date ?? row.first_air_date ?? "").slice(0, 4) || null,
    posterUrl: tmdbImageUrl(row.poster_path, "w185"),
    releaseDate: row.release_date ?? row.first_air_date ?? null,
    genreIds: row.genre_ids ?? [],
    language: row.original_language ?? null,
    voteAverage: row.vote_average ?? null,
  };
}

/** TMDB genre ids for talk shows, news and reality TV: appearances rather than work. */
const APPEARANCE_GENRES = [10767, 10763, 10764];

/** True for credits where the person only appears as themselves, such as talk shows, award nights and archive clips. */
function isAppearance(row: CreditRow): boolean {
  if (row.genre_ids?.some((g) => APPEARANCE_GENRES.includes(g))) return true;
  return /^\s*(self|himself|herself|themselves)\b|archive footage|uncredited/i.test(row.character ?? "");
}

type PersonCredits = { cast?: CreditRow[]; crew?: CreditRow[] };
const creditsCache = new Map<number, Promise<Result<CreditRow[]>>>();

/** Every movie and show credit of a person, once each, kept for the session. */
function creditRows(tmdbId: number): Promise<Result<CreditRow[]>> {
  const hit = creditsCache.get(tmdbId);
  if (hit) return hit;
  const value = callFunction<PersonCredits>("tmdb", { path: `/person/${tmdbId}/combined_credits` }).then((res): Result<CreditRow[]> => {
    if (!res.ok) return fail(res.error);
    const unique = new Map<string, CreditRow>();
    for (const row of [...(res.value.cast ?? []), ...(res.value.crew ?? [])]) {
      if (row.media_type !== "movie" && row.media_type !== "tv") continue;
      const key = `${row.media_type}:${row.id}`;
      // A person can be credited twice on a title; the acting credit keeps its character name.
      if (!unique.has(key) || (row.character && !unique.get(key)?.character)) unique.set(key, row);
    }
    return ok([...unique.values()]);
  });
  creditsCache.set(tmdbId, value);
  void value.then((res) => !res.ok && creditsCache.delete(tmdbId));
  return value;
}

const byFame = (a: CreditRow, b: CreditRow) => (b.vote_count ?? 0) - (a.vote_count ?? 0);

async function listHits(path: string, params: Record<string, string>, kind: CatalogKind): Promise<Result<CatalogHit[]>> {
  const res = await callFunction<{ results: SearchRow[] }>("tmdb", { path, params });
  if (!res.ok) return fail(res.error);
  return ok(res.value.results.map((row) => toHit(row, kind)));
}

async function search(title: string, category: string, limit = 6): Promise<Result<CatalogHit[]>> {
  // TMDB only knows films and shows; concerts and live events are saved as custom titles.
  if (title.trim().length < 2 || (category !== "Movie" && category !== "TV Show")) return ok([]);
  const isTv = category === "TV Show";
  const hits = await listHits(`/search/${isTv ? "tv" : "movie"}`, { query: title, include_adult: "false" }, category);
  return hits.ok ? ok(hits.value.slice(0, limit)) : hits;
}

/** A list, keyword or lookup row as a title of ours; rows that are neither a movie nor a show (people) are dropped. */
function toListed(row: SearchRow & { media_type?: string }, fallback: CatalogKind | null): ListedTitle | null {
  const kind: CatalogKind | null = row.media_type === "movie" ? "Movie" : row.media_type === "tv" ? "TV Show" : row.media_type ? null : fallback;
  if (!kind || typeof row.id !== "number") return null;
  return {
    kind,
    tmdbId: row.id,
    title: (kind === "TV Show" ? row.name : row.title) ?? row.title ?? row.name ?? "Untitled",
    releaseDate: (kind === "TV Show" ? row.first_air_date : row.release_date) || null,
    posterPath: row.poster_path ?? null,
  };
}

/** The sort orders TMDB's discover takes; anything else falls back to TMDB's own order. */
const SORT_BY = /^[a-z_]+\.(asc|desc)$/;

/** Seasons already fetched this session; a season page and the progress bars share them. */
const seasonCache = new Map<string, SeasonDetail>();

/** Most cast members kept for one season or episode; a long season has hundreds of one-line parts. */
const MAX_SCOPE_CAST = 150;

/** The app's own role for a TMDB crew job, or null for jobs it does not list. */
function crewRole(job: string | undefined): CatalogCredit["role"] | null {
  if (job === "Director") return "director";
  if (job === "Producer" || job === "Executive Producer") return "producer";
  return job === "Writer" || job === "Teleplay" || job === "Screenplay" || job === "Story" ? "writer" : null;
}

/** Episodes shown so far, or all of them when none has a date yet; a season still running is measured by what has aired. */
function airedCount(dates: (string | null | undefined)[]): number {
  const today = localDay();
  return dates.filter((d) => d && d <= today).length || dates.length;
}

const rawCatalog: Catalog = {
  search,

  browse(spec: BrowseSpec) {
    const params: Record<string, string> = {
      include_adult: "false",
      sort_by: spec.sortBy,
      page: String(spec.page ?? 1),
    };
    if (spec.genreId !== undefined) params.with_genres = String(spec.genreId);
    if (spec.language) params.with_original_language = spec.language;
    if (spec.minVotes !== undefined) params["vote_count.gte"] = String(spec.minVotes);
    if (spec.minRating !== undefined) params["vote_average.gte"] = String(spec.minRating);
    const dateKey = spec.kind === "TV Show" ? "first_air_date" : "primary_release_date";
    if (spec.yearFrom !== undefined) params[`${dateKey}.gte`] = `${spec.yearFrom}-01-01`;
    if (spec.yearTo !== undefined) params[`${dateKey}.lte`] = `${spec.yearTo}-12-31`;
    if (spec.personId !== undefined && spec.kind === "Movie") params.with_people = String(spec.personId);
    // "," means all of them, "|" means any of them.
    if (spec.castAll?.length) params.with_cast = spec.castAll.join(",");
    if (spec.castAny?.length) params.with_cast = spec.castAny.join("|");
    if (spec.crewAny?.length) params.with_crew = spec.crewAny.join("|");
    if (spec.keywordIds?.length) params.with_keywords = spec.keywordIds.join("|");
    if (spec.country) params.with_origin_country = spec.country;
    if (spec.maxRuntime !== undefined && spec.kind === "Movie") params["with_runtime.lte"] = String(spec.maxRuntime);
    if (spec.minRuntime !== undefined && spec.kind === "Movie") params["with_runtime.gte"] = String(spec.minRuntime);
    if (spec.providerIds?.length) {
      params.with_watch_providers = spec.providerIds.join("|");
      params.watch_region = spec.region ?? "CA";
      params.with_watch_monetization_types = "flatrate";
    }
    return listHits(`/discover/${spec.kind === "TV Show" ? "tv" : "movie"}`, params, spec.kind);
  },

  async person(tmdbId) {
    const [info, credits] = await Promise.all([
      callFunction<{ name: string; biography?: string; imdb_id?: string | null; profile_path?: string | null }>("tmdb", { path: `/person/${tmdbId}` }),
      creditRows(tmdbId),
    ]);
    if (!info.ok) return fail(info.error);
    const now = localDay();
    // Their known work: released, not just an appearance as themselves, and the most-voted-on first.
    const works = (credits.ok ? credits.value : [])
      .filter((row) => {
        const date = row.release_date ?? row.first_air_date ?? "";
        return date !== "" && date <= now && !isAppearance(row);
      })
      .sort(byFame)
      .slice(0, 80)
      .map((row) => toHit(row, row.media_type === "tv" ? "TV Show" : "Movie"));
    const person: CatalogPerson = {
      name: info.value.name,
      biography: info.value.biography || null,
      imdbId: info.value.imdb_id || null,
      profileUrl: tmdbImageUrl(info.value.profile_path, "w342"),
      works,
    };
    return ok(person);
  },

  async personCredits(tmdbId) {
    const credits = await creditRows(tmdbId);
    if (!credits.ok) return fail(credits.error);
    return ok([...credits.value].sort(byFame).map((row) => toHit(row, row.media_type === "tv" ? "TV Show" : "Movie")));
  },

  async relatedPeople(tmdbId) {
    const credits = await callFunction<{ cast?: (CreditRow & { vote_count?: number })[]; crew?: (CreditRow & { vote_count?: number })[] }>("tmdb", { path: `/person/${tmdbId}/combined_credits` });
    if (!credits.ok) return fail(credits.error);
    const unique = new Map<string, CreditRow & { vote_count?: number }>();
    for (const row of [...(credits.value.cast ?? []), ...(credits.value.crew ?? [])]) {
      if (row.media_type === "movie" || row.media_type === "tv") unique.set(`${row.media_type}:${row.id}`, row);
    }
    // Their best-known titles, by how many people voted on them.
    const best = [...unique.values()].sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0)).slice(0, 10);
    const lists = await Promise.all(best.map((row) =>
      callFunction<{ cast?: { id: number; name: string; profile_path?: string | null }[]; crew?: { id: number; name: string; job: string; profile_path?: string | null }[] }>("tmdb", { path: `/${row.media_type}/${row.id}/credits` })));
    if (lists.every((l) => !l.ok)) return fail("Could not look up who they work with.");

    const counts = new Map<number, { hit: CatalogPersonHit; n: number }>();
    for (const list of lists) {
      if (!list.ok) continue;
      const people = [
        ...(list.value.cast ?? []).slice(0, 10),
        ...(list.value.crew ?? []).filter((p) => p.job === "Director"),
      ];
      // One title counts a person once, even if they were both in it and directed it.
      for (const p of new Map(people.map((x) => [x.id, x])).values()) {
        if (p.id === tmdbId) continue;
        const entry = counts.get(p.id) ?? { hit: { tmdbId: p.id, name: p.name, profilePath: p.profile_path ?? null }, n: 0 };
        entry.n++;
        counts.set(p.id, entry);
      }
    }
    // Someone who appears alongside them only once is a coincidence, not a regular.
    return ok([...counts.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n || a.hit.name.localeCompare(b.hit.name)).slice(0, 14).map((c) => c.hit));
  },

  async findKeyword(name) {
    const res = await callFunction<{ results: { id: number; name: string }[] }>("tmdb", { path: "/search/keyword", params: { query: name } });
    if (!res.ok) return fail(res.error);
    return ok(res.value.results[0]?.id ?? null);
  },

  async searchKeywords(query) {
    if (query.trim().length < 2) return ok([]);
    const res = await callFunction<{ results: { id: number; name: string }[] }>("tmdb", { path: "/search/keyword", params: { query } });
    if (!res.ok) return fail(res.error);
    return ok(res.value.results.slice(0, 8).map((k) => k.name));
  },

  async searchPeople(query) {
    if (query.trim().length < 2) return ok([]);
    const res = await callFunction<{ results: { id: number; name: string; profile_path?: string | null; known_for_department?: string | null; known_for?: { title?: string; name?: string }[] }[] }>("tmdb", {
      path: "/search/person",
      params: { query, include_adult: "false" },
    });
    if (!res.ok) return fail(res.error);
    return ok(res.value.results.slice(0, 8).map((p) => {
      const works = (p.known_for ?? []).map((w) => w.title ?? w.name).filter((t): t is string => Boolean(t)).slice(0, 2).join(", ");
      return { tmdbId: p.id, name: p.name, profilePath: p.profile_path ?? null, knownFor: [p.known_for_department, works].filter(Boolean).join(" · ") || null };
    }));
  },

  async episodes(tmdbId, season) {
    if (season !== null) {
      const res = await callFunction<{ episodes?: { episode_number: number }[] }>("tmdb", { path: `/tv/${tmdbId}/season/${season}` });
      if (!res.ok) return fail(res.error);
      return ok((res.value.episodes ?? []).map((e): EpisodeRef => ({ season, episode: e.episode_number })));
    }
    const show = await callFunction<{ seasons?: { season_number: number; episode_count: number }[] }>("tmdb", { path: `/tv/${tmdbId}` });
    if (!show.ok) return fail(show.error);
    // Season 0 holds specials; the whole show means the regular seasons.
    return ok(
      (show.value.seasons ?? [])
        .filter((s) => s.season_number > 0)
        .flatMap((s) => Array.from({ length: s.episode_count }, (_, i): EpisodeRef => ({ season: s.season_number, episode: i + 1 }))),
    );
  },

  async showStatus(tmdbId) {
    type Ep = { season_number: number; episode_number: number; name?: string; air_date?: string } | null;
    const res = await callFunction<{
      status?: string;
      in_production?: boolean;
      seasons?: { season_number: number; episode_count: number; name?: string; poster_path?: string | null }[];
      last_episode_to_air?: Ep;
      next_episode_to_air?: Ep;
    }>("tmdb", { path: `/tv/${tmdbId}` });
    if (!res.ok) return fail(res.error);
    const ref = (e: Ep | undefined) =>
      e ? { season: e.season_number, episode: e.episode_number, name: e.name ?? null, airDate: e.air_date ?? null } : null;
    const status: ShowStatus = {
      status: res.value.status ?? null,
      running: res.value.in_production ?? !["Ended", "Canceled"].includes(res.value.status ?? ""),
      seasons: (res.value.seasons ?? [])
        .filter((s) => s.season_number > 0)
        .map((s) => ({ season: s.season_number, episodes: s.episode_count, name: s.name ?? null, posterPath: s.poster_path ?? null })),
      specials: (res.value.seasons ?? []).find((s) => s.season_number === 0)?.episode_count ?? 0,
      last: ref(res.value.last_episode_to_air),
      next: ref(res.value.next_episode_to_air),
    };
    return ok(status);
  },

  async season(tmdbId, season) {
    const key = `${tmdbId}:${season}`;
    const hit = seasonCache.get(key);
    if (hit) return ok(hit);
    const res = await callFunction<{
      name?: string;
      overview?: string;
      air_date?: string | null;
      poster_path?: string | null;
      episodes?: { episode_number: number; name?: string; overview?: string; air_date?: string | null; runtime?: number | null; still_path?: string | null }[];
    }>("tmdb", { path: `/tv/${tmdbId}/season/${season}` });
    if (!res.ok) return fail(res.error);
    const detail: SeasonDetail = {
      season,
      name: res.value.name ?? null,
      overview: res.value.overview || null,
      airDate: res.value.air_date ?? null,
      posterPath: res.value.poster_path ?? null,
      episodes: (res.value.episodes ?? []).map((e) => ({
        season,
        episode: e.episode_number,
        name: e.name ?? null,
        overview: e.overview || null,
        airDate: e.air_date || null,
        runtime: e.runtime ?? null,
        stillPath: e.still_path ?? null,
      })),
    };
    seasonCache.set(key, detail);
    return ok(detail);
  },

  async scopePeople(tmdbId, season, episode) {
    type Row = { id: number; name: string; profile_path?: string | null; character?: string | null; order?: number; job?: string };
    const credit = (r: Row, role: CatalogCredit["role"], episodes: number, guest: boolean): ScopeCredit =>
      ({ tmdbId: r.id, name: r.name, role, character: role === "actor" ? r.character || null : null, order: null, profilePath: r.profile_path ?? null, episodes, guest });

    let total: number;
    let people: ScopeCredit[];
    if (episode !== null) {
      type Body = { cast?: Row[]; guest_stars?: Row[]; crew?: Row[] };
      const [res, whole] = await Promise.all([
        callFunction<Body>("tmdb", { path: `/tv/${tmdbId}/season/${season}/episode/${episode}/credits` }),
        rawCatalog.season(tmdbId, season),
      ]);
      if (!res.ok) return fail(res.error);
      if (!whole.ok) return fail(whole.error);
      total = airedCount(whole.value.episodes.map((e) => e.airDate));
      people = [
        ...(res.value.cast ?? []).map((r) => credit(r, "actor", 1, false)),
        ...(res.value.guest_stars ?? []).map((r) => credit(r, "actor", 1, true)),
        ...(res.value.crew ?? []).flatMap((r) => {
          const role = crewRole(r.job);
          return role ? [credit(r, role, 1, false)] : [];
        }),
      ];
    } else {
      type Whole = Row & { total_episode_count?: number; roles?: { character?: string; episode_count?: number }[]; jobs?: { job: string; episode_count?: number }[] };
      const res = await callFunction<{ episodes?: { air_date?: string | null }[]; aggregate_credits?: { cast?: Whole[]; crew?: Whole[] } }>("tmdb", {
        path: `/tv/${tmdbId}/season/${season}`,
        params: { append_to_response: "aggregate_credits" },
      });
      if (!res.ok) return fail(res.error);
      total = airedCount((res.value.episodes ?? []).map((e) => e.air_date));
      const half = (episodes: number) => episodes * 2 < total;
      const cast = [...(res.value.aggregate_credits?.cast ?? [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999)).map((r) => {
        const episodes = r.total_episode_count ?? 1;
        return credit({ ...r, character: r.roles?.[0]?.character }, "actor", episodes, half(episodes));
      });
      // The regulars first, in billing order, then those who came by for an episode or two.
      people = [
        ...cast.filter((p) => !p.guest),
        ...cast.filter((p) => p.guest),
        ...(res.value.aggregate_credits?.crew ?? []).flatMap((r) => (r.jobs ?? []).flatMap((j) => {
          const role = crewRole(j.job);
          return role ? [credit(r, role, j.episode_count ?? 1, half(j.episode_count ?? 1))] : [];
        })).sort((a, b) => b.episodes - a.episodes),
      ];
    }

    // Once per role: someone who wrote the story and the script is one writer, with the larger of the two counts.
    const once = new Map<string, ScopeCredit>();
    for (const p of people) {
      const key = `${p.role}:${p.tmdbId}`;
      const had = once.get(key);
      if (!had) once.set(key, p);
      else if (p.episodes > had.episodes) once.set(key, { ...had, episodes: p.episodes, guest: had.guest && p.guest });
    }
    const unique = [...once.values()];
    const actors = unique.filter((p) => p.role === "actor").slice(0, MAX_SCOPE_CAST).map((p, i) => ({ ...p, order: i }));
    return ok({ total: Math.max(total, 1), people: [...actors, ...unique.filter((p) => p.role !== "actor")] });
  },

  async images(match) {
    const res = await callFunction<{ posters?: { file_path: string }[]; backdrops?: { file_path: string }[] }>("tmdb", {
      path: `/${match.kind === "TV Show" ? "tv" : "movie"}/${match.tmdbId}/images`,
      params: { include_image_language: "en,null" },
    });
    if (!res.ok) return fail(res.error);
    return ok({
      posters: (res.value.posters ?? []).slice(0, 30).map((p) => p.file_path),
      backdrops: (res.value.backdrops ?? []).slice(0, 30).map((p) => p.file_path),
    });
  },

  async pictures(of) {
    const path = "collectionId" in of ? `/collection/${of.collectionId}/images` : of.episode !== undefined ? `/tv/${of.tmdbId}/season/${of.season}/episode/${of.episode}/images` : `/tv/${of.tmdbId}/season/${of.season}/images`;
    const res = await callFunction<{ posters?: { file_path: string }[]; backdrops?: { file_path: string }[]; stills?: { file_path: string }[] }>("tmdb", { path, params: { include_image_language: "en,null" } });
    if (!res.ok) return fail(res.error);
    return ok({
      posters: (res.value.posters ?? []).slice(0, 30).map((p) => p.file_path),
      backdrops: (res.value.stills ?? res.value.backdrops ?? []).slice(0, 30).map((p) => p.file_path),
    });
  },

  async personImages(tmdbId) {
    const res = await callFunction<{ profiles?: { file_path: string }[] }>("tmdb", { path: `/person/${tmdbId}/images` });
    if (!res.ok) return fail(res.error);
    return ok((res.value.profiles ?? []).slice(0, 30).map((p) => p.file_path));
  },

  async theatres(when, region) {
    const path = when === "now" ? "/movie/now_playing" : "/movie/upcoming";
    const pages = await Promise.all([1, 2].map((page) => listHits(path, { region, page: String(page) }, "Movie")));
    if (pages.every((page) => !page.ok)) return pages[0].ok ? ok([]) : fail(pages[0].error);
    return ok(pages.flatMap((page) => (page.ok ? page.value : [])));
  },

  recommendations(match) {
    return listHits(`/${match.kind === "TV Show" ? "tv" : "movie"}/${match.tmdbId}/recommendations`, {}, match.kind);
  },

  similar(match) {
    return listHits(`/${match.kind === "TV Show" ? "tv" : "movie"}/${match.tmdbId}/similar`, {}, match.kind);
  },

  async findClosest(title, category) {
    const hits = await search(title, category ?? "Movie");
    if (!hits.ok) return hits;
    const top = hits.value[0];
    return ok(top ? ({ tmdbId: top.tmdbId, kind: top.kind } satisfies CatalogMatch) : null);
  },

  async details(match) {
    const isMovie = match.kind === "Movie";
    const res = await callFunction<Record<string, any>>("tmdb", { // eslint-disable-line @typescript-eslint/no-explicit-any
      path: `/${isMovie ? "movie" : "tv"}/${match.tmdbId}`,
      params: { append_to_response: isMovie ? "credits" : "aggregate_credits,external_ids" },
    });
    if (!res.ok) return fail(res.error);
    const d = res.value;

    const crew: { id: number; name: string; job: string; profile_path?: string | null }[] = d.credits?.crew ?? [];
    const cast: { id: number; name: string; character?: string; roles?: { character?: string }[]; order?: number; profile_path?: string | null }[] =
      (isMovie ? d.credits?.cast : d.aggregate_credits?.cast) ?? [];

    const credits: CatalogCredit[] = [
      // The whole billed cast, up to a limit so a long-running show does not save hundreds of bit parts.
      ...cast.slice(0, MAX_CAST).map((p, i): CatalogCredit => ({
        tmdbId: p.id,
        name: p.name,
        role: "actor",
        character: (isMovie ? p.character : p.roles?.[0]?.character) || null,
        order: p.order ?? i,
        profilePath: p.profile_path ?? null,
      })),
      ...(isMovie
        ? crew.flatMap((p): CatalogCredit[] => {
            const role = p.job === "Director" ? "director"
              : p.job === "Producer" || p.job === "Executive Producer" ? "producer"
              : p.job === "Screenplay" || p.job === "Writer" ? "writer" : null;
            return role ? [{ tmdbId: p.id, name: p.name, role, character: null, order: null, profilePath: p.profile_path ?? null }] : [];
          })
        : ((d.created_by ?? []) as { id: number; name: string; profile_path?: string | null }[]).map(
            (p): CatalogCredit => ({ tmdbId: p.id, name: p.name, role: "creator", character: null, order: null, profilePath: p.profile_path ?? null }),
          )),
    ];

    const details: CatalogDetails = {
      tmdbId: d.id,
      imdbId: d.imdb_id ?? d.external_ids?.imdb_id ?? null,
      category: match.kind,
      title: isMovie ? d.title : d.name,
      originalTitle: (isMovie ? d.original_title : d.original_name) || null,
      releaseDate: (isMovie ? d.release_date : d.first_air_date) || null,
      overview: d.overview || null,
      runtime: d.runtime || null,
      releaseYear: year(isMovie ? d.release_date : d.first_air_date),
      originalLanguage: d.original_language || null,
      voteAverage: d.vote_average || null,
      voteCount: d.vote_count || null,
      genres: (d.genres ?? []).map((g: Named) => g.name),
      genreList: ((d.genres ?? []) as { id: number; name: string }[]).map((g) => ({ id: g.id, name: g.name })),
      credits,
      directors: isMovie
        ? crew.filter((p) => p.job === "Director").map((p) => p.name)
        : (d.created_by ?? []).map((p: Named) => p.name),
      producers: isMovie ? crew.filter((p) => p.job === "Producer" || p.job === "Executive Producer").map((p) => p.name) : [],
      cast: cast.slice(0, 10).map((p) => p.name),
      posterPath: d.poster_path ?? null,
      backdropPath: d.backdrop_path ?? null,
      posterUrl: tmdbImageUrl(d.poster_path),
      backdropUrl: tmdbImageUrl(d.backdrop_path, "w780"),
      revenue: isMovie ? d.revenue || null : null,
      collection: isMovie ? (d.belongs_to_collection ? { id: d.belongs_to_collection.id as number, name: d.belongs_to_collection.name as string } : null) : undefined,
    };
    return ok(details);
  },

  async searchCollections(query, page = 1) {
    const res = await callFunction<{ results: { id: number; name: string; poster_path?: string | null }[] }>("tmdb", { path: "/search/collection", params: { query, page: String(page), include_adult: "false" } });
    if (!res.ok) return fail(res.error);
    return ok((res.value.results ?? []).map((c) => ({ id: c.id, name: c.name, posterPath: c.poster_path ?? null })));
  },

  async collection(id) {
    const res = await callFunction<Record<string, any>>("tmdb", { path: `/collection/${id}`, params: {} }); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!res.ok) return fail(res.error);
    const d = res.value;
    const parts = ((d.parts ?? []) as { id: number; title: string; release_date?: string | null; poster_path?: string | null }[])
      .map((p) => ({ tmdbId: p.id, title: p.title, releaseDate: p.release_date || null, posterPath: p.poster_path ?? null }))
      .sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999"));
    return ok({ id: d.id as number, name: d.name as string, overview: (d.overview as string) || null, posterPath: d.poster_path ?? null, backdropPath: d.backdrop_path ?? null, parts });
  },

  async tmdbList(id, page) {
    const res = await callFunction<{ name?: string; description?: string; items?: (SearchRow & { media_type?: string })[]; total_pages?: number }>("tmdb", { path: `/list/${id}`, params: { page: String(page) } });
    if (!res.ok) return fail(res.error);
    const items = (res.value.items ?? []).flatMap((row) => toListed(row, null) ?? []);
    return ok({ name: res.value.name ?? "", overview: res.value.description || null, items, totalPages: res.value.total_pages ?? 1 });
  },

  async keywordTitles(id, kind, sortBy, page) {
    const params: Record<string, string> = { with_keywords: String(id), page: String(page), include_adult: "false" };
    if (sortBy && SORT_BY.test(sortBy)) params.sort_by = sortBy;
    const res = await callFunction<{ results?: SearchRow[]; total_pages?: number }>("tmdb", { path: `/discover/${kind === "TV Show" ? "tv" : "movie"}`, params });
    if (!res.ok) return fail(res.error);
    return ok({ items: (res.value.results ?? []).flatMap((row) => toListed(row, kind) ?? []), totalPages: res.value.total_pages ?? 1 });
  },

  async keywordName(id) {
    const res = await callFunction<{ name?: string }>("tmdb", { path: `/keyword/${id}`, params: {} });
    if (!res.ok) return fail(res.error);
    return ok(res.value.name ?? "");
  },

  async findImdb(imdbId) {
    const res = await callFunction<{ movie_results?: SearchRow[]; tv_results?: SearchRow[] }>("tmdb", { path: `/find/${imdbId}`, params: { external_source: "imdb_id" } });
    if (!res.ok) return fail(res.error);
    const movie = res.value.movie_results?.[0];
    if (movie) return ok(toListed(movie, "Movie"));
    const show = res.value.tv_results?.[0];
    return ok(show ? toListed(show, "TV Show") : null);
  },
};

/** How long answers are kept. Most of TMDB's data changes slowly, so a day is plenty; what airs next is checked more often. */
const MINUTE = 60_000;
const SHORT_MS = 5 * MINUTE;
const DAY_MS = 24 * 60 * MINUTE;
const answers = new Map<string, { at: number; value: Promise<Result<unknown>> }>();

/**
 * Asks once and remembers the answer: in memory for this visit and, when `persist` is on, on the phone for later
 * visits too. Failures are never kept, so the next try asks again.
 */
function remember<T>(key: string, run: () => Promise<Result<T>>, ttl = SHORT_MS, persist = false): Promise<Result<T>> {
  const hit = answers.get(key);
  if (hit && Date.now() - hit.at < ttl) {
    devLog("movies", `${key}: already asked this visit`);
    return hit.value as Promise<Result<T>>;
  }
  if (persist) {
    const stored = readStored<T>(key, ttl);
    if (stored !== undefined) {
      devLog("movies", `${key}: saved on this device`);
      const value = Promise.resolve(ok(stored));
      answers.set(key, { at: Date.now(), value });
      return value;
    }
  }
  const value = run().then((res) => {
    if (!res.ok) answers.delete(key);
    else if (persist) writeStored(key, res.value);
    return res;
  });
  answers.set(key, { at: Date.now(), value });
  return value;
}

export const edgeCatalog: Catalog = {
  ...rawCatalog,
  // "details3": answers kept before the collection and the box office were added are left behind.
  details: (match) => remember(`details3:${match.kind}:${match.tmdbId}`, () => rawCatalog.details(match), DAY_MS, true),
  scopePeople: (id, season, episode) => remember(`people:${id}:${season}:${episode ?? "all"}`, () => rawCatalog.scopePeople(id, season, episode), DAY_MS),
  collection: (id) => remember(`collection:${id}`, () => rawCatalog.collection(id), 6 * 60 * MINUTE, true),
  images: (match) => remember(`images:${match.kind}:${match.tmdbId}`, () => rawCatalog.images(match), DAY_MS, true),
  pictures: (of) => remember(`pictures:${JSON.stringify(of)}`, () => rawCatalog.pictures(of), DAY_MS, true),
  personImages: (id) => remember(`personImages:${id}`, () => rawCatalog.personImages(id), DAY_MS, true),
  person: (id) => remember(`person:${id}`, () => rawCatalog.person(id), DAY_MS, true),
  personCredits: (id) => remember(`personCredits:${id}`, () => rawCatalog.personCredits(id), DAY_MS, true),
  recommendations: (match) => remember(`recs:${match.kind}:${match.tmdbId}`, () => rawCatalog.recommendations(match), 6 * 60 * MINUTE, true),
  similar: (match) => remember(`similar:${match.kind}:${match.tmdbId}`, () => rawCatalog.similar(match), 6 * 60 * MINUTE, true),
  // What aired or airs next, so it is checked a few times a day rather than on every open of Watchlist.
  // "status2": answers kept before the specials count was added are left behind.
  showStatus: (id) => remember(`status2:${id}`, () => rawCatalog.showStatus(id), 3 * 60 * MINUTE, true),
  theatres: (when, region) => remember(`theatres:${when}:${region}`, () => rawCatalog.theatres(when, region), 6 * 60 * MINUTE, true),
};
