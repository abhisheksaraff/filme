// supabase/functions/ai/index.ts
// Runs the user's saved AI keys for its jobs: reading a ticket, telling which saved place it is for, looking up moving holiday
// dates, wording a story, and turning a plain-language question into log filters. Keys and models are tried in their order.
import { enforceLimit, requireUser } from "../_shared/auth.ts";
import { HttpError, readJson, serve } from "../_shared/http.ts";
import { callModel, ModelError, type ModelRequest } from "../_shared/models.ts";
import { loadAiPlan, recordKeyResult } from "../_shared/providers.ts";
import {
  ASK_SHAPE,
  ASK_SYSTEM,
  HOLIDAY_SYSTEM,
  holidayShape,
  STORY_SHAPE,
  STORY_SYSTEM,
  PLACE_SHAPE,
  PLACE_SYSTEM,
  jsonShapeInstruction,
  SYSTEM_INSTRUCTION,
} from "../_shared/prompts.ts";

const DAILY_LIMIT = 150;
const MAX_TEXT_CHARS = 40_000;
const MAX_LIST_ITEMS = 400;
const CATEGORIES = ["Movie", "TV Show", "Concert", "Live Event"];

function stringList(value: unknown, name: string, maxItems = MAX_LIST_ITEMS): string[] {
  if (!Array.isArray(value) || value.length > maxItems) throw new HttpError(400, `${name} must be a list.`);
  return value.map((item) => {
    if (typeof item !== "string" || item.length > 80) throw new HttpError(400, `${name} contains an invalid entry.`);
    return item;
  });
}

/** Gemini's structured-output schema, built from the format lists the app sends. */
function geminiSchema(primaryFormats: string[], addons: string[]): Record<string, unknown> {
  const nullableString = (description: string) => ({ type: "STRING", description, nullable: true });
  return {
    type: "OBJECT",
    properties: {
      category: {
        type: "STRING",
        enum: CATEGORIES,
        description: "Inferred type of ticket/event. Null if unidentified.",
        nullable: true,
      },
      title: nullableString("The title as printed on the ticket, including format or release words such as IMAX or 4K, with OCR noise corrected. MUST be null if it cannot be identified."),
      tmdbTitle: nullableString("Only the film or show's own name as TMDB would list it, without format or release words. Null if it cannot be identified."),
      season: { type: "INTEGER", description: "Season number or null", nullable: true },
      episode: { type: "INTEGER", description: "Episode number or null", nullable: true },
      episodeTitle: nullableString("Optional episode title"),
      location: nullableString("Theater, venue, stadium or platform name"),
      address: nullableString("Full physical street address of the venue"),
      auditorium: nullableString('Screen, room, hall or stage (e.g. "Auditorium 4")'),
      date: nullableString("YYYY-MM-DD or null"),
      time: nullableString('HH:mm or "7:30 PM" or null'),
      seats: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            section: nullableString("Section for this seat"),
            row: nullableString("Row for this seat"),
            seat: nullableString("Seat number or code"),
          },
        },
        description: "Seating details for each ticket",
      },
      totalTickets: { type: "INTEGER", description: "Total ticket count or 1", nullable: true },
      primaryFormat: { type: "STRING", enum: primaryFormats, description: "Core format brand or venue type", nullable: true },
      addons: { type: "ARRAY", items: { type: "STRING", enum: addons }, description: "Tech or event modifiers" },
    },
  };
}

const PLACE_SCHEMA = {
  type: "OBJECT",
  properties: { choice: { type: "INTEGER", description: "The number of the matching place, or 0 for none of them" } },
  required: ["choice"],
};

const HOLIDAY_SCHEMA = {
  type: "OBJECT",
  properties: {
    holidays: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          slug: { type: "STRING" },
          start: { type: "STRING", description: "YYYY-MM-DD" },
          end: { type: "STRING", description: "YYYY-MM-DD" },
        },
        required: ["slug", "start", "end"],
      },
    },
  },
  required: ["holidays"],
};

