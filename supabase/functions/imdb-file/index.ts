// supabase/functions/imdb-file/index.ts
// A fallback for IMDb ratings that OMDb does not have yet. The app sends the IMDb ids it is about to show; this reads IMDb's own
// published ratings file (updated daily) and returns the rating of each id it finds. Nothing is saved here: the app saves the answer.
// It only runs when a rating is about to be shown, never on a schedule, so nothing is downloaded while the app is closed.
import { enforceLimit, requireUser } from "../_shared/auth.ts";
import { HttpError, readJson, serve } from "../_shared/http.ts";

const FILE = "https://datasets.imdbws.com/title.ratings.tsv.gz";
const MAX_IDS = 100;
// One call is one download of the file, and the app sends a whole screen of titles at once, so this is plenty.
const DAILY_LIMIT = 300;

/** Streams the ratings file and returns the rating for each wanted id that it holds, stopping as soon as every one is found. */
async function readRatings(wanted: Set<number>): Promise<Map<number, number>> {
  const res = await fetch(FILE, { signal: AbortSignal.timeout(100_000) });
  if (!res.ok || !res.body) throw new HttpError(502, "Could not download IMDb's ratings file.");
  const reader = res.body.pipeThrough(new DecompressionStream("gzip")).getReader();
  const found = new Map<number, number>();
  const text = new TextDecoder();
  let carry = new Uint8Array(0);

  const line = (buf: Uint8Array, start: number, end: number) => {
    // "tt" + digits, a tab, then the rating (such as 7.3), a tab and the vote count.
    if (end - start < 12 || buf[start] !== 116 || buf[start + 1] !== 116) return;
    let n = 0;
    let i = start + 2;
    for (; i < end && buf[i] !== 9; i++) {
      const d = buf[i] - 48;
      if (d < 0 || d > 9) return;
      n = n * 10 + d;
    }
    if (!wanted.has(n)) return;
    let j = i + 1;
    while (j < end && buf[j] !== 9) j++;
    const rating = Number(text.decode(buf.subarray(i + 1, j)));
    if (Number.isFinite(rating) && rating > 0) found.set(n, rating);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    let buf = value;
    if (carry.length > 0) {
      buf = new Uint8Array(carry.length + value.length);
      buf.set(carry);
      buf.set(value, carry.length);
    }
    let start = 0;
    for (let nl = buf.indexOf(10, start); nl !== -1; nl = buf.indexOf(10, start)) {
      line(buf, start, nl);
      start = nl + 1;
    }
    carry = buf.slice(start);
    if (found.size === wanted.size) {
      await reader.cancel();
      return found;
    }
  }
  if (carry.length > 0) line(carry, 0, carry.length);
  return found;
}

serve(async (req) => {
  const { userId } = await requireUser(req);
  const body = await readJson(req);

  // SECURITY: only plain IMDb ids are accepted, and only a few at a time.
  const raw = body.ids;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_IDS) throw new HttpError(400, `Send between 1 and ${MAX_IDS} IMDb ids.`);
  const ids = [...new Set(raw)];
  if (!ids.every((id): id is string => typeof id === "string" && /^tt\d{5,10}$/.test(id))) throw new HttpError(400, "That is not an IMDb id.");

  await enforceLimit(userId, "imdb-file", DAILY_LIMIT);

  const wanted = new Set(ids.map((id) => Number(id.slice(2))));
  const found = await readRatings(wanted);
  const ratings: Record<string, number> = {};
  for (const id of ids) {
    const rating = found.get(Number(id.slice(2)));
    if (rating !== undefined) ratings[id] = rating;
  }
  return { ratings };
});
