// app/search/page.tsx
// One search over your log, your Watchlist and TMDB. Typing, the filters and Ask AI all feed the same
// results: people first as round photos, then titles as one list.
"use client";

import PageHeader from "@/components/PageHeader";
import { keepIfSame } from "@/lib/same";
import ProblemPopup from "@/components/ProblemPopup";
import { FIELD_SM as FIELD } from "@/components/ui/fields";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { searchFocus } from "@/lib/searchFocus";
import Icon from "@/components/Icon";
import RoundButton from "@/components/RoundButton";
import PersonCircle from "@/components/PersonCircle";
import SuggestTags, { type TagItem } from "@/components/SuggestTags";
import { COUNTRY_ADJECTIVES, COUNTRY_CODES, LANGUAGE_CODES, countryName, languageName } from "@/lib/domain/tagLists";
import { useRequireSession } from "@/hooks/useRequireSession";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { EMPTY_FILTER, asList, hasFilter, type LogFilter } from "@/lib/domain/askLog";
import { discover } from "@/lib/ask/discover";
import { EMPTY_PLAN, hasPlan, LANGUAGE_NAMES, type AskPlan } from "@/lib/domain/askPlan";
import { GENRES } from "@/lib/domain/home";
import { applyFilter, fuzzyMatches, normalize } from "@/lib/domain/search";
import { hasMoreAfter, placeIn, type SeasonCount } from "@/lib/domain/tv";
import { yearChoices } from "@/lib/domain/years";
import { scoreKey } from "@/lib/ports/ratings";
import type { StatRow } from "@/lib/domain/stats";
import { warmTitle } from "@/lib/handoff";
import { loadStatRows, previewHref, seenKey } from "@/lib/home/rows";
import { searchMemory, useSearchState } from "@/lib/searchMemory";
import { SearchArrow } from "@/components/ui/SearchBox";
import type { MyCollection } from "@/lib/ports/myCollections";
import { loadCollection } from "@/lib/collections";
import { seenState, type SeenState } from "@/lib/domain/passes";
import type { WantedCollection } from "@/lib/ports/wanted";
import type { BrowseSpec, CatalogHit, CatalogKind } from "@/lib/ports/catalog";
import type { WantedItem } from "@/lib/ports/wanted";
import StatusBadge from "@/components/StatusBadge";
import { services } from "@/lib/services";
import { formatScore } from "@/lib/domain/score";
import DateRangePick from "@/components/ui/DateRangePick";
import ClearX from "@/components/ui/ClearX";
import PickSelect from "@/components/ui/PickSelect";
import { FORMAT_ADDONS, PRIMARY_FORMATS } from "@/lib/domain/formats";
import { localDay, spokenDay } from "@/lib/domain/dates";
import { DATE_RANGES, limitsOf, rangeOf, type DateChoice } from "@/lib/domain/dateRange";
import { devLog } from "@/lib/devLog";

const DEBOUNCE_MS = 350;
/** Merges lists by taking one from each in turn. */
function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

const NO_MATCH = "We couldn't find a match for that.";

type Order = "default" | "newest" | "oldest" | "rating" | "lowest" | "az" | "za";
const ORDERS: { id: Order; label: string }[] = [
  { id: "default", label: "Best match" },
  { id: "newest", label: "Newest release" },
  { id: "oldest", label: "Oldest release" },
  { id: "rating", label: "Highest rated" },
  { id: "lowest", label: "Lowest rated" },
  { id: "az", label: "A–Z" },
  { id: "za", label: "Z–A" },
];

/** Country and language suggestions, built once: the name typed matches ("germany") and so does the adjective ("german"). */
const COUNTRY_TAGS: TagItem[] = COUNTRY_CODES.map((c) => ({ id: c, label: countryName(c), alias: COUNTRY_ADJECTIVES[c] }));
const LANGUAGE_TAGS: TagItem[] = LANGUAGE_CODES.map((c) => ({ id: c, label: languageName(c) }));
const FORMAT_TAGS: TagItem[] = PRIMARY_FORMATS.map((n) => ({ id: n, label: n }));
const EXTRA_TAGS: TagItem[] = FORMAT_ADDONS.map((n) => ({ id: n, label: n }));
const PROVIDER_TAGS: TagItem[] = ["Netflix", "Prime Video", "Disney+", "Max", "Apple TV+", "Hulu", "Crave", "Paramount+"].map((n) => ({ id: n, label: n }));
const GENRE_TAGS: TagItem[] = GENRES.map((g) => ({ id: g.name, label: g.name }));


/** One title in the results: from your log, your Watchlist or TMDB, shown once. */
interface Item {
  key: string;
  href: string;
  poster: string | null;
  title: string;
  year: string | null;
  kind: string;
  watched: boolean;
  wanted: boolean;
  rating: number | null;
  /** The IMDb score (TMDB's when there is none), shown after the type; null leaves it out. */
  score: number | null;
  /** Where its score is looked up: the saved title, or the kind and TMDB id. Null for things with none. */
  scoreItem: { mediaId: string | null; kind: "Movie" | "TV Show"; tmdbId: number | null; tmdbRating: number | null; releaseDate: string | null } | null;
  /** Where it ranks when several countries, languages or genres were asked for; 0 is the best group. */
  group: number;
  /** Watched more than once. */
  rewatched?: boolean;
  /** Share of a show's episodes logged, from 0 to 1, when only part of it is; "pending" until that is known, so no eye shows too early. */
  progress?: number | "pending";
  /** Where it sits among the results when it is not from TMDB's own list of titles (a collection); lower is better. */
  rank?: number;
}

interface PersonItem {
  key: string;
  name: string;
  profilePath: string | null;
  href: string;
}

interface Found {
  key: string;
  /** What the AI's plan resolved to: people found, names not found, and a note when it was loosened. */
  plan?: { people: { name: string; tmdbId: number; profilePath: string | null }[]; missing: string[]; notice: string | null };
  hits: CatalogHit[];
  groups?: Record<string, number>;
  /** Collections (film series) that matched what was typed or asked for. */
  collections?: { id: number; name: string; posterPath: string | null }[];
  people: PersonItem[];
  problem: string | null;
}

/** The title's identity across sources: type, name and year. */
const identity = (kind: string, title: string, year: string | null) => `${kind}:${normalize(title)}:${year ?? ""}`;

/** The TMDB genre id for a genre name, tolerating a partial name like "sci-fi". */
function genreId(name: string | null): number | undefined {
  if (!name) return undefined;
  const wanted = normalize(name);
  return GENRES.find((g) => normalize(g.name) === wanted)?.id ?? GENRES.find((g) => normalize(g.name).includes(wanted) || wanted.includes(normalize(g.name)))?.id;
}

/** Shows already looked up for their episode count, so each is asked about once per visit. */
const askedTotals = new Set<string>();
const totalKey = (title: string, year: string | null) => `${normalize(title)}:${year ?? ""}`;

function ResultRow({ item }: { item: Item }) {
  return (
    <li>
      <Link href={item.href} onClick={() => warmTitle(item.href, { title: item.title, posterUrl: item.poster, subtitle: item.year })} className="relative flex gap-3 rounded-3xl bg-neutral-100 p-2 dark:bg-neutral-900">
        {/* Round badges on the poster's top-right corner say it is in your log, on your Watchlist, or both. */}
        <span className="relative block w-20 shrink-0 md:w-24">
          {/* Spans the poster so each circle can take its size from the poster's width. */}
          {(item.watched || item.wanted) && (
            <span className="absolute inset-x-0 top-0 z-10 flex justify-end gap-[3%] p-[4%]">
              {/* The ring wins when a show is both partly watched and on the Watchlist. */}
              {item.wanted && typeof item.progress !== "number" && <StatusBadge kind="watchlist" />}
              {item.watched && item.progress !== "pending" && <StatusBadge kind="watched" progress={item.progress} />}
            </span>
          )}
          {item.poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.poster} alt="" loading="lazy" className="aspect-[2/3] w-full rounded-xl object-cover" />
          ) : (
            <span className="block aspect-[2/3] w-full rounded-xl bg-neutral-200 dark:bg-neutral-800" />
          )}
        </span>
        <span className="flex min-w-0 flex-col justify-center text-sm">
          <span className="font-serif text-base leading-tight">{item.title}</span>
          <span className="text-neutral-500">{[item.year, item.kind, item.score !== null ? `★ ${formatScore(item.score)}` : null].filter(Boolean).join(" · ")}</span>
        </span>
      </Link>
    </li>
  );
}