const ASK_SCHEMA = {
  type: "OBJECT",
  properties: {
    text: { type: "STRING", nullable: true },
    category: { type: "STRING", enum: CATEGORIES, nullable: true },
    dateFrom: { type: "STRING", nullable: true },
    dateTo: { type: "STRING", nullable: true },
    releaseFrom: { type: "INTEGER", nullable: true },
    releaseTo: { type: "INTEGER", nullable: true },
    minRating: { type: "NUMBER", nullable: true },
    maxRating: { type: "NUMBER", nullable: true },
    format: { type: "STRING", nullable: true },
    venue: { type: "STRING", nullable: true },
    genre: { type: "STRING", nullable: true },
    person: { type: "STRING", nullable: true },
    rewatchesOnly: { type: "BOOLEAN", nullable: true },
    sort: { type: "STRING", enum: ["newest", "oldest", "rating"], nullable: true },
    extra: { type: "STRING", nullable: true },
    plan: {
      type: "OBJECT",
      properties: {
        people: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: { name: { type: "STRING" }, role: { type: "STRING", enum: ["cast", "director", "writer", "any"] } },
            required: ["name", "role"],
          },
        },
        titles: { type: "ARRAY", items: { type: "STRING" } },
        genres: { type: "ARRAY", items: { type: "STRING" } },
        languages: { type: "ARRAY", items: { type: "STRING" } },
        countries: { type: "ARRAY", items: { type: "STRING" } },
        keywords: { type: "ARRAY", items: { type: "STRING" } },
        like: { type: "ARRAY", items: { type: "STRING" } },
        collections: { type: "ARRAY", items: { type: "STRING" } },
        asCollections: { type: "BOOLEAN" },
        sortBy: { type: "STRING", enum: ["popular", "newest", "oldest", "rating"], nullable: true },
        seen: { type: "STRING", enum: ["not-seen", "seen", "either"] },
        maxRuntime: { type: "INTEGER", nullable: true },
        minRuntime: { type: "INTEGER", nullable: true },
        providers: { type: "ARRAY", items: { type: "STRING" } },
        inTheatres: { type: "STRING", enum: ["now", "soon"], nullable: true },
      },
    },
  },
};

const STORY_SCHEMA = {
  type: "OBJECT",
  properties: {
    lines: { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, text: { type: "STRING" }, stickers: { type: "ARRAY", items: { type: "STRING" } } }, required: ["id", "text", "stickers"] } },
    remarks: { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, text: { type: "STRING" } }, required: ["id", "text"] } },
    pictures: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { word: { type: "STRING" }, parts: { type: "ARRAY", items: { type: "STRING" } } }, required: ["word", "parts"] },
    },
    music: { type: "ARRAY", items: { type: "STRING" } },
    style: { type: "STRING" },
  },
  required: ["lines", "remarks", "pictures", "music", "style"],
};

interface Fact {
  id: string;
  key: string;
  say: string;
}

/** The facts the app sends: short plain text, with ids of its own making. */
function factList(value: unknown): Fact[] {
  if (!Array.isArray(value) || value.length > 40) throw new HttpError(400, "facts must be a short list.");
  return value.map((item) => {
    const { id, key, say } = (item ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || !/^[a-z0-9-]{1,60}$/i.test(id) || typeof key !== "string" || typeof say !== "string") throw new HttpError(400, "facts contains an invalid entry.");
    return { id, key: key.slice(0, 200), say: say.slice(0, 400) };
  });
}

/** Three different letters, so the pictures go somewhere new each time without being told what to be. */
function randomLetters(): string {
  const all = [..."ABCDEFGHIJKLMNOPRSTUVW"];
  return Array.from({ length: 3 }, () => all.splice(Math.floor(Math.random() * all.length), 1)[0]).join(", ");
}

