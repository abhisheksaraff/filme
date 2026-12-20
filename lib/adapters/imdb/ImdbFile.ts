// lib/adapters/imdb/ImdbFile.ts
// IMDb's own ratings file, as a fallback for a rating OMDb does not have yet. Titles that want it in the same moment (a whole screen)
// are sent together in one request, and a title is asked about at most once a day, because IMDb only updates the file daily.
import { callFunction } from "@/lib/adapters/supabase/functions";

const BATCH_MS = 80;
const MAX_IDS = 100;
const KEY = "filme.imdbFile";
const KEEP = 3000;

const waiting = new Map<string, Array<(rating: number | null) => void>>();
let timer: ReturnType<typeof setTimeout> | null = null;
/** Used when the phone will not keep the list across visits. */
let todayMemory: { day: string; ids: Set<string> } | null = null;

const day = () => new Date().toISOString().slice(0, 10);

function checkedToday(): Set<string> {
  const today = day();
  if (todayMemory?.day === today) return todayMemory.ids;
  let ids: string[] = [];
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day?: string; ids?: string[] } | null;
    if (saved?.day === today && Array.isArray(saved.ids)) ids = saved.ids;
  } catch {
    // no saved list: start empty
  }
  todayMemory = { day: today, ids: new Set(ids) };
  return todayMemory.ids;
}

function remember(ids: string[]) {
  const set = checkedToday();
  for (const id of ids) set.add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: day(), ids: [...set].slice(-KEEP) }));
  } catch {
    // the list just lives until the page closes
  }
}

async function flush() {
  timer = null;
  const ids = [...waiting.keys()];
  const callbacks = new Map(waiting);
  waiting.clear();
  for (let i = 0; i < ids.length; i += MAX_IDS) {
    const chunk = ids.slice(i, i + MAX_IDS);
    const res = await callFunction<{ ratings: Record<string, number> }>("imdb-file", { ids: chunk });
    // A failed request is not counted, so the next time the rating is wanted it tries again.
    if (res.ok) remember(chunk);
    for (const id of chunk) {
      const rating = res.ok ? (res.value.ratings[id] ?? null) : null;
      for (const done of callbacks.get(id) ?? []) done(rating);
    }
  }
}

/** IMDb's rating for an IMDb id from its published file, or null when it is not there (or was already looked for today). */
export function imdbFileRating(imdbId: string): Promise<number | null> {
  if (!/^tt\d{5,10}$/.test(imdbId) || checkedToday().has(imdbId)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const list = waiting.get(imdbId);
    if (list) list.push(resolve);
    else waiting.set(imdbId, [resolve]);
    timer ??= setTimeout(() => void flush(), BATCH_MS);
  });
}
