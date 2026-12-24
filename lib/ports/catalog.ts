// lib/ports/catalog.ts
import type { Result } from "./result";

export type CatalogKind = "Movie" | "TV Show";

/** One person's credit on a title. */
export interface CatalogCredit {
  tmdbId: number;
  name: string;
  role: "actor" | "director" | "producer" | "writer" | "creator";
  character: string | null;
  order: number | null;
  profilePath: string | null;
}

/** What the catalogue knows about a title, in the app's own field names. */
export interface CatalogDetails {
  tmdbId: number;
  imdbId: string | null;
  category: CatalogKind;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  releaseDate: string | null;
  runtime: number | null;
  releaseYear: number | null;
  originalLanguage: string | null;
  voteAverage: number | null;
  voteCount: number | null;
  genres: string[];
  genreList: { id: number; name: string }[];
  credits: CatalogCredit[];
  directors: string[];
  producers: string[];
  cast: string[];
  posterPath: string | null;
  backdropPath: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  /** For movies: what it earned worldwide in US dollars, when TMDB knows. */
  revenue?: number | null;
  /** For movies: the collection (trilogy, franchise) it belongs to, or null. */
  collection?: { id: number; name: string } | null;
}

/** A movie collection with every film in it. */
export interface CollectionDetail {
  id: number;
  name: string;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  /** In release order; films with no date yet last. A collection of your own keeps your order. */
  parts: CollectionPart[];
}

/** One title in a collection. TMDB collections hold films only; one of yours can also hold shows and custom titles. */
export interface CollectionPart {
  /** 0 for a custom title. */
  tmdbId: number;
  title: string;
  releaseDate: string | null;
  posterPath: string | null;
  /** Left out for a TMDB collection, where every part is a film. */
  kind?: "Movie" | "TV Show" | "Custom";
  /** Its place in a collection of yours, which tells it apart where tmdbId cannot (custom titles). */
  key?: number;
  /** A custom title's own id in your log. */
  mediaId?: string | null;
  /** Where the collection's link puts it, for a collection of yours read from a link. */
  linkRank?: number | null;
  /** For a collection of yours: its genres, cast, and directors or creators, so its titles can be searched by them. */
  about?: string[];
}

/** A title as a TMDB list, a keyword or an IMDb lookup gives it. */
export interface ListedTitle {
  kind: CatalogKind;
  tmdbId: number;
  title: string;
  releaseDate: string | null;
  posterPath: string | null;
}

/** One search result: enough to show a pick-list and to fetch the full details. */
export interface CatalogHit extends CatalogMatch {
  title: string;
  year: string | null;
  posterUrl: string | null;
  releaseDate?: string | null;
  genreIds?: number[];
  language?: string | null;
  voteAverage?: number | null;
}

/** A person from the catalogue with the titles they are best known for, most popular first. */
export interface CatalogPerson {
  name: string;
  biography: string | null;
  /** null when the catalogue has no IMDb page for them. */
  imdbId: string | null;
  profileUrl: string | null;
  profilePath: string | null;
  works: CatalogHit[];
}

/** A person found by name in the catalogue. */
export interface CatalogPersonHit {
  tmdbId: number;
  name: string;
  profilePath: string | null;
  /** What they do and some of what they are known for, such as "Directing · Metropolis, M"; only on search results. */
  knownFor?: string | null;
}

export interface EpisodeRef {
  season: number;
  episode: number;
}

/** One episode with what the episode page shows. */
export interface EpisodeDetail extends EpisodeRef {
  name: string | null;
  overview: string | null;
  /** YYYY-MM-DD; null while unannounced. */
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
}

/** Someone who worked on one season or one episode, as TMDB lists them. */
export interface ScopeCredit extends CatalogCredit {
  /** How many of the season's episodes they did; 1 for an episode. */
  episodes: number;
  /** Listed by TMDB as a guest star of the episode. */
  guest: boolean;
}

/** One season and all its episodes. */
export interface SeasonDetail {
  season: number;
  name: string | null;
  overview: string | null;
  airDate: string | null;
  posterPath: string | null;
  episodes: EpisodeDetail[];
}

/** How far a show has got: its seasons, and the latest and next episodes on air. */
export interface ShowStatus {
  /** TMDB's own word for it, such as "Returning Series" or "Ended". */
  status: string | null;
  /** False once the show has ended or been cancelled. */
  running: boolean;
  seasons: { season: number; episodes: number; name: string | null; posterPath: string | null }[];
  /** Episodes in season 0 (specials), which are not in `seasons`; 0 when there are none. */
  specials: number;
  last: (EpisodeRef & { name: string | null; airDate: string | null }) | null;
  next: (EpisodeRef & { name: string | null; airDate: string | null }) | null;
}

export interface CatalogMatch {
  tmdbId: number;
  kind: CatalogKind;
}