/** SECURITY: the reply is untrusted text that only ever becomes a sentence or a search term, so it is trimmed and capped, and searches are stripped to plain words. */
function validateStory(data: unknown, facts: Fact[], looks: string[], musicStyles: string[]): unknown {
  const raw = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const objects = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
  const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N} '&-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
  const ids = new Set(facts.map((f) => f.id));
  const lines = objects(raw.lines).flatMap((line) => {
    // deno-lint-ignore no-control-regex
    const text = typeof line.text === "string" ? line.text.replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 240) : "";
    const stickers = (Array.isArray(line.stickers) ? line.stickers : []).map((x) => words(x, 30)).filter(Boolean).slice(0, 3);
    return typeof line.id === "string" && ids.has(line.id) && text ? [{ id: line.id, text, stickers }] : [];
  });
  const remarks = objects(raw.remarks).flatMap((x) => {
    // deno-lint-ignore no-control-regex
    const text = typeof x.text === "string" ? x.text.replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 160) : "";
    return typeof x.id === "string" && ids.has(x.id) && text ? [{ id: x.id, text }] : [];
  }).slice(0, 1);
  const pictures = objects(raw.pictures).flatMap((p) => {
    const word = words(p.word, 30);
    return word ? [{ word, parts: (Array.isArray(p.parts) ? p.parts : []).map((x) => words(x, 30)).filter(Boolean).slice(0, 2) }] : [];
  }).slice(0, 8);
  const music = (Array.isArray(raw.music) ? raw.music : []).map((m) => words(m, 40).toLowerCase()).filter((m) => musicStyles.includes(m)).slice(0, 8);
  if (pictures.length === 0) throw new ModelError("story reply was incomplete");
  // An unknown look is left out, and the app picks one itself.
  const style = typeof raw.style === "string" && looks.includes(raw.style.trim()) ? raw.style.trim() : null;
  return { lines, remarks, pictures, music, style };
}

const isoDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** SECURITY: a model reply is untrusted, so each holiday is checked before it is passed on. */
function validateHolidays(data: unknown, year: number, slugs: string[]): unknown {
  const list = (data as { holidays?: unknown })?.holidays;
  if (!Array.isArray(list)) throw new ModelError("reply had no holidays");
  const out: { slug: string; start: string; end: string }[] = [];
  for (const item of list) {
    const { slug, start, end } = (item ?? {}) as Record<string, unknown>;
    if (typeof slug !== "string" || !slugs.includes(slug) || !isoDate(start) || !isoDate(end)) continue;
    const from = Date.parse(start);
    const to = Date.parse(end);
    const startYear = Number(start.slice(0, 4));
    // The festival must begin in the requested year (or just before it) and last at most two weeks.
    if (startYear < year - 1 || startYear > year + 1 || to < from || to - from > 14 * 86_400_000) continue;
    if (!out.some((existing) => existing.slug === slug)) out.push({ slug, start, end });
  }
  if (out.length === 0) throw new ModelError("no usable holiday dates");
  return { holidays: out };
}

/** SECURITY: every list the model returns is capped and trimmed; names are only ever sent on as search text. */
const minutes = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 600 ? v : null);

function validatePlan(value: unknown): unknown {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const list = (v: unknown, max: number, pattern?: RegExp): string[] =>
    (Array.isArray(v) ? v : [])
      .filter((x): x is string => typeof x === "string")
      .map((x) => x.trim().slice(0, 80))
      .filter((x) => x && (!pattern || pattern.test(x)))
      .slice(0, max);
  const people = (Array.isArray(raw.people) ? raw.people : [])
    .map((p) => (p ?? {}) as Record<string, unknown>)
    .filter((p) => typeof p.name === "string" && p.name.trim())
    .slice(0, 5)
    .map((p) => ({ name: (p.name as string).trim().slice(0, 80), role: ["cast", "director", "writer", "any"].includes(p.role as string) ? p.role : "any" }));
  return {
    people,
    titles: list(raw.titles, 5),
    genres: list(raw.genres, 3),
    languages: list(raw.languages, 6, /^[a-z]{2}$/i).map((x) => x.toLowerCase()),
    countries: list(raw.countries, 3, /^[a-z]{2}$/i).map((x) => x.toUpperCase()),
    keywords: list(raw.keywords, 3),
    like: list(raw.like, 2),
    collections: list(raw.collections, 4),
    asCollections: raw.asCollections === true,
    sortBy: ["popular", "newest", "oldest", "rating"].includes(raw.sortBy as string) ? raw.sortBy : null,
    seen: ["not-seen", "seen"].includes(raw.seen as string) ? raw.seen : "either",
    maxRuntime: minutes(raw.maxRuntime),
    minRuntime: minutes(raw.minRuntime),
    providers: list(raw.providers, 3),
    inTheatres: raw.inTheatres === "now" || raw.inTheatres === "soon" ? raw.inTheatres : null,
  };
}

