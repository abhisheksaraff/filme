// supabase/functions/geoapify/index.ts
// Looks an address up on Geoapify with the user's saved key, so the key never reaches the browser.
import { enforceLimit, requireUser } from "../_shared/auth.ts";
import { HttpError, readJson, serve } from "../_shared/http.ts";
import { loadSlots, recordKeyResult } from "../_shared/providers.ts";

// Geoapify's free plan allows 3,000 a day for each key; stay under it.
const DAILY_LIMIT_PER_KEY = 2900;
const TIMEOUT_MS = 10_000;
const MAX_QUERY = 200;
const MAX_RESULTS = 5;

interface Row {
  lat?: number;
  lon?: number;
  name?: string;
  formatted?: string;
  address_line1?: string;
  city?: string;
  county?: string;
  country_code?: string;
  result_type?: string;
}

serve(async (req) => {
  const { userId } = await requireUser(req);
  const body = await readJson(req);

  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (query.length < 2 || query.length > MAX_QUERY) throw new HttpError(400, "That is not an address to look up.");

  const slots = await loadSlots(userId, ["geoapify"]);
  if (slots.length === 0) throw new HttpError(400, "No Geoapify key is saved yet. Add one under Profile → API keys.");
  await enforceLimit(userId, "geoapify", DAILY_LIMIT_PER_KEY * slots.length);

  let lastError = "Could not reach Geoapify.";
  let limited = 0;
  for (const slot of slots) {
    let res: Response;
    try {
      const url = new URL("https://api.geoapify.com/v1/geocode/search");
      url.searchParams.set("text", query);
      url.searchParams.set("format", "json");
      url.searchParams.set("lang", "en");
      url.searchParams.set("limit", String(MAX_RESULTS));
      url.searchParams.set("apiKey", slot.secret);
      res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      await res.body?.cancel();
      lastError = "Geoapify rejected the saved key.";
      await recordKeyResult(userId, slot.id, false, lastError);
      continue;
    }
    if (res.status === 429) {
      await res.body?.cancel();
      limited++;
      lastError = "Geoapify's limit is used up for now.";
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      continue;
    }
    const data = (await res.json().catch(() => null)) as { results?: Row[] } | null;
    if (!data || !Array.isArray(data.results)) continue;
    await recordKeyResult(userId, slot.id, true, "Worked on its last use.");
    return {
      places: data.results.flatMap((row) =>
        typeof row.lat === "number" && typeof row.lon === "number" && row.formatted
          ? [{
              name: row.name || row.address_line1 || row.formatted.split(",")[0].trim(),
              address: row.formatted,
              latitude: row.lat,
              longitude: row.lon,
              city: row.city ?? row.county ?? null,
              country: row.country_code?.toUpperCase() ?? null,
              // A building or a named place, rather than only its street, postal code or city.
              exact: row.result_type === "building" || row.result_type === "amenity",
            }]
          : []
      ),
    };
  }
  throw new HttpError(limited === slots.length ? 429 : 502, lastError);
});