/** A browse request: what to list from the catalogue when the user has typed nothing. */
export interface BrowseSpec {
  kind: CatalogKind;
  genreId?: number;
  /** Original language, as a two-letter code. */
  language?: string;
  sortBy: "popularity.desc" | "vote_average.desc" | "primary_release_date.desc" | "primary_release_date.asc";
  minVotes?: number;
  minRating?: number;
  /** Release years, inclusive. */
  yearFrom?: number;
  yearTo?: number;
  /** A person who worked on the title (movies only; TMDB cannot filter shows this way). */
  personId?: number;
  /** Actors who must all be in the film (movies only). */
  castAll?: number[];
  /** Actors of whom any one will do (movies only). */
  castAny?: number[];
  /** Directors or writers (movies only). */
  crewAny?: number[];
  /** TMDB keyword ids (themes, moods); any one will do. */
  keywordIds?: number[];
  /** Country of origin, two letters. */
  country?: string;
  /** Runtime limits in minutes (movies only). */
  maxRuntime?: number;
  minRuntime?: number;
  /** TMDB streaming provider ids, offered by subscription in the given region. */
  providerIds?: number[];
  region?: string;
  page?: number;
}

/** Looks films and shows up in an external catalogue (TMDB). */
export interface Catalog {
  /** A few likely titles for what the user has typed so far. Only movies and shows exist on TMDB. */
  search(title: string, category: string, limit?: number): Promise<Result<CatalogHit[]>>;
  /** Best match for a title, or null when nothing fits. */
  findClosest(title: string, category: string | null): Promise<Result<CatalogMatch | null>>;
  /** Titles that fit a genre, language and quality filter. */
  browse(spec: BrowseSpec): Promise<Result<CatalogHit[]>>;
  /** Titles the catalogue suggests for people who liked this one. */
  recommendations(match: CatalogMatch): Promise<Result<CatalogHit[]>>;
  /** Titles that share genres and themes with this one; a weaker list that still has an answer when there are no recommendations. */
  similar(match: CatalogMatch): Promise<Result<CatalogHit[]>>;
  person(tmdbId: number, fresh?: boolean): Promise<Result<CatalogPerson>>;
  /** Every movie and show a person is credited on, best known first, for the "See all" list. */
  personCredits(tmdbId: number): Promise<Result<CatalogHit[]>>;
  /** The people credited most often alongside this person, from their best-known titles. */
  relatedPeople(tmdbId: number): Promise<Result<CatalogPersonHit[]>>;
  /** The best-matching TMDB keyword for a theme or mood, or null. */
  findKeyword(name: string): Promise<Result<number | null>>;
  /** TMDB keywords whose name fits what has been typed, best first. */
  searchKeywords(query: string): Promise<Result<string[]>>;
  /** A few people whose name fits what has been typed. */
  searchPeople(query: string): Promise<Result<CatalogPersonHit[]>>;
  /** Every episode of one season, or of the whole show when season is null. */
  episodes(tmdbId: number, season: number | null): Promise<Result<EpisodeRef[]>>;
  showStatus(tmdbId: number): Promise<Result<ShowStatus>>;
  /** A season's episodes with names, stills, runtimes and air dates. Kept for the rest of the session. */
  season(tmdbId: number, season: number): Promise<Result<SeasonDetail>>;
  /** The cast, guest stars, directors, writers and producers of one episode, or of a whole season when episode is null. */
  scopePeople(tmdbId: number, season: number, episode: number | null, fresh?: boolean): Promise<Result<ScopeCredit[]>>;
  /** Poster and cover paths available for a title. */
  images(match: CatalogMatch): Promise<Result<{ posters: string[]; backdrops: string[] }>>;
  /** Posters and covers for a collection, a season or an episode (an episode's covers are its stills). */
  pictures(of: { collectionId: number } | { tmdbId: number; season: number; episode?: number }): Promise<Result<{ posters: string[]; backdrops: string[] }>>;
  /** Every profile picture TMDB has for a person, best first, as TMDB image paths. */
  personImages(tmdbId: number): Promise<Result<string[]>>;
  /** Films in cinemas now, or opening soon, in a country. */
  theatres(when: "now" | "soon", region: string): Promise<Result<CatalogHit[]>>;
  /** `fresh` asks again even when the answer is still kept on the phone. */
  details(match: CatalogMatch, fresh?: boolean): Promise<Result<CatalogDetails>>;
  /** Collections whose name fits the text, for discovery. */
  searchCollections(query: string, page?: number): Promise<Result<{ id: number; name: string; posterPath: string | null }[]>>;
  /** A TMDB movie collection with its films, in release order. */
  collection(id: number, fresh?: boolean): Promise<Result<CollectionDetail>>;
  /** One page of a public TMDB list made by someone, in the order they set. */
  tmdbList(id: number, page: number): Promise<Result<{ name: string; overview: string | null; items: ListedTitle[]; totalPages: number }>>;
  /** One page of the movies or shows tagged with a TMDB keyword, in the order asked for. */
  keywordTitles(id: number, kind: CatalogKind, sortBy: string | null, page: number): Promise<Result<{ items: ListedTitle[]; totalPages: number }>>;
  keywordName(id: number): Promise<Result<string>>;
  /** The movie or show with this IMDb id, or null when TMDB has none. */
  findImdb(imdbId: string): Promise<Result<ListedTitle | null>>;
}
