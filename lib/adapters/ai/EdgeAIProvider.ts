// lib/adapters/ai/EdgeAIProvider.ts
// Sends ticket text to the `ai` Edge Function, which holds the keys and picks the model.
import { styleById } from "@/lib/domain/storyStyles";
import { normalizePlan } from "@/lib/domain/askPlan";
import { normalizeFilter } from "@/lib/domain/askLog";
import type { MovingDates } from "@/lib/domain/holidays";
import { DEFAULT_EXTRACTED_DATA, isBlankTicket, normalizeExtraction, type ExtractedData } from "@/lib/domain/extraction";
import { FORMAT_ADDONS, PRIMARY_FORMATS } from "@/lib/domain/formats";
import type { AiProvider } from "@/lib/ports/ai";
import { fail, ok, type Result } from "@/lib/ports/result";
import { callFunction } from "../supabase/functions";
import { devLog } from "@/lib/devLog";

// Remembers answers by text so re-opening or re-rendering a scan never spends another AI request.
const cache = new Map<string, Promise<Result<ExtractedData>>>();

async function read(text: string): Promise<Result<ExtractedData>> {
  const res = await callFunction<{ data: unknown }>("ai", {
    text,
    primaryFormats: PRIMARY_FORMATS,
    addons: FORMAT_ADDONS,
    today: new Date().toISOString(),
  });
  if (!res.ok) return fail(res.error);
  // SECURITY: the reply is model output, so it is validated and cleaned before the app trusts it.
  const data = normalizeExtraction(res.value.data ?? DEFAULT_EXTRACTED_DATA, text);
  devLog("scan", "the AI answered", res.value.data);
  devLog("scan", "used after checking", data);
  return ok(data);
}

/** Now and then the AI answers with nothing at all; it is asked once more, and an empty answer never counts as a ticket. */
async function request(text: string): Promise<Result<ExtractedData>> {
  const first = await read(text);
  if (!first.ok || !isBlankTicket(first.value)) return first;
  devLog("scan", "nothing was read from the ticket, so the AI is asked once more");
  const second = await read(text);
  if (!second.ok || !isBlankTicket(second.value)) return second;
  return fail("The ticket could not be read this time. Rescan it, or fill in the details by hand.");
}

export const edgeAiProvider: AiProvider = {
  extractTicket(text, fresh) {
    if (fresh) cache.delete(text);
    const cached = cache.get(text);
    if (cached) {
      devLog("scan", "the same ticket as before, so its earlier answer is used");
      return cached;
    }
    const pending = request(text).then((result) => {
      if (!result.ok) cache.delete(text); // let a failed attempt be retried
      return result;
    });
    cache.set(text, pending);
    return pending;
  },

  async pickPlace(ticket, places) {
    const res = await callFunction<{ data: { choice?: unknown } | null }>("ai", { task: "place", text: ticket, places: places.map((p) => [p.name, p.address].filter(Boolean).join(", ").slice(0, 200)) });
    if (!res.ok) return fail(res.error);
    // SECURITY: the answer is only ever a position in the list that was sent; anything else means none of them.
    const choice = res.value.data?.choice;
    return ok(typeof choice === "number" && Number.isInteger(choice) && choice >= 1 && choice <= places.length ? choice - 1 : null);
  },

  async holidayDates(year, slugs) {
    const res = await callFunction<{ data: { holidays?: { slug: string; start: string; end: string }[] } }>("ai", {
      task: "holidays",
      year,
      slugs,
    });
    if (!res.ok) return fail(res.error);
    const dates: MovingDates = {};
    for (const item of res.value.data?.holidays ?? []) dates[item.slug] = { start: item.start, end: item.end };
    return ok(dates);
  },

  async storyTheme(input) {
    const res = await callFunction<{ data: { lines?: unknown; remarks?: unknown; pictures?: unknown; music?: unknown; style?: unknown } }>("ai", {
      task: "story",
      label: input.label,
      titles: input.titles.map((t) => t.slice(0, 80)),
      places: input.places.map((t) => t.slice(0, 80)),
      genres: input.genres.map((t) => t.slice(0, 40)),
      decades: input.decades.map((t) => t.slice(0, 10)),
      languages: input.languages.map((t) => t.slice(0, 40)),
      formats: input.formats.map((t) => t.slice(0, 40)),
      festival: input.festival,
      season: input.season,
      facts: input.facts,
      stickers: input.stickers,
      remarkOn: input.remarkOn,
      musicStyles: input.musicStyles,
      recentPictures: input.recentPictures.map((t) => t.slice(0, 40)),
      styles: input.styles,
      recentStyles: input.recentStyles,
      today: new Date().toISOString(),
    });
    if (!res.ok) return fail(res.error);
    // SECURITY: model output once more; only plain short strings are kept, and they are only ever shown as text or sent as search words.
    const strings = (v: unknown, max: number) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, 80)).slice(0, max);
    const objects = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
    const lines: Record<string, string> = {};
    const picks: Record<string, string[]> = {};
    for (const line of objects(res.value.data?.lines)) {
      if (typeof line.id !== "string") continue;
      if (typeof line.text === "string") lines[line.id] = line.text.trim().slice(0, 240);
      picks[line.id] = strings(line.stickers, 3).map((x) => x.toLowerCase());
    }
    const pictures = objects(res.value.data?.pictures).flatMap((p) => (typeof p.word === "string" && p.word.trim() ? [{ word: p.word.trim().slice(0, 40), parts: strings(p.parts, 2) }] : [])).slice(0, 8);
    const music = strings(res.value.data?.music, 8).map((m) => m.toLowerCase()).filter((m) => input.musicStyles.includes(m));
    if (pictures.length === 0) return fail("The AI gave no story theme.");
    const style = styleById(typeof res.value.data?.style === "string" ? res.value.data.style : null)?.id ?? null;
    // Left out when the server is an older one, so the story asks again later.
    const remarks = Array.isArray(res.value.data?.remarks) ? Object.fromEntries(objects(res.value.data.remarks).flatMap((x) => (typeof x.id === "string" && typeof x.text === "string" ? [[x.id, x.text.trim().slice(0, 160)]] : []))) : undefined;
    return ok({ lines, remarks, picks, pictures, music, style });
  },

  async askLog(question) {
    const res = await callFunction<{ data: unknown }>("ai", { task: "ask", question, today: new Date().toISOString() });
    // SECURITY: model output again, so it is validated into a filter before the app uses it.
    if (!res.ok) return fail(res.error);
    const plan = normalizePlan((res.value.data as { plan?: unknown } | null)?.plan);
    const filter = normalizeFilter(res.value.data);
    devLog("search", `Ask: "${question}"`, { answered: res.value.data, filter, plan });
    return ok({ filter, plan });
  },
};