function validateAsk(data: unknown): unknown {
  if (!data || typeof data !== "object") throw new ModelError("reply was not an object");
  const raw = data as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);
  const year = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1870 && v <= 2200 ? v : null);
  const rating = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 10 ? v : null);
  return {
    text: text(raw.text),
    category: CATEGORIES.includes(raw.category as string) ? raw.category : null,
    dateFrom: isoDate(raw.dateFrom) ? raw.dateFrom : null,
    dateTo: isoDate(raw.dateTo) ? raw.dateTo : null,
    releaseFrom: year(raw.releaseFrom),
    releaseTo: year(raw.releaseTo),
    minRating: rating(raw.minRating),
    maxRating: rating(raw.maxRating),
    format: text(raw.format),
    extra: text(raw.extra),
    plan: validatePlan(raw.plan),
    venue: text(raw.venue),
    genre: text(raw.genre),
    person: text(raw.person),
    rewatchesOnly: raw.rewatchesOnly === true,
    sort: ["newest", "oldest", "rating"].includes(raw.sort as string) ? raw.sort : null,
  };
}

serve(async (req) => {
  const { userId } = await requireUser(req);
  const body = await readJson(req);
  const task = body.task === "holidays" ? "holidays" : body.task === "ask" ? "ask" : body.task === "story" ? "story" : body.task === "place" ? "place" : "extract";
  const today = typeof body.today === "string" ? body.today.slice(0, 40) : new Date().toISOString();

  let request: ModelRequest;
  let validate: (data: unknown) => unknown = (data) => data;

  if (task === "holidays") {
    const year = Number(body.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, "That year is not valid.");
    const slugs = stringList(body.slugs, "slugs", 20);
    request = {
      system: HOLIDAY_SYSTEM,
      user: `Year: ${year}\nHolidays: ${slugs.join(", ")}`,
      geminiSchema: HOLIDAY_SCHEMA,
      jsonShape: holidayShape(slugs),
    };
    validate = (data) => validateHolidays(data, year, slugs);
  } else if (task === "story") {
    const titles = stringList(body.titles, "titles", 25);
    const places = stringList(body.places, "places", 12);
    const genres = stringList(body.genres, "genres", 8);
    const decades = stringList(body.decades, "decades", 8);
    const languages = stringList(body.languages, "languages", 6);
    const formats = stringList(body.formats, "formats", 6);
    // An older app sends no list; it then gets no music styles and uses its own.
    const musicStyles = stringList(body.musicStyles ?? [], "musicStyles", 40);
    const recentPictures = stringList(body.recentPictures, "recentPictures", 24);
    // Each look is "id: what it is"; an older app sends none.
    const looks = stringList(body.styles ?? [], "styles", 24);
    const recentStyles = stringList(body.recentStyles ?? [], "recentStyles", 6);
    const remarkOn = stringList(body.remarkOn ?? [], "remarkOn", 40);
    const facts = factList(body.facts);
    const stickers = stringList(body.stickers, "stickers", 20);
    const label = typeof body.label === "string" ? body.label.slice(0, 60) : "";
    const festival = typeof body.festival === "string" ? body.festival.slice(0, 60) : "none";
    const season = typeof body.season === "string" ? body.season.slice(0, 20) : "";
    request = {
      system: STORY_SYSTEM,
      user: `Current date: ${today}\nStory: ${label}\nFacts:\n${facts.map((f) => `- id: ${f.id} | KEY: ${f.key} | ${f.say}`).join("\n") || "none"}\nRemark on: ${remarkOn.join(", ") || "none"}\nTitles watched: ${titles.join("; ") || "none"}\nGenres: ${genres.join("; ") || "none"}\nDecades released: ${decades.join("; ") || "none"}\nOriginal languages: ${languages.join("; ") || "none"}\nPlaces watched: ${places.join("; ") || "none"}\nFormats: ${formats.join("; ") || "none"}\nFestival: ${festival}\nSeason: ${season}\nStickers always available: ${stickers.join("; ") || "none"}\nLetters for the pictures: ${randomLetters()}\nRecent pictures (do not repeat): ${recentPictures.join("; ") || "none"}\nMusic styles: ${musicStyles.join("; ") || "none"}\nBackground looks:\n${looks.join("\n") || "none"}\nRecent looks: ${recentStyles.join("; ") || "none"}`,
      geminiSchema: STORY_SCHEMA,
      jsonShape: STORY_SHAPE,
    };
    validate = (data) => validateStory(data, facts, looks.map((l) => l.split(":")[0]), musicStyles);
  } else if (task === "place") {
    const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_TEXT_CHARS) : "";
    const places = Array.isArray(body.places) ? body.places : [];
    if (!text || places.length === 0 || places.length > 10 || places.some((p) => typeof p !== "string" || p.length > 200)) throw new HttpError(400, "That request is not valid.");
    request = {
      system: PLACE_SYSTEM,
      user: `Places:\n${places.map((p, i) => `${i + 1}. ${p}`).join("\n")}\n\nTicket:\n${text}`,
      geminiSchema: PLACE_SCHEMA,
      jsonShape: PLACE_SHAPE,
    };
    validate = (data) => {
      const choice = (data as { choice?: unknown } | null)?.choice;
      return { choice: typeof choice === "number" && Number.isInteger(choice) && choice >= 1 && choice <= places.length ? choice : 0 };
    };
  } else if (task === "ask") {
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question || question.length > 300) throw new HttpError(400, "Ask a question of up to 300 characters.");
    request = {
      system: ASK_SYSTEM,
      user: `Current date: ${today}\nQuestion: ${question}`,
      geminiSchema: ASK_SCHEMA,
      jsonShape: ASK_SHAPE,
    };
    validate = validateAsk;
  } else {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) throw new HttpError(400, "No ticket text was provided.");
    if (text.length > MAX_TEXT_CHARS) throw new HttpError(413, "The ticket text is too long.");
    const primaryFormats = stringList(body.primaryFormats, "primaryFormats");
    const addons = stringList(body.addons, "addons");
    request = {
      system: SYSTEM_INSTRUCTION,
      user: `Current Context ISO Date: ${today}\nExtract watch session data from:\n\n${text}`,
      geminiSchema: geminiSchema(primaryFormats, addons),
      jsonShape: jsonShapeInstruction(primaryFormats, addons),
    };
  }

  await enforceLimit(userId, "ai", DAILY_LIMIT);

  const plan = await loadAiPlan(userId);
  if (plan.length === 0) throw new HttpError(400, "No AI key is saved yet. Add one under Profile → Keys.");

  // Providers in the user's order; within one, each model in order, and for each model each key.
  // A rejected key is skipped for later models, and a missing model is skipped for later keys, so a
  // normal request costs one AI call and a failure never repeats a call that cannot succeed.
  const notes: string[] = [];
  for (const { provider, models, keys } of plan) {
    if (models.length === 0) {
      notes.push(`${provider}: no models listed`);
      continue;
    }
    const badKeys = new Set<string>();
    for (const model of models) {
      for (const key of keys) {
        if (badKeys.has(key.id)) continue;
        try {
          const data = validate(await callModel(provider, model, key.secret, request));
          await recordKeyResult(userId, key.id, true, "Worked on its last use.");
          return { data, provider, model };
        } catch (err) {
          const failure = err instanceof ModelError ? err : new ModelError("unexpected error");
          notes.push(`${provider}/${model}: ${failure.message}`);
          if (failure.kind === "key") {
            badKeys.add(key.id);
            await recordKeyResult(userId, key.id, false, failure.message);
          }
          if (failure.kind === "model") break;
        }
      }
    }
  }
  throw new HttpError(502, `Every AI attempt failed. ${notes.join("; ")}`);
});
