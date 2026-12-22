// lib/adapters/geo/PlaceGeocoder.ts
// OpenStreetMap first, then Geoapify for what it does not have.
import type { Geocoder } from "@/lib/ports/geo";
import { fail } from "@/lib/ports/result";
import { geoapifyLocate, geoapifySearch } from "./GeoapifyGeocoder";
import { nominatimLocate, nominatimReverse, nominatimSearch } from "./NominatimGeocoder";

export const placeGeocoder: Geocoder = {
  search: nominatimSearch,
  searchMore: geoapifySearch,
  reverse: nominatimReverse,

  async locate({ addresses, name }) {
    let down = false;
    let backup = true;
    for (const address of addresses) {
      const first = await nominatimLocate(address);
      if (first.ok && first.value) return first;
      if (!first.ok) down = true;
      if (!backup) continue;
      const second = await geoapifyLocate(address);
      if (second.ok && second.value) return second;
      // No key or the limit is used up: asking again for the next phrasing would not help.
      if (!second.ok) backup = false;
    }
    // The address was never properly looked up, so the name alone is not used as a guess; it is tried again next time.
    if (down) return fail("Could not reach the map service.");
    return nominatimLocate(name);
  },
};