function SearchView() {
  const ready = useRequireSession();
  const [query, setQuery] = useSearchState("search.query", "");
  const [filter, setFilter] = useSearchState<LogFilter>("search.filter", EMPTY_FILTER);
  /** Custom Range was chosen, even while its dates are empty. */
  const [customDates, setCustomDates] = useState(false);
  const [order, setOrder] = useSearchState<Order>("search.order", "default");
  const [filtersOpen, setFiltersOpen] = useSearchState("search.filtersOpen", false);
  // With Ask AI on, the same box takes a question instead of searching as you type.
  const [askOn, setAskOn] = useSearchState("search.askOn", false);
  const [question, setQuestion] = useSearchState("search.question", "");
  // Any title words the AI pulled out of the question; they stand in for typed text while asking.
  const [askText, setAskText] = useSearchState("search.askText", "");
  // What the AI understood beyond the log filters; each part shows as a chip that can be removed.
  const [plan, setPlan] = useSearchState<AskPlan>("search.plan", EMPTY_PLAN);
  const [asking, setAsking] = useState(false);
  const [askProblem, setAskProblem] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [wanted, setWanted] = useState<WantedItem[]>([]);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  // Collections you have started or saved, and how far through each one you are, for the results that are collections.
  const [startedCollections, setStartedCollections] = useState<{ collectionId: number; name: string | null }[]>([]);
  const [savedCollections, setSavedCollections] = useState<WantedCollection[]>([]);
  const [collectionData, setCollectionData] = useState<Map<number, { name: string; posterPath: string | null; state: SeenState }>>(new Map());
  const [rows, setRows] = useState<StatRow[]>([]);
  // Searching inside one list only: what you have watched, or your Watchlist. Opened by the search button on those pages.
  const [scope, setScope] = useSearchState<"watched" | "watchlist" | "both" | null>("search.scope", null);
  // Searching only the collections you made, deep: their names, descriptions, and the titles, people and genres inside them.
  const [mine, setMine] = useSearchState("search.mine", false);
  const [myList, setMyList] = useState<MyCollection[] | null>(null);
  const [myStarted, setMyStarted] = useState<Set<number>>(new Set());
  // IMDb scores (the catalogue's when there is none) for the titles listed, looked up in the background.
  const [scores, setScores] = useState<Map<string, number>>(new Map());
  const requested = useRef(new Set<string>());
  // How many episodes each season of a show has aired, for the progress ring on a show you are partway through.
  const [totals, setTotals] = useState<Record<string, SeasonCount[]>>({});
  // Shows whose episode count has been looked for, found or not.
  const [doneTotals, setDoneTotals] = useState<Set<string>>(new Set());
  const progressOf = useCallback((_id: string, kind: string, title: string, year: string | null): number | "pending" | undefined => {
    if (kind !== "TV Show") return undefined;
    const key = totalKey(title, year);
    const aired = totals[key];
    // Until the count is known the eye is held back, so a half-watched show never flashes as finished.
    if (!aired) return doneTotals.has(key) ? undefined : "pending";
    // Where you are comes from the viewing added last (rows are oldest first); a whole series logged at once is the end.
    const mine = rows.filter((r) => r.category === "TV Show" && normalize(r.title) === normalize(title) && (!year || !r.releaseYear || String(r.releaseYear) === year));
    const place = placeIn(mine.at(-1) ?? null, aired);
    return hasMoreAfter(place) ? place.done / place.total : undefined;
  }, [rows, totals, doneTotals]);

  // "See all" on a person's page arrives with their TMDB id and name; the list is then their full credits.
  const params = useSearchParams();
  const idParam = Number(params.get("personId")) || null;
  const nameParam = params.get("name");
  useEffect(() => {
    if (!idParam || !nameParam) return;
    // Applied once per tap on "See all" (the person page clears the mark), so coming back from a title keeps the filters set since.
    if (sessionStorage.getItem("filme_seeall") === String(idParam)) return;
    sessionStorage.setItem("filme_seeall", String(idParam));
    Promise.resolve().then(() => {
      setFilter({ ...EMPTY_FILTER, person: nameParam });
      setQuery("");
      setAskOn(false);
      setOrder("default");
      // Opened from another page's search, so it starts over.
      setMine(false);
      setScope(null);
      setPlan(EMPTY_PLAN);
      setAskText("");
      searchMemory.keepScroll(0);
    });
    // The setters come from useSearchState and are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idParam, nameParam]);
  // A format or extra tapped on a viewing opens the search with only that set. `at` makes each tap count once.
  const formatParam = params.get("format");
  const extraParam = params.get("extra");
  const tapStamp = params.get("at");
  // Opened from Home's search pill, the field takes focus so the keyboard is up. On a computer it also takes focus unless
  // the page was opened with filters already set (from a person, a format or an extra), where the results are the point.
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!ready) return;
    const fromHome = searchFocus.take();
    const withFilters = Boolean(idParam || formatParam || extraParam);
    if (fromHome || (matchMedia("(pointer: fine)").matches && !withFilters)) inputRef.current?.focus({ preventScroll: true });
    // Only when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => {
    if ((!formatParam && !extraParam) || !tapStamp) return;
    if (sessionStorage.getItem("filme_tap") === tapStamp) return;
    sessionStorage.setItem("filme_tap", tapStamp);
    Promise.resolve().then(() => {
      setFilter({ ...EMPTY_FILTER, format: formatParam ? [formatParam] : [], extra: extraParam ? [extraParam] : [] });
      setQuery("");
      setAskOn(false);
      setOrder("default");
      setMine(false);
      setScope(null);
      setPlan(EMPTY_PLAN);
      setAskText("");
      searchMemory.keepScroll(0);
    });
    // The setters come from useSearchState and are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formatParam, extraParam, tapStamp]);
  const scopeParam = params.get("in");
  useEffect(() => {
    if ((scopeParam !== "watched" && scopeParam !== "watchlist" && scopeParam !== "collections") || !tapStamp) return;
    if (sessionStorage.getItem("filme_scope") === tapStamp) return;
    sessionStorage.setItem("filme_scope", tapStamp);
    Promise.resolve().then(() => {
      // Profile → Collections opens Search on the collections you made.
      setScope(scopeParam === "collections" ? null : scopeParam);
      setMine(scopeParam === "collections");
      searchMemory.keepScroll(0);
      setFilter(EMPTY_FILTER);
      setPlan(EMPTY_PLAN);
      setQuery("");
      setAskText("");
      setAskOn(false);
      setOrder("default");
    });
    // The setters come from useSearchState and are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeParam, tapStamp]);
  const personTmdb = idParam && filter.person === nameParam ? idParam : null;

  const q = (askOn ? askText : query).trim();
  // The typed tags and the AI's answer are the same plan, so both work whether or not Ask AI is switched on.
  const planOn = hasPlan(plan);
  // Nothing is shown until something is typed or a filter is set, so opening Filters alone lists nothing.
  const active = q.length >= 2 || hasFilter(filter) || planOn || scope !== null || mine;
  // Inside a list, the parts of a plan that your own log can answer (people, genres, languages) are checked against the log
  // itself. Anything else (countries, themes, titles) is looked up on TMDB and the list keeps what appears there too.
  // The pills combine. Not watched yet and the cinema pills need TMDB, so with them on the search reaches past your Watched and Watchlist;
  // the lists below are then made from every source that is switched on, and ranked by how many of the pills each title matches.
  const inW = scope === "watched" || scope === "both";
  const inL = scope === "watchlist" || scope === "both";
  const tmdbSide = plan.seen === "not-seen" || plan.inTheatres !== null;
  const scopeEff = tmdbSide ? null : scope;
  const planLookup = planOn && (scopeEff === "watchlist" || scopeEff === "both" || plan.countries.length > 0 || plan.keywords.length > 0 || plan.titles.length > 0 || plan.like.length > 0 || plan.providers.length > 0 || plan.inTheatres !== null || plan.maxRuntime !== null || plan.minRuntime !== null);
  const needsLookup = scopeEff === null ? planOn : planLookup;
  // Venue, format, watch dates and rewatches exist only in your log, so TMDB has nothing to say about them.
  const logOnly = Boolean(asList(filter.venue).length > 0 || asList(filter.format).length > 0 || asList(filter.extra).length > 0 || filter.dateFrom || filter.dateTo || filter.maxRating !== null || filter.rewatchesOnly);
  const kinds: CatalogKind[] = scopeEff !== null ? [] : (logOnly && !tmdbSide) || filter.category === "Concert" || filter.category === "Live Event" || filter.category === "Collection" ? [] : filter.category ? [filter.category] : ["Movie", "TV Show"];
  const searchKey = JSON.stringify([planOn ? plan : null, filter.sort, q, scopeEff, filter.category, filter.genre, filter.releaseFrom, filter.releaseTo, filter.minRating, filter.person, logOnly, personTmdb]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    Promise.all([services.wanted.list(), services.log.seen(), loadStatRows(), services.passes.collectionsSeen(), services.wanted.collections()]).then(([w, s, r, started, saved]) => {
      if (cancelled) return;
      if (started.ok) setStartedCollections(started.value);
      if (saved.ok) setSavedCollections(saved.value);
      if (w.ok) setWanted(w.value);
      if (s.ok) setSeen(new Set(s.value));
      if (r.ok) setRows((prev) => keepIfSame(prev, r.value));
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  // How far through each listed collection you are: asked only for the ones you have started and that are in the results.
  const startedIds = useMemo(() => new Set(startedCollections.map((c) => c.collectionId)), [startedCollections]);
  const needCollections = useMemo(() => {
    const matching = (name: string | null) => q.length < 2 || (!!name && normalize(name).includes(normalize(q)));
    const ids = inW
      ? startedCollections.filter((c) => matching(c.name)).map((c) => c.collectionId)
      : (found?.key === searchKey ? found.collections ?? [] : []).map((c) => c.id).filter((id) => startedIds.has(id));
    return [...new Set(ids)].slice(0, 30);
  }, [inW, startedCollections, startedIds, found, searchKey, q]);
  useEffect(() => {
    const missing = needCollections.filter((id) => !collectionData.has(id));
    if (missing.length === 0) return;
    let cancelled = false;
    Promise.all(missing.map((id) => loadCollection(id))).then((res) => {
      if (cancelled) return;
      setCollectionData((now) => {
        const next = new Map(now);
        for (const r of res) if (r.ok) next.set(r.value.detail.id, { name: r.value.detail.name, posterPath: r.value.detail.posterPath, state: seenState(r.value.passes) });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [needCollections, collectionData]);

  // Titles and people from TMDB, and people already in your log.
  useEffect(() => {
    if (!ready || !active || mine || (scopeEff !== null && !needsLookup)) return;
    // The same search again shows what it found before, with no new requests.
    const kept = searchMemory.results<Found>(searchKey);
    if (kept) {
      devLog("search", `"${q}": the same search as before, so its ${kept.hits.length} titles are shown again`);
      Promise.resolve().then(() => setFound(kept));
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const personName = filter.person?.trim() || (q.length >= 2 ? q : "");
      const [tmdbPeople, ownPicks] = personName.length >= 2
        ? await Promise.all([services.catalog.searchPeople(personName), services.browse.searchPeople(personName)])
        : [null, null];
      const people: PersonItem[] = [];
      const taken = new Set<number>();
      for (const p of ownPicks?.ok ? ownPicks.value : []) {
        if (p.tmdbId !== null) taken.add(p.tmdbId);
        people.push({ key: `own:${p.personId ?? p.tmdbId}`, name: p.name, profilePath: p.profilePath, href: p.personId ? `/person/?id=${p.personId}` : `/person/?tmdb=${p.tmdbId}` });
      }
      for (const p of tmdbPeople?.ok ? tmdbPeople.value : []) {
        if (!taken.has(p.tmdbId)) people.push({ key: `tmdb:${p.tmdbId}`, name: p.name, profilePath: p.profilePath, href: `/person/?tmdb=${p.tmdbId}` });
      }

      const personId = filter.person && tmdbPeople?.ok ? tmdbPeople.value[0]?.tmdbId : undefined;
      const gid = genreId(filter.genre);
      // A person opened with "See all" lists their whole credit list; the filters narrow it here.
      const credits = personTmdb !== null && kinds.length > 0 ? await services.catalog.personCredits(personTmdb) : null;
      const creditResult = credits
        ? credits.ok
          ? {
              ok: true as const,
              value: credits.value.filter((h) => {
                const year = Number(h.year);
                if (!kinds.includes(h.kind)) return false;
                if (gid !== undefined && h.genreIds && !h.genreIds.includes(gid)) return false;
                if (filter.releaseFrom !== null && (!year || year < filter.releaseFrom)) return false;
                if (filter.releaseTo !== null && (!year || year > filter.releaseTo)) return false;
                if (filter.minRating !== null && (h.voteAverage ?? 0) < filter.minRating) return false;
                if (q.length >= 2 && !normalize(h.title).includes(normalize(q))) return false;
                return true;
              }),
            }
          : credits
        : null;
      // An AI plan looks people, themes and titles up first, then lists what fits.
      if (needsLookup && !creditResult) {
        const out = await discover({
          plan, filter, kinds: scopeEff !== null ? (filter.category === "Movie" || filter.category === "TV Show" ? [filter.category] : ["Movie", "TV Show"]) : kinds, catalog: services.catalog, genreId,
          lookupPerson: async (name) => {
            const own = await services.browse.searchPeople(name);
            const mine = own.ok ? own.value.find((p) => p.tmdbId !== null) : undefined;
            if (mine && mine.tmdbId !== null) return { tmdbId: mine.tmdbId, name: mine.name, profilePath: mine.profilePath };
            const res = await services.catalog.searchPeople(name);
            const top = res.ok ? res.value[0] : undefined;
            return top ? { tmdbId: top.tmdbId, name: top.name, profilePath: top.profilePath } : null;
          },
          isSeen: (h) => seen.has(seenKey(h.kind, h.tmdbId)),
        });
        if (cancelled) return;
        devLog("search", `${out.hits.length} titles and ${out.collections.length} collections for the question`, { people: out.people.map((p) => p.name), notFound: out.missing, loosened: out.notice, plan, filter });
        const result: Found = { key: searchKey, hits: out.hits, groups: out.groups, collections: out.collections, people: [], plan: { people: out.people, missing: out.missing, notice: out.notice }, problem: null };
        setFound(result);
        searchMemory.keepResults(searchKey, result);
        return;
      }
      // Film series (collections) that match the typed words, listed with the titles; TMDB cannot narrow them by genre, year, rating or person.
      const withCollections = q.length >= 2 && !creditResult && (filter.category === null || filter.category === "Collection") && !filter.genre && filter.releaseFrom === null && filter.releaseTo === null && filter.minRating === null && !filter.person && !logOnly;
      const collectionRes = withCollections ? await services.catalog.searchCollections(q) : null;
      // Your own collections whose name has the typed words, before TMDB's.
      const ownCollections = withCollections ? await myCollectionsNamed(q) : [];
      const results = creditResult ? [creditResult] : await Promise.all(kinds.map(async (kind) => {
        if (q.length >= 2) {
          // Typed titles come from TMDB's search, which has no filters, so they are narrowed here.
          const res = await services.catalog.search(q, kind, 20);
          if (!res.ok) return res;
          const narrowed = res.value.filter((h) => {
            const year = Number(h.year);
            if (gid !== undefined && h.genreIds && !h.genreIds.includes(gid)) return false;
            if (filter.releaseFrom !== null && (!year || year < filter.releaseFrom)) return false;
            if (filter.releaseTo !== null && (!year || year > filter.releaseTo)) return false;
            return true;
          });
          return { ok: true as const, value: narrowed };
        }
        const spec: BrowseSpec = {
          kind,
          sortBy: filter.minRating !== null ? "vote_average.desc" : "popularity.desc",
          genreId: gid,
          yearFrom: filter.releaseFrom ?? undefined,
          yearTo: filter.releaseTo ?? undefined,
          minRating: filter.minRating ?? undefined,
          minVotes: filter.minRating !== null ? 200 : undefined,
          personId,
        };
        return services.catalog.browse(spec);
      }));
      if (cancelled) return;
      const failed = results.find((r) => !r.ok);
      const result: Found = {
        key: searchKey,
        // Movies and shows are mixed, best match of each first, rather than all movies and then all shows.
        hits: interleave(results.map((r) => (r.ok ? r.value : []))),
        collections: collectionRes?.ok || ownCollections.length > 0 ? [...ownCollections, ...(collectionRes?.ok ? collectionRes.value.slice(0, 6) : [])] : undefined,
        people: people.slice(0, 12),
        problem: failed && !failed.ok ? failed.error : null,
      };
      devLog("search", `"${q}": ${result.hits.length} titles, ${result.people.length} people, ${result.collections?.length ?? 0} collections`, { filter, problem: result.problem });
      setFound(result);
      // A search that failed is not kept, so it is simply tried again.
      if (!result.problem) searchMemory.keepResults(searchKey, result);
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // `kinds` and the filter fields it reads are all folded into searchKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, active, searchKey, mine]);

  /** Switching Ask AI on or off carries what was typed over, so nothing has to be typed twice. Nothing runs until Return. */
  function toggleAsk() {
    if (askOn) setQuery(question || query);
    else setQuestion(query || question);
    setAskOn(!askOn);
  }

  async function ask() {
    const text = question.trim();
    if (text.length < 3) return;
    setAsking(true);
    setAskProblem(null);
    // The same question again uses the answer it got before, so it never costs AI credits twice.
    const kept = searchMemory.answer<{ filter: LogFilter; plan: AskPlan }>(text);
    const res = kept ? { ok: true as const, value: kept } : await services.ai.askLog(text);
    if (!kept && res.ok) searchMemory.keepAnswer(text, res.value);
    if (res.ok) {
      // The question becomes ordinary filters and a plan; they show as chips, and Filters stays closed unless you open it.
      const { filter: f, plan: p } = res.value;
      setAskText(f.text ?? "");
      // People and genres live in the plan (and show as its chips) unless the question is about your own log.
      const aboutLog = Boolean(asList(f.venue).length > 0 || asList(f.format).length > 0 || asList(f.extra).length > 0 || f.dateFrom || f.dateTo || f.maxRating !== null || f.rewatchesOnly);
      setFilter({ ...f, text: null, person: aboutLog || p.people.length === 0 ? f.person : null, genre: aboutLog || p.genres.length === 0 ? f.genre : null, maxRating: f.minRating !== null && f.maxRating !== null && f.minRating > f.maxRating ? null : f.maxRating });
      setPlan(p);
      const by = p.sortBy ?? f.sort;
      setOrder(by === "newest" ? "newest" : by === "oldest" ? "oldest" : by === "rating" ? "rating" : "default");
      if (!hasFilter(f) && !hasPlan(p) && !f.text) setAskProblem(NO_MATCH);
    } else {
      // The typed words still search as they are; only a missing AI key keeps its own explanation.
      setAskText(text);
      setPlan(EMPTY_PLAN);
      setAskProblem(/key/i.test(res.error) ? res.error : NO_MATCH);
    }
    setAsking(false);
  }

  // The collections you made, with which ones you have started, loaded when My collections is switched on.
  useEffect(() => {
    if (!ready || !mine) return;
    let cancelled = false;
    void Promise.all([services.myCollections.list(), services.myCollections.started()]).then(([all, started]) => {
      if (cancelled) return;
      setMyList(all.ok ? all.value : []);
      if (started.ok) setMyStarted(new Set(started.value.map((c) => c.collectionId)));
    });
    return () => {
      cancelled = true;
    };
  }, [ready, mine]);

  // My collections: every typed word must appear somewhere in the collection (its name, description, or a title, person or
  // genre inside it); a person, genre or release years, set by hand or by the AI, must fit at least one title in it.
  const mineItems = useMemo((): Item[] => {
    if (!mine || !myList) return [];
    const words = normalize(q).split(" ").filter(Boolean);
    const people = [...(filter.person ? [filter.person] : []), ...plan.people.map((p) => p.name)].map(normalize);
    const genres = [...(filter.genre ? [filter.genre] : []), ...plan.genres].map(normalize);
    const titleWords = plan.titles.map(normalize);
    const saved = new Set(savedCollections.map((c) => c.collectionId));
    const fits = (c: MyCollection) => {
      const items = c.items.filter((i) => !i.removed);
      const named = (i: (typeof items)[number]) => [...(i.cast ?? []), ...(i.crew ?? [])].map(normalize);
      const blob = normalize([c.name, c.overview ?? "", ...items.flatMap((i) => [i.title, ...(i.genres ?? []), ...(i.cast ?? []), ...(i.crew ?? [])])].join(" "));
      if (!words.every((w) => blob.includes(w))) return false;
      if (!titleWords.every((t) => blob.includes(t))) return false;
      if (!people.every((p) => items.some((i) => named(i).some((n) => n.includes(p) || fuzzyMatches(p, n))))) return false;
      if (!genres.every((g) => items.some((i) => (i.genres ?? []).some((x) => normalize(x).includes(g))))) return false;
      if (filter.releaseFrom !== null || filter.releaseTo !== null) {
        const inRange = items.some((i) => {
          const y = Number(i.releaseDate?.slice(0, 4));
          return y > 0 && (filter.releaseFrom === null || y >= filter.releaseFrom) && (filter.releaseTo === null || y <= filter.releaseTo);
        });
        if (!inRange) return false;
      }
      const started = myStarted.has(c.id);
      if (inW && !started) return false;
      if (plan.seen === "not-seen" && started) return false;
      if (inL && !saved.has(c.id)) return false;
      return true;
    };
    const list = myList.filter(fits).map((c): Item => ({
      key: `collection:${c.id}`,
      href: `/collection/?id=${c.id}`,
      poster: tmdbImageUrl(c.items.find((i) => !i.removed && i.posterPath)?.posterPath ?? null, "w185"),
      title: c.name,
      year: null,
      kind: "Collection",
      watched: myStarted.has(c.id),
      wanted: saved.has(c.id),
      rating: null,
      score: null,
      scoreItem: null,
      group: 0,
    }));
    if (order === "az") list.sort((a, b) => a.title.localeCompare(b.title));
    if (order === "za") list.sort((a, b) => b.title.localeCompare(a.title));
    return list;
  }, [mine, myList, myStarted, q, filter, plan, inW, inL, savedCollections, order]);

  const built = useMemo((): { list: Item[]; fallback: boolean } => {
    if (mine) return { list: mineItems, fallback: false };
    if (!active) return { list: [], fallback: false };
    const wantedKeys = new Set(wanted.flatMap((w) => (w.tmdbId === null ? [] : [seenKey(w.category === "TV Show" ? "TV Show" : "Movie", w.tmdbId)])));
    const wantedNames = new Set(wanted.map((w) => `${w.category}:${normalize(w.title)}`));
    const out = new Map<string, Item>();
    const viewingCount = new Map<string, number>();
    for (const r of rows) viewingCount.set(r.mediaId, (viewingCount.get(r.mediaId) ?? 0) + 1);
    const rewatchedIds = new Set([...viewingCount].filter(([, n]) => n > 1).map(([id]) => id));

    // Your log: one entry per title, however many times it was watched.
    // With only an AI plan (no log filter or typed words) the list is what TMDB found, not your whole log.
    const logPart = inW || filter.rewatchesOnly ? true : scope === "watchlist" ? false : !planOn || logOnly;
    // Inside Watched, what your log can answer itself is checked against it; the rest must also appear in TMDB's answer.
    const fromTmdb = found?.key === searchKey ? found : null;
    const members = inW && !tmdbSide && planLookup ? new Set((fromTmdb?.hits ?? []).map((h) => identity(h.kind, h.title, h.year))) : null;
    const nameIn = (pool: string[], name: string) => pool.some((p) => normalize(p) === normalize(name) || fuzzyMatches(name, p));
    const rowFits = (row: StatRow) => {
      if (!inW || !planOn) return true;
      for (const p of plan.people) {
        const pool = p.role === "director" ? row.directors : p.role === "cast" ? [...row.actors, ...row.performers] : p.role === "writer" ? null : [...row.directors, ...row.actors, ...row.performers];
        if (pool && !nameIn(pool, p.name)) return false;
      }
      for (const g of plan.genres) if (!row.genres.some((x) => normalize(x).includes(normalize(g)))) return false;
      if (plan.languages.length > 0 && !plan.languages.some((c) => row.language !== null && [normalize(c), normalize(languageName(c))].includes(normalize(row.language)))) return false;
      if (members && !members.has(identity(row.category, row.title, row.releaseYear ? String(row.releaseYear) : null))) return false;
      return true;
    };
    // With Watched on too, "Rewatches only" ranks rewatched titles first instead of hiding the rest.
    for (const row of logPart ? applyFilter(rows, { ...filter, rewatchesOnly: filter.rewatchesOnly && !inW, text: q.length >= 2 ? q : null }).filter(rowFits) : []) {
      if (out.has(row.mediaId)) continue;
      out.set(row.mediaId, {
        key: row.mediaId,
        href: `/title/?id=${row.mediaId}`,
        poster: tmdbImageUrl(row.posterPath, "w185"),
        title: row.title,
        year: row.releaseYear ? String(row.releaseYear) : null,
        kind: row.category,
        watched: true,
        wanted: wantedNames.has(`${row.category}:${normalize(row.title)}`),
        rating: row.rating,
        score: null,
        scoreItem: row.category === "Movie" || row.category === "TV Show" ? { mediaId: row.mediaId, kind: row.category, tmdbId: null, tmdbRating: null, releaseDate: row.releaseYear ? String(row.releaseYear) : null } : null,
        group: 0,
        rewatched: rewatchedIds.has(row.mediaId),
        progress: progressOf(row.mediaId, row.category, row.title, row.releaseYear ? String(row.releaseYear) : null),
      });
    }
    const byIdentity = new Set([...out.values()].map((i) => identity(i.kind, i.title, i.year)));

    // Your Watchlist: when typed words match, or all of it when searching inside it.
    if (inL || (scope === null && q.length >= 2 && !logOnly && !planOn)) {
      const inTmdb = inL && !tmdbSide && planOn ? new Set((fromTmdb?.hits ?? []).map((h) => `${h.kind}:${h.tmdbId}`)) : null;
      for (const w of wanted) {
        if (q.length >= 2 && !normalize(w.title).includes(normalize(q))) continue;
        if (filter.category && w.category !== filter.category) continue;
        if (inTmdb && (w.tmdbId === null || !inTmdb.has(`${w.category}:${w.tmdbId}`))) continue;
        if (scopeEff === null && (byIdentity.has(identity(w.category, w.title, null)) || [...byIdentity].some((k) => k.startsWith(`${w.category}:${normalize(w.title)}:`)))) continue;
        const kind = w.category === "TV Show" ? "TV Show" : "Movie";
        out.set(`wanted:${w.mediaId}`, {
          key: `wanted:${w.mediaId}`,
          href: w.tmdbId === null ? `/title/?id=${w.mediaId}` : previewHref(kind, w.tmdbId),
          poster: tmdbImageUrl(w.posterPath, "w185"),
          title: w.title,
          year: w.releaseDate ? w.releaseDate.slice(0, 4) : null,
          kind: w.category,
          watched: false,
          wanted: true,
          rating: null,
          score: null,
          scoreItem: w.tmdbId !== null && (w.category === "Movie" || w.category === "TV Show") ? { mediaId: null, kind: w.category, tmdbId: w.tmdbId, tmdbRating: null, releaseDate: w.releaseDate } : null,
          group: 0,
        });
      }
    }
    const covered = (kind: string, title: string, year: string | null) =>
      byIdentity.has(identity(kind, title, year)) || [...out.values()].some((i) => i.kind === kind && normalize(i.title) === normalize(title) && (i.year === null || year === null));

    // TMDB, in TMDB's order, skipping what is already listed from your own data.
    if (scopeEff === null && found?.key === searchKey) {
      for (const hit of found.hits) {
        if (covered(hit.kind, hit.title, hit.year)) continue;
        // Typed words narrow what a plan found, so a title typed beside the tags still has to match.
        if (planOn && !askOn && q.length >= 2 && !normalize(hit.title).includes(normalize(q))) continue;
        const key = seenKey(hit.kind, hit.tmdbId);
        out.set(key, {
          key,
          href: previewHref(hit.kind, hit.tmdbId),
          poster: hit.posterUrl,
          title: hit.title,
          year: hit.year,
          kind: hit.kind,
          watched: seen.has(key),
          wanted: wantedKeys.has(key),
          rating: null,
          score: hit.voteAverage ? Math.round(hit.voteAverage * 10) / 10 : null,
          scoreItem: { mediaId: null, kind: hit.kind, tmdbId: hit.tmdbId, tmdbRating: hit.voteAverage ?? null, releaseDate: hit.releaseDate ?? null },
          group: found.groups?.[key] ?? 0,
          progress: seen.has(key) ? progressOf(key, hit.kind, hit.title, hit.year) : undefined,
        });
      }
    }

    // Collections: those TMDB found for the typed words or the question, the ones you have started (when searching what you watched)
    // and the ones you saved (when searching your Watchlist). A name that has the typed word in it ranks above the plain title matches.
    const rankName = (name: string) => {
      const n = normalize(name);
      const t = normalize(q);
      return t.length < 2 ? 5 : n.startsWith(t) || n.split(" ").includes(t) ? -1 : n.includes(t) ? 3 : 8;
    };
    const nameFits = (name: string | null) => q.length < 2 || (!!name && normalize(name).includes(normalize(q)));
    const addCollection = (c: { id: number; name: string; posterPath: string | null }) => {
      if (out.has(`collection:${c.id}`)) return;
      const data = collectionData.get(c.id);
      const started = startedIds.has(c.id);
      out.set(`collection:${c.id}`, {
        key: `collection:${c.id}`,
        href: `/collection/?id=${c.id}`,
        poster: tmdbImageUrl(c.posterPath ?? data?.posterPath ?? null, "w185"),
        title: c.name,
        year: null,
        kind: "Collection",
        watched: started,
        wanted: savedCollections.some((s) => s.collectionId === c.id),
        rating: null,
        score: null,
        scoreItem: null,
        group: 0,
        // The eye waits for how far through you are, so a collection you are partway through never shows as finished.
        progress: data ? (data.state.kind === "ring" ? data.state.progress : undefined) : started ? "pending" : undefined,
        rank: rankName(c.name),
      });
    };
    if (scopeEff === null && found?.key === searchKey) for (const c of found.collections ?? []) addCollection(c);
    if (inW && (filter.category === null || filter.category === "Collection") && !logOnly) for (const c of startedCollections) if (nameFits(c.name)) addCollection({ id: c.collectionId, name: c.name ?? collectionData.get(c.collectionId)?.name ?? "Collection", posterPath: collectionData.get(c.collectionId)?.posterPath ?? null });
    if (inL && (filter.category === null || filter.category === "Collection")) for (const c of savedCollections) if (nameFits(c.name)) addCollection({ id: c.collectionId, name: c.name, posterPath: c.posterPath });

    // The IMDb score (the catalogue's until it arrives) replaces what each title came with.
    const list = [...out.values()].map((i) => ({ ...i, score: (i.scoreItem ? scores.get(scoreKey(i.scoreItem)) : undefined) ?? i.score }));
    // The chosen sort applies inside each group (titles matching the most typed countries, languages and genres first).
    const within = (a: Item, b: Item) =>
      order === "newest" ? (b.year ?? "").localeCompare(a.year ?? "")
      : order === "oldest" ? (a.year ?? "9999").localeCompare(b.year ?? "9999")
      : order === "rating" ? (b.score ?? -1) - (a.score ?? -1)
      // Unrated titles go last, whichever way round.
      : order === "lowest" ? (a.score ?? 99) - (b.score ?? 99)
      : order === "az" ? a.title.localeCompare(b.title)
      : order === "za" ? b.title.localeCompare(a.title)
      : 0;
    // Otherwise they stay in order of how well they matched; whether you have seen one does not move it.
    // Where TMDB listed a title is where it ranks, whether or not you have watched or bookmarked it; titles it did not return go after.
    const tmdbRank = new Map((fromTmdb?.hits ?? []).map((h, i) => [identity(h.kind, h.title, h.year), i] as const));
    const rankOf = (i: Item) => i.rank ?? tmdbRank.get(identity(i.kind, i.title, i.year)) ?? Number.MAX_SAFE_INTEGER;
    // Not watched yet really means that, whichever list a title came from.
    const pool = plan.seen === "not-seen" ? list.filter((i) => !i.watched) : plan.seen === "seen" ? list.filter((i) => i.watched) : list;
    // Each pill that is on is a test. Titles passing every one are the results; only when there are none are the ones passing fewer shown, best first.
    const cinemaNames = new Set((fromTmdb?.hits ?? []).map((h) => identity(h.kind, h.title, h.year)));
    const pills: ((i: Item) => boolean)[] = [
      ...(inW ? [(i: Item) => i.watched] : []),
      ...(inL ? [(i: Item) => i.wanted] : []),
      ...(plan.seen === "not-seen" ? [(i: Item) => !i.watched] : []),
      ...(filter.rewatchesOnly ? [(i: Item) => i.rewatched === true] : []),
      ...(plan.inTheatres !== null ? [(i: Item) => cinemaNames.has(identity(i.kind, i.title, i.year))] : []),
    ];
    const scored = pool.map((item) => ({ item, n: pills.filter((fits) => fits(item)).length }));
    const exact = scored.filter((x) => x.n === pills.length);
    const fallback = pills.length > 0 && exact.length === 0 && scored.some((x) => x.n > 0);
    const shown = pills.length === 0 ? scored : exact.length > 0 ? exact : scored.filter((x) => x.n > 0);
    const list2 = shown.map((x, index) => ({ ...x, index })).sort((a, b) => b.n - a.n || a.item.group - b.item.group || within(a.item, b.item) || rankOf(a.item) - rankOf(b.item) || a.index - b.index).map((x) => x.item);
    return { list: list2, fallback };
  }, [mine, mineItems, active, rows, filter, q, wanted, seen, found, searchKey, order, logOnly, planOn, askOn, progressOf, scope, scopeEff, inW, inL, tmdbSide, planLookup, plan, scores, collectionData, startedCollections, savedCollections, startedIds]);
  const items = built.list;

  // Where you had scrolled to comes back whenever Search opens with what it held, not only with Back. The list is rebuilt from
  // what was kept first, so the page keeps trying until it is tall enough to scroll there.
  useEffect(() => {
    if (!ready) return;
    const target = searchMemory.scroll();
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restore = () => {
      if (target <= 0) return;
      const tall = document.documentElement.scrollHeight >= target + window.innerHeight;
      if (tall || tries >= 30) window.scrollTo(0, target);
      if (!tall && tries++ < 30) timer = setTimeout(restore, 100);
    };
    restore();
    const onScroll = () => searchMemory.keepScroll(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [ready]);

  // IMDb scores for what is listed: saved ones come back at once, and a few missing ones are looked up in the background.
  useEffect(() => {
    const fresh = items.slice(0, 40).filter((i) => i.scoreItem && !requested.current.has(i.key));
    if (fresh.length === 0) return;
    for (const i of fresh) requested.current.add(i.key);
    void services.ratings
      .scores(fresh.flatMap((i) => (i.scoreItem ? [i.scoreItem] : [])), { fill: 10, onScore: (key, score) => setScores((m) => new Map(m).set(key, score)) })
      .then((m) => setScores((now) => new Map([...m, ...now])));
  }, [items]);

  // The aired episodes per season of any show in the results you have logged: saved per show, so only a show with a new episode is asked about again.
  useEffect(() => {
    const shows = items.filter((i) => i.kind === "TV Show" && i.watched).slice(0, 60).filter((i) => !askedTotals.has(totalKey(i.title, i.year)));
    if (shows.length === 0) return;
    for (const show of shows) askedTotals.add(totalKey(show.title, show.year));
    void services.progress.airedSeasons(shows.map((i) => ({ title: i.title, year: i.year, tmdbId: i.key.startsWith("TV Show:") ? Number(i.key.split(":")[1]) || null : null }))).then((map) => {
      if (map.size > 0) setTotals((t) => ({ ...t, ...Object.fromEntries(map) }));
    }).finally(() => setDoneTotals((d) => new Set([...d, ...shows.map((i) => totalKey(i.title, i.year))])));
  }, [items]);

  if (!ready) return null;

  const current = !mine && found?.key === searchKey ? found : null;
  const loading = mine ? myList === null : active && (kinds.length > 0 || (scopeEff !== null && needsLookup)) && !current;
  const dates: DateChoice = { range: customDates ? "custom" : rangeOf(filter.dateFrom ?? "", filter.dateTo ?? "", localDay()), from: filter.dateFrom ?? "", to: filter.dateTo ?? "" };
  // Every part of the filter shows as a chip with an x, so a date or a venue can be taken out without clearing the rest.
  const filterChips: { key: string; label: string; remove: () => void }[] = [
    ...(filter.category ? [{ key: "category", label: filter.category, remove: () => set({ category: null }) }] : []),
    ...(filter.genre ? [{ key: "genre", label: filter.genre, remove: () => set({ genre: null }) }] : []),
    ...(filter.person ? [{ key: "person", label: `with ${filter.person}`, remove: () => set({ person: null }) }] : []),
    ...asList(filter.venue).map((v) => ({ key: `venue:${v}`, label: `at ${v}`, remove: () => set({ venue: asList(filter.venue).filter((x) => x !== v) }) })),
    ...asList(filter.format).map((v) => ({ key: `format:${v}`, label: v, remove: () => set({ format: asList(filter.format).filter((x) => x !== v) }) })),
    ...asList(filter.extra).map((v) => ({ key: `extra:${v}`, label: v, remove: () => set({ extra: asList(filter.extra).filter((x) => x !== v) }) })),
    ...(filter.minRating !== null ? [{ key: "min", label: `★ ${formatScore(filter.minRating)}+`, remove: () => set({ minRating: null }) }] : []),
    ...(filter.maxRating !== null ? [{ key: "max", label: `★ up to ${formatScore(filter.maxRating)}`, remove: () => set({ maxRating: null }) }] : []),
    ...(filter.releaseFrom !== null || filter.releaseTo !== null ? [{ key: "released", label: filter.releaseFrom === filter.releaseTo ? `${filter.releaseFrom}` : `${filter.releaseFrom ?? "…"}–${filter.releaseTo ?? "…"}`, remove: () => set({ releaseFrom: null, releaseTo: null }) }] : []),
    ...(dates.range && dates.range !== "custom" ? [{ key: "range", label: DATE_RANGES.find((r) => r.id === dates.range)?.label ?? "", remove: () => set({ dateFrom: null, dateTo: null }) }] : []),
    ...(dates.range === "custom" && filter.dateFrom ? [{ key: "from", label: `from ${spokenDay(filter.dateFrom)}`, remove: () => set({ dateFrom: null }) }] : []),
    ...(dates.range === "custom" && filter.dateTo ? [{ key: "to", label: `to ${spokenDay(filter.dateTo)}`, remove: () => set({ dateTo: null }) }] : []),
    ...(filter.rewatchesOnly ? [{ key: "rewatch", label: "rewatches", remove: () => set({ rewatchesOnly: false }) }] : []),
  ];
  const drop = (patch: Partial<AskPlan>) => setPlan({ ...plan, ...patch });
  const personLink = (name: string) => {
    const hit = current?.plan?.people.find((p) => normalize(p.name) === normalize(name));
    return hit ? `/person/?tmdb=${hit.tmdbId}` : undefined;
  };
  const planChips: { key: string; label: string; href?: string; image?: string | null; remove: () => void }[] = !planOn ? [] : [
    ...plan.people.map((p) => ({ key: `p:${p.name}`, label: p.role === "director" ? `Directed by ${p.name}` : p.role === "writer" ? `Written by ${p.name}` : p.name, href: p.tmdbId ? `/person/?tmdb=${p.tmdbId}` : personLink(p.name), image: p.profilePath ?? current?.plan?.people.find((x) => x.tmdbId === p.tmdbId)?.profilePath ?? null, remove: () => drop({ people: plan.people.filter((x) => x !== p) }) })),
    ...plan.titles.map((t) => ({ key: `t:${t}`, label: t, remove: () => drop({ titles: plan.titles.filter((x) => x !== t) }) })),
    ...plan.like.map((t) => ({ key: `l:${t}`, label: `Like ${t}`, remove: () => drop({ like: plan.like.filter((x) => x !== t) }) })),
    ...plan.genres.map((g) => ({ key: `g:${g}`, label: g, remove: () => drop({ genres: plan.genres.filter((x) => x !== g) }) })),
    ...plan.languages.map((l) => ({ key: `lang:${l}`, label: LANGUAGE_NAMES[l] ?? l.toUpperCase(), remove: () => drop({ languages: plan.languages.filter((x) => x !== l) }) })),
    ...plan.countries.map((c) => ({ key: `c:${c}`, label: countryName(c), remove: () => drop({ countries: plan.countries.filter((x) => x !== c) }) })),
    ...plan.keywords.map((k) => ({ key: `k:${k}`, label: k, remove: () => drop({ keywords: plan.keywords.filter((x) => x !== k) }) })),
    ...(plan.sortBy && plan.sortBy !== "popular" ? [{ key: "sort", label: plan.sortBy === "oldest" ? "Oldest release" : plan.sortBy === "newest" ? "Newest release" : "Best rated", remove: () => { drop({ sortBy: null }); setOrder("default"); } }] : []),
    ...(plan.maxRuntime !== null ? [{ key: "maxrt", label: `Under ${plan.maxRuntime >= 60 && plan.maxRuntime % 60 === 0 ? `${plan.maxRuntime / 60} h` : `${plan.maxRuntime} min`}`, remove: () => drop({ maxRuntime: null }) }] : []),
    ...(plan.minRuntime !== null ? [{ key: "minrt", label: `Over ${plan.minRuntime} min`, remove: () => drop({ minRuntime: null }) }] : []),
    ...plan.providers.map((x) => ({ key: `prov:${x}`, label: `On ${x}`, remove: () => drop({ providers: plan.providers.filter((y) => y !== x) }) })),
    ...(plan.inTheatres ? [{ key: "theatres", label: plan.inTheatres === "now" ? "In cinemas now" : plan.inTheatres === "soon" ? "Coming soon" : "In cinemas now or soon", remove: () => drop({ inTheatres: null }) }] : []),
    ...(plan.seen === "not-seen" ? [{ key: "seen", label: "Not seen yet", remove: () => drop({ seen: "either" }) }] : plan.seen === "seen" ? [{ key: "seen", label: "Seen", remove: () => drop({ seen: "either" }) }] : []),
  ];
  // What sits under each tag field while the filters are open: the same picks as the black chips outside, each with its x.
  const tagsOf = (prefix: string, idOf: (value: string) => string = (v) => v): TagItem[] =>
    planChips.filter((c) => c.key.startsWith(prefix)).map((c) => ({ id: idOf(c.key.slice(prefix.length)), label: c.label, image: c.image }));
  const removeTag = (prefix: string, id: string, idOf: (value: string) => string = (v) => v) => planChips.find((c) => c.key.startsWith(prefix) && idOf(c.key.slice(prefix.length)) === id)?.remove();
  const peopleTags: TagItem[] = plan.people.flatMap((p) => {
    const chip = planChips.find((c) => c.key === `p:${p.name}`);
    return chip ? [{ id: String(p.tmdbId ?? p.name), label: chip.label, image: chip.image }] : [];
  });
  const lower = (v: string) => v.toLowerCase();
  // With the filters open, every pick shows inside the card (under its field or in the field itself); only the ones with no field of
  // their own stay out here. With the card closed, all of them sit out here as before.
  const outsideOthers = !filtersOpen;
  const outsideChips = planChips.filter((c) => !filtersOpen || c.key.startsWith("t:") || c.key.startsWith("l:"));
  // Release years: a few ahead for films not out yet; a year set some other way (by Ask AI) is kept in the list so the box can show it.
  const releaseYears = yearChoices(5);
  const yearsWith = (v: number | null) => (v !== null && !releaseYears.includes(v) ? [v, ...releaseYears] : releaseYears);
  const set = (patch: Partial<LogFilter>) => setFilter({ ...filter, ...patch });
  const num = (v: string) => (v.trim() === "" ? null : Number(v) || null);
  const minutes = (v: string) => {
    const n = num(v);
    return n === null ? null : Math.min(600, Math.max(1, Math.round(n)));
  };
  const inWatched = scope === "watched" || scope === "both";
  const inWatchlist = scope === "watchlist" || scope === "both";
  // Watched and Watchlist can be on together (either list); "not watched yet" and Watched cancel each other out.
  // The six pills are independent: any of them can be on together. Titles matching the most of them come first (see the list below).
  const toggleList = (which: "watched" | "watchlist") => {
    const watched = which === "watched" ? !inWatched : inWatched;
    const wishlist = which === "watchlist" ? !inWatchlist : inWatchlist;
    setScope(watched && wishlist ? "both" : watched ? "watched" : wishlist ? "watchlist" : null);
  };
  const toggleNotSeen = () => drop({ seen: plan.seen === "not-seen" ? "either" : "not-seen" });
  const hasNow = plan.inTheatres === "now" || plan.inTheatres === "both";
  const hasSoon = plan.inTheatres === "soon" || plan.inTheatres === "both";
  const toggleTheatres = (which: "now" | "soon") => {
    const now = which === "now" ? !hasNow : hasNow;
    const soon = which === "soon" ? !hasSoon : hasSoon;
    drop({ inTheatres: now && soon ? "both" : now ? "now" : soon ? "soon" : null });
  };
  const pill = (on: boolean) => `flex items-center gap-1.5 rounded-full px-3.5 py-1.5 ${on ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`;

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-5 px-6 pb-4 pt-0">
      <PageHeader title="Search" />

      {/* The same bar in both modes: Ask AI only changes what Return does. Ask AI and Filters are round buttons beside it, black while on. */}
      <div className="flex items-center gap-2 wide:justify-center">
        {/* Return and the arrow do the same: search (or send the question to the AI) and put the keyboard away. */}
        <form id="search-form" onSubmit={(e) => { e.preventDefault(); if (askOn) void ask(); inputRef.current?.blur(); }} className="relative min-w-0 flex-1 wide:max-w-xl">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[color-mix(in_srgb,var(--foreground)_50%,transparent)]"><Icon name="search" size={24} /></span>
          <input
            ref={inputRef}
            type={askOn ? "text" : "search"}
            value={askOn ? question : query}
            onChange={(e) => (askOn ? setQuestion(e.target.value) : setQuery(e.target.value))}
            maxLength={askOn ? 300 : undefined}
            placeholder="Search movies, shows, concerts…"
            autoComplete="off"
            enterKeyHint={askOn ? "go" : "search"}
            // 16px keeps iOS Safari from zooming the page when the field is focused.
            aria-busy={asking}
            className={`h-11 w-full rounded-full bg-neutral-100 pl-12 pr-11 text-base placeholder:text-sm transition-opacity [&::-webkit-search-cancel-button]:hidden dark:bg-neutral-800 ${asking ? "opacity-60" : ""}`}
          />
          {(askOn ? question : query) !== "" && <ClearX label="search" onClear={() => { if (askOn) setQuestion(""); else setQuery(""); inputRef.current?.focus(); }} />}
        </form>
        <RoundButton icon="sparkle" label="Ask AI" pressed={askOn} onClick={toggleAsk} />
        <RoundButton icon="filter" label={filtersOpen ? "Hide filters" : "Filters"} pressed={filtersOpen} onClick={() => setFiltersOpen((o) => !o)} />
        <SearchArrow form="search-form" filled={(askOn ? question : query).trim() !== ""} />
      </div>
      <ProblemPopup message={askProblem} onClose={() => setAskProblem(null)} />

      {filtersOpen && (
        // The options sit in one rounded card with a soft shadow, like a Watched card; the chips for what is set stay below it.
        <div className="flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_8px_24px_-8px_rgba(0,0,0,0.2),0_2px_6px_rgba(0,0,0,0.06)] dark:bg-neutral-900 dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)]">
          {/* The row is always there, so the pill appearing never pushes the options down. */}
          <div className="-mb-1 flex h-5 justify-end">
            {(hasFilter(filter) || planOn || scope !== null || mine) && (
              <button type="button" onClick={() => { setScope(null); setMine(false); setFilter(EMPTY_FILTER); setPlan(EMPTY_PLAN); setOrder("default"); setAskText(""); }} className="h-5 rounded-full bg-neutral-100 px-2.5 text-[11px] leading-5 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">Clear</button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="col-span-2 flex flex-wrap gap-2">
              <button type="button" aria-pressed={inWatched} onClick={() => toggleList("watched")} className={pill(inWatched)}>In Watched{inWatched && <Icon name="close" size={12} />}</button>
              <button type="button" aria-pressed={inWatchlist} onClick={() => toggleList("watchlist")} className={pill(inWatchlist)}>In Watchlist{inWatchlist && <Icon name="close" size={12} />}</button>
              <button type="button" aria-pressed={plan.seen === "not-seen"} onClick={toggleNotSeen} className={pill(plan.seen === "not-seen")}>Not watched yet{plan.seen === "not-seen" && <Icon name="close" size={12} />}</button>
              <button type="button" aria-pressed={filter.rewatchesOnly} onClick={() => set({ rewatchesOnly: !filter.rewatchesOnly })} className={pill(filter.rewatchesOnly)}>Rewatches only{filter.rewatchesOnly && <Icon name="close" size={12} />}</button>
              <button type="button" aria-pressed={hasNow} onClick={() => toggleTheatres("now")} className={pill(hasNow)}>In cinemas now{hasNow && <Icon name="close" size={12} />}</button>
              <button type="button" aria-pressed={hasSoon} onClick={() => toggleTheatres("soon")} className={pill(hasSoon)}>Coming soon{hasSoon && <Icon name="close" size={12} />}</button>
              <button type="button" aria-pressed={mine} onClick={() => setMine(!mine)} className={pill(mine)}>My collections{mine && <Icon name="close" size={12} />}</button>
            </div>
            <PickSelect
              label="Type"
              value={filter.category ?? ""}
              onChange={(v) => set({ category: (v || null) as LogFilter["category"] })}
              options={[{ value: "", label: "Any type" }, ...["Movie", "TV Show", "Concert", "Live Event", "Collection"].map((c) => ({ value: c, label: c }))]}
            />
            <PickSelect label="Sort by" value={order} idle="default" onChange={(v) => setOrder(v as Order)} options={ORDERS.map((o) => ({ value: o.id, label: o.label }))} />
            {/* A minimum only offers ratings up to the maximum, and the maximum only ratings from the minimum, so the two can never disagree. */}
            <PickSelect
              label="Minimum rating"
              value={filter.minRating === null ? "" : String(filter.minRating)}
              onChange={(v) => set({ minRating: v ? Number(v) : null })}
              options={[{ value: "", label: "Min. rating" }, ...[5, 6, 7, 8, 9].filter((n) => filter.maxRating === null || n <= filter.maxRating || n === filter.minRating).map((n) => ({ value: String(n), label: `★ ${n}+` }))]}
            />
            <PickSelect
              label="Maximum rating"
              value={filter.maxRating === null ? "" : String(filter.maxRating)}
              onChange={(v) => set({ maxRating: v ? Number(v) : null })}
              options={[{ value: "", label: "Max. rating" }, ...[4, 5, 6, 7, 8].filter((n) => filter.minRating === null || n >= filter.minRating || n === filter.maxRating).map((n) => ({ value: String(n), label: `★ up to ${n}` }))]}
            />
            <PickSelect
              className="col-span-2"
              clearable
              label="Released from"
              value={filter.releaseFrom === null ? "" : String(filter.releaseFrom)}
              onChange={(v) => set({ releaseFrom: v ? Number(v) : null })}
              options={[{ value: "", label: "Released from any year" }, ...yearsWith(filter.releaseFrom).filter((y) => filter.releaseTo === null || y <= filter.releaseTo || y === filter.releaseFrom).map((y) => ({ value: String(y), label: String(y), shown: `Released from ${y}` }))]}
            />
            <PickSelect
              className="col-span-2"
              clearable
              label="Released to"
              value={filter.releaseTo === null ? "" : String(filter.releaseTo)}
              onChange={(v) => set({ releaseTo: v ? Number(v) : null })}
              options={[{ value: "", label: "Released to any year" }, ...yearsWith(filter.releaseTo).filter((y) => filter.releaseFrom === null || y >= filter.releaseFrom || y === filter.releaseTo).map((y) => ({ value: String(y), label: String(y), shown: `Released to ${y}` }))]}
            />
            <div className="relative min-w-0"><input inputMode="numeric" value={plan.minRuntime ?? ""} onChange={(e) => drop({ minRuntime: minutes(e.target.value) })} placeholder="Over (minutes)" aria-label="Longer than, in minutes" className={`${FIELD} w-full${plan.minRuntime !== null ? " pr-11" : ""}`} />{plan.minRuntime !== null && <ClearX label="Over minutes" onClear={() => drop({ minRuntime: null })} />}</div>
            <div className="relative min-w-0"><input inputMode="numeric" value={plan.maxRuntime ?? ""} onChange={(e) => drop({ maxRuntime: minutes(e.target.value) })} placeholder="Under (minutes)" aria-label="Shorter than, in minutes" className={`${FIELD} w-full${plan.maxRuntime !== null ? " pr-11" : ""}`} />{plan.maxRuntime !== null && <ClearX label="Under minutes" onClear={() => drop({ maxRuntime: null })} />}</div>
            <div className="col-span-2 flex flex-col gap-3">
              <SuggestTags
                label="People"
                tags={peopleTags}
                examples={["Agnès Varda", "Wong Kar-wai", "Greta Gerwig", "Park Chan-wook", "Céline Sciamma", "Bong Joon-ho", "Claire Denis"]} placeholder="Agnès Varda…"
                search={async (text) => {
                  const res = await services.catalog.searchPeople(text);
                  return res.ok ? res.value.map((p) => ({ id: String(p.tmdbId), label: p.name, image: p.profilePath, note: p.knownFor ?? null })) : [];
                }}
                onAdd={(t) => drop({ people: [...plan.people.filter((x) => x.tmdbId !== Number(t.id)), { name: t.label, role: "any", tmdbId: Number(t.id), profilePath: t.image ?? null }] })}
                onRemove={(id) => drop({ people: plan.people.filter((p) => String(p.tmdbId ?? p.name) !== id) })}
              />
              <SuggestTags label="Genres" tags={tagsOf("g:")} options={GENRE_TAGS} showOnTap examples={GENRE_TAGS.map((g) => g.label)} placeholder="Drama, Comedy…" onAdd={(t) => drop({ genres: [...new Set([...plan.genres, t.id])] })} onRemove={(id) => removeTag("g:", id)} />
              <SuggestTags label="Countries" tags={tagsOf("c:")} options={COUNTRY_TAGS} examples={COUNTRY_TAGS.map((g) => g.label)} placeholder="France, Germany…" onAdd={(t) => drop({ countries: [...new Set([...plan.countries, t.id])] })} onRemove={(id) => removeTag("c:", id)} />
              <SuggestTags label="Languages" tags={tagsOf("lang:")} options={LANGUAGE_TAGS} examples={LANGUAGE_TAGS.map((g) => g.label)} placeholder="French, Japanese…" onAdd={(t) => drop({ languages: [...new Set([...plan.languages, t.id])] })} onRemove={(id) => removeTag("lang:", id)} />
              <SuggestTags
                label="Keywords"
                tags={tagsOf("k:", lower)}
                allowFree
                examples={["heist", "german expressionism", "road trip", "coming of age", "film noir", "time loop", "revenge"]} placeholder="heist, German expressionism…"
                search={async (text) => {
                  const res = await services.catalog.searchKeywords(text);
                  return res.ok ? res.value.map((k) => ({ id: k.toLowerCase(), label: k })) : [];
                }}
                onAdd={(t) => drop({ keywords: [...new Set([...plan.keywords, t.label])] })}
                onRemove={(id) => removeTag("k:", id, lower)}
              />
              <SuggestTags label="Streaming on" tags={tagsOf("prov:").map((t) => ({ ...t, label: t.label.replace(/^On /, "") }))} options={PROVIDER_TAGS} allowFree showOnTap max={3} maxText="Max. 3 services" examples={PROVIDER_TAGS.map((g) => g.label)} placeholder="Netflix, Crave…" onAdd={(t) => drop({ providers: [...new Set([...plan.providers, t.label])].slice(0, 3) })} onRemove={(id) => removeTag("prov:", id)} />
            </div>
            <div className="col-span-2 flex flex-col gap-3">
              <SuggestTags
                label="Venue"
                tags={asList(filter.venue).map((v) => ({ id: v, label: v }))}
                allowFree
                placeholder="Cineplex Yonge-Dundas…"
                recent={async () => {
                  const res = await services.browse.recentVenues();
                  return res.ok ? [...new Set(res.value.map((v) => v.name))].slice(0, 20).map((n) => ({ id: n, label: n })) : [];
                }}
                search={async (text) => {
                  const res = await services.browse.searchVenues(text);
                  return res.ok ? [...new Set(res.value.map((v) => v.name))].map((n) => ({ id: n, label: n })) : [];
                }}
                onAdd={(t) => set({ venue: [...new Set([...asList(filter.venue), t.label])] })}
                onRemove={(id) => set({ venue: asList(filter.venue).filter((v) => v !== id) })}
              />
              <SuggestTags label="Format" tags={asList(filter.format).map((v) => ({ id: v, label: v }))} options={FORMAT_TAGS} showOnTap allowFree examples={[...PRIMARY_FORMATS]} placeholder="IMAX…" onAdd={(t) => set({ format: [...new Set([...asList(filter.format), t.label])] })} onRemove={(id) => set({ format: asList(filter.format).filter((v) => v !== id) })} />
              <SuggestTags label="Extras" tags={asList(filter.extra).map((v) => ({ id: v, label: v }))} options={EXTRA_TAGS} showOnTap allowFree examples={[...FORMAT_ADDONS]} placeholder="3D, D-BOX…" onAdd={(t) => set({ extra: [...new Set([...asList(filter.extra), t.label])] })} onRemove={(id) => set({ extra: asList(filter.extra).filter((v) => v !== id) })} />
            </div>
            <div className="col-span-2">
              <DateRangePick what="Watched" value={dates} onChange={(next) => {
                const limits = limitsOf(next, localDay());
                setCustomDates(next.range === "custom");
                set({ dateFrom: limits.from || null, dateTo: limits.to || null });
              }} />
            </div>
          </div>
        </div>
      )}

      {((outsideOthers && (scope !== null || mine || filterChips.length > 0)) || outsideChips.length > 0 || (current?.plan?.missing.length ?? 0) > 0) && (
        <ul className="flex flex-wrap gap-2 text-xs">
          {mine && outsideOthers && (
            <li className="flex items-center gap-1 rounded-full bg-neutral-950 py-1 pl-3 pr-1 text-white dark:bg-white dark:text-neutral-950">
              <span>My collections</span>
              <button type="button" aria-label="Remove My collections" onClick={() => setMine(false)} className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 dark:bg-black/15"><Icon name="close" size={11} /></button>
            </li>
          )}
          {/* Searching inside one list; the x goes back to searching everything. */}
          {([["watched", inWatched, "In Watched"], ["watchlist", inWatchlist, "In Watchlist"]] as const).filter(([, on]) => on && outsideOthers).map(([which, , label]) => (
            <li key={which} className="flex items-center gap-1 rounded-full bg-neutral-950 py-1 pl-3 pr-1 text-white dark:bg-white dark:text-neutral-950">
              <span>{label}</span>
              <button type="button" aria-label={`Remove ${label}`} onClick={() => toggleList(which)} className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 dark:bg-black/15"><Icon name="close" size={11} /></button>
            </li>
          ))}
          {(outsideOthers ? filterChips : []).map((c) => (
            <li key={c.key} className="flex items-center gap-1 rounded-full bg-neutral-100 py-1 pl-3 pr-1 dark:bg-neutral-800">
              <span>{c.label}</span>
              <button type="button" aria-label={`Remove ${c.label}`} onClick={c.remove} className="flex h-5 w-5 items-center justify-center rounded-full bg-black/10 dark:bg-white/15"><Icon name="close" size={11} /></button>
            </li>
          ))}
          {/* Each part of the plan can be taken out; the list then updates without asking the AI again. */}
          {outsideChips.map((c) => (
            <li key={c.key} className={`flex items-center gap-1 rounded-full bg-neutral-950 py-1 pr-1 text-white dark:bg-white dark:text-neutral-950 ${c.image !== undefined ? "pl-1" : "pl-3"}`}>
              {c.image !== undefined && (tmdbImageUrl(c.image, "w185")
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={tmdbImageUrl(c.image, "w185") ?? ""} alt="" className="h-5 w-5 rounded-full object-cover" />
                : <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-500"><Icon name="user" size={11} /></span>)}
              {c.href ? <Link href={c.href}>{c.label}</Link> : <span>{c.label}</span>}
              <button type="button" aria-label={`Remove ${c.label}`} onClick={c.remove} className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 dark:bg-black/15"><Icon name="close" size={11} /></button>
            </li>
          ))}
          {current?.plan?.missing.map((m) => <li key={`missing-${m}`} className="rounded-full bg-neutral-100 px-3 py-1 text-neutral-500 dark:bg-neutral-800">Couldn&apos;t find {m}</li>)}
        </ul>
      )}
      {current?.plan?.notice && <p className="text-sm text-neutral-500">{current.plan.notice}</p>}


      {active && current && current.people.length > 0 && (
        <ul className="-mx-6 flex gap-3 overflow-x-auto px-6 pb-1" aria-label="People">
          {current.people.map((p) => <PersonCircle key={p.key} href={p.href} name={p.name} profilePath={p.profilePath} />)}
        </ul>
      )}

      <ProblemPopup message={current?.problem} onClose={() => setFound((f) => (f ? { ...f, problem: null } : f))} />

      {built.fallback && items.length > 0 && <p className="text-sm text-neutral-500">Nothing found with these filters, here&apos;s other relevant results.</p>}
      {items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {items.slice(0, personTmdb ? 400 : 80).map((item) => <ResultRow key={item.key} item={item} />)}
        </ul>
      )}

      {loading && items.length === 0 && (
        <ul className="flex flex-col gap-3" aria-label="Searching">
          {Array.from({ length: 4 }, (_, i) => <li key={i} className="skeleton h-24 rounded-2xl" />)}
        </ul>
      )}

      {active && !loading && !current?.problem && items.length === 0 && (current?.people.length ?? 0) === 0 && (
        <p className="text-sm text-neutral-500">Nothing found.</p>
      )}
      {/* Empty room below everything, so the filters at the bottom can be scrolled clear of the bar. */}
      <div aria-hidden className="h-72" />
    </main>
  );
}

/** Your own collections whose name has the typed words, with the poster chosen for each. */
async function myCollectionsNamed(q: string): Promise<{ id: number; name: string; posterPath: string | null }[]> {
  const all = await services.myCollections.list();
  if (!all.ok) return [];
  const t = normalize(q);
  const hits = all.value.filter((c) => normalize(c.name).includes(t)).slice(0, 4);
  return Promise.all(
    hits.map(async (c) => {
      const chosen = await services.images.chosen(`collection:${c.id}`);
      return { id: c.id, name: c.name, posterPath: (chosen.ok ? chosen.value.poster : undefined) ?? c.items.find((i) => !i.removed && i.posterPath)?.posterPath ?? null };
    }),
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
