// lib/adapters/geo/NominatimGeocoder.ts
// Looks places up on OpenStreetMap's Nominatim. It asks for at most one lookup a second.
import type { GeoPoint, PlaceHit } from "@/lib/ports/geo";
import { fail, ok, type Result } from "@/lib/ports/result";
import { readStored, writeStored } from "@/lib/persistentCache";
import { devLog } from "@/lib/devLog";

const BASE = "https://nominatim.openstreetmap.org";
const TIMEOUT_MS = 10_000;
const MIN_GAP_MS = 1100;

interface Address {
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  county?: string;
  country_code?: string;
}

/** Queue of lookups so they are spaced out, as Nominatim's usage policy requires. */
let last = Promise.resolve();

function spaced<T>(task: () => Promise<T>): Promise<T> {
  const run = last.then(task);
  last = run.then(
    () => new Promise((resolve) => setTimeout(resolve, MIN_GAP_MS)),
    () => new Promise((resolve) => setTimeout(resolve, MIN_GAP_MS)),
  );
  return run;
}

const PLACE_KEEP_MS = 365 * 24 * 60 * 60 * 1000;
const placeKey = (text: string) => `place:${text.trim().toLowerCase()}`;

const cityOf = (a: Address | undefined) => a?.city ?? a?.town ?? a?.village ?? a?.municipality ?? a?.county ?? null;

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "Accept-Language": "en" } });
    if (!res.ok) devLog("maps", `OpenStreetMap answered ${res.status}`);
    return res.ok ? ((await res.json()) as T) : null;
  } catch (err) {
    devLog("maps", "OpenStreetMap gave no answer", err);
    return null;
  }
}

interface SearchRow {
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: Address;
}

const pointOf = (row: SearchRow): GeoPoint => ({
  latitude: Number(row.lat),
  longitude: Number(row.lon),
  city: cityOf(row.address),
  country: row.address?.country_code?.toUpperCase() ?? null,
});

export function nominatimSearch(query: string): Promise<Result<PlaceHit[]>> {
  return spaced(async () => {
    const rows = await get<SearchRow[]>(`/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(query)}`);
    if (rows === null) return fail("Could not reach the map service.");
    devLog("maps", `OpenStreetMap search "${query}": ${rows.length} places`);
    // Remember where each suggestion is, so picking one pins the venue exactly even if its position could not be saved with it.
    for (const row of rows) writeStored(placeKey(row.display_name), pointOf(row));
    return ok(
      rows.map((row) => ({
        // A named place (a cinema) has a name of its own; a plain address uses its first part.
        name: row.name || row.display_name.split(",")[0].trim(),
        address: row.display_name,
        ...pointOf(row),
      })),
    );
  });
}

export function nominatimLocate(query: string): Promise<Result<GeoPoint | null>> {
  const text = query.trim();
  if (!text) return Promise.resolve(ok(null));
  const known = readStored<GeoPoint>(placeKey(text), PLACE_KEEP_MS);
  if (known) {
    devLog("maps", `"${text}": place saved on this device`);
    return Promise.resolve(ok(known));
  }
  return spaced(async () => {
    const rows = await get<SearchRow[]>(`/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(text)}`);
    if (rows === null) return fail("Could not reach the map service.");
    return ok(rows[0] ? pointOf(rows[0]) : null);
  });
}

export function nominatimReverse(latitude: number, longitude: number): Promise<Result<{ city: string; region: string } | null>> {
  return spaced(async () => {
    const row = await get<{ address?: Address }>(`/reverse?format=jsonv2&zoom=10&lat=${latitude}&lon=${longitude}`);
    if (row === null) return fail("Could not reach the map service.");
    const city = cityOf(row.address);
    const region = row.address?.country_code?.toUpperCase();
    return ok(city && region ? { city, region } : null);
  });
}
