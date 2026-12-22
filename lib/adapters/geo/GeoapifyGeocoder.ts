// lib/adapters/geo/GeoapifyGeocoder.ts
// Looks addresses up on Geoapify through the server, which holds the key. It knows many addresses OpenStreetMap does not.
import { callFunction } from "@/lib/adapters/supabase/functions";
import type { GeoPoint, PlaceHit } from "@/lib/ports/geo";
import { ok, type Result } from "@/lib/ports/result";

type Found = PlaceHit & { exact: boolean };

const ask = (query: string) => callFunction<{ places: Found[] }>("geoapify", { query: query.trim().slice(0, 200) });

export async function geoapifySearch(query: string): Promise<Result<PlaceHit[]>> {
  const res = await ask(query);
  return res.ok ? ok(res.value.places) : res;
}

/** Only a building or a named place counts: a pin nobody chose must not land on the middle of a street or city. */
export async function geoapifyLocate(address: string): Promise<Result<GeoPoint | null>> {
  const res = await ask(address);
  if (!res.ok) return res;
  const hit = res.value.places.find((p) => p.exact);
  return ok(hit ? { latitude: hit.latitude, longitude: hit.longitude, city: hit.city, country: hit.country } : null);
}
