// components/PinCheckOnce.tsx
// TEMPORARY: finds the latitude and longitude of saved places that have an address but no position, using OpenStreetMap, then
// shows what it did. Places that already have a position are never touched.
// To remove it, delete this file and its two lines (the import and <PinCheckOnce />) in app/layout.tsx.
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Popup, { PopupAction } from "@/components/Popup";
import { getSupabase } from "@/lib/adapters/supabase/client";
import type { PlaceHit } from "@/lib/ports/geo";
import { services } from "@/lib/services";

const STORE = "filme-pin-check-once";

type Spot = { latitude: number; longitude: number };

interface Row {
  id: string;
  name: string;
  address: string;
  /** The address OpenStreetMap matched, and where it is; null when it was not found. */
  found: string | null;
  spot: Spot | null;
}

/** Kept on the device, so a run that was cut short carries on and the results can be read later. */
interface Saved {
  rows: Row[];
  finished: boolean;
  seen: boolean;
}

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null") as Saved | null;
    if (saved && Array.isArray(saved.rows)) return saved;
  } catch {
    // An unreadable note starts the check again, which is harmless.
  }
  return { rows: [], finished: false, seen: false };
}

function save(value: Saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify(value));
  } catch {
    // Without room to keep it, the check simply runs again next time.
  }
}

const SHORT: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", road: "rd", boulevard: "blvd", drive: "dr", lane: "ln", court: "ct", place: "pl",
  crescent: "cres", parkway: "pkwy", highway: "hwy", square: "sq", terrace: "ter", circle: "cir", trail: "trl",
  northwest: "nw", northeast: "ne", southwest: "sw", southeast: "se", east: "e", west: "w", north: "n", south: "s",
};
const wordsOf = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f.'’#]/g, "").split(/[^a-z0-9]+/).filter(Boolean).map((w) => SHORT[w] ?? w);

/** Whether a place found is the saved address itself: the same number and street, in the same city, not just somewhere near. */
function isSamePlace(address: string, hit: PlaceHit): boolean {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  let at = parts.findIndex((p) => /^\d/.test(p));
  if (at < 0) at = 0;
  // OpenStreetMap writes the number as a part of its own: "3303, 18 Avenue NW".
  const split = /^\d+[a-z]?$/i.test(parts[at] ?? "") && parts[at + 1] !== undefined;
  const street = wordsOf(split ? `${parts[at]} ${parts[at + 1]}` : parts[at] ?? "");
  if (street.length === 0) return false;

  const there = new Set(wordsOf(hit.address));
  if (!street.every((w) => there.has(w))) return false;
  if (/^\d/.test(street[0]) && !hit.address.split(",").some((p) => wordsOf(p)[0] === street[0])) return false;
  // When the saved address says more than the street, some of it (the city, usually) has to agree as well.
  const rest = parts.slice(at + (split ? 2 : 1)).flatMap(wordsOf).filter((w) => /^[a-z]{4,}$/.test(w) && w !== "canada");
  return rest.length === 0 || rest.some((w) => there.has(w));
}

/** Looks up every place still without a position. Returns the results once all are done, or null when it had to stop early. */
async function run(): Promise<Saved | null> {
  const db = getSupabase();
  const { data, error } = await db.from("venues").select("id, name, address").not("address", "is", null).is("latitude", null).order("created_at");
  if (error) return null;

  const state = load();
  const done = new Set(state.rows.map((r) => r.id));
  for (const venue of data) {
    const address = ((venue.address as string | null) ?? "").trim();
    if (!address || done.has(venue.id as string)) continue;

    const res = await services.geo.search(address);
    if (!res.ok) return null;
    const hit = res.value.find((p) => isSamePlace(address, p));
    if (hit) {
      // Only while it still has no position, in case the Map page found one meanwhile.
      const change = await db
        .from("venues")
        .update({ latitude: hit.latitude, longitude: hit.longitude, city: hit.city, country: hit.country })
        .eq("id", venue.id)
        .is("latitude", null);
      if (change.error) return null;
    }
    state.rows.push({ id: venue.id as string, name: venue.name as string, address, found: hit?.address ?? null, spot: hit ? { latitude: hit.latitude, longitude: hit.longitude } : null });
    save(state);
  }
  state.finished = true;
  save(state);
  return state;
}

let started = false;

/** Starts once per visit, when signed in. */
async function start(): Promise<Saved | null> {
  if (started) return null;
  started = true;
  const saved = load();
  if (saved.finished) return saved;
  if (!(await services.auth.hasSession())) {
    // Tried again when another page opens, such as after signing in.
    started = false;
    return null;
  }
  return run();
}

export default function PinCheckOnce() {
  const path = usePathname();
  const [result, setResult] = useState<Saved | null>(null);

  useEffect(() => {
    void start().then((res) => {
      if (res && !res.seen) setResult(res);
    });
  }, [path]);

  if (!result) return null;

  return (
    <Popup
      title="Locations checked"
      onClose={() => setResult(null)}
      actions={<PopupAction icon="check" label="Done, do not show again" onClick={() => { save({ ...result, seen: true }); setResult(null); }} />}
    >
      <div className="flex max-h-[55vh] flex-col gap-5 overflow-y-auto overscroll-contain text-[13px] leading-snug">
        {result.rows.length === 0 && <p className="text-white/70">Every saved address already has its latitude and longitude.</p>}
        {[
          { title: "Added", rows: result.rows.filter((r) => r.spot) },
          { title: "Not found", rows: result.rows.filter((r) => !r.spot) },
        ].filter((g) => g.rows.length > 0).map((group) => (
          <section key={group.title} className="flex flex-col gap-3">
            <h3 className="font-medium">{group.title} ({group.rows.length})</h3>
            {group.rows.map((r) => (
              <div key={r.id} className="flex flex-col gap-0.5 text-white/70">
                <span className="text-white">{r.name}</span>
                <span>Saved: {r.address}</span>
                {r.found && <span>Found: {r.found}</span>}
                {r.spot && (
                  <a href={`https://www.google.com/maps/search/?api=1&query=${r.spot.latitude},${r.spot.longitude}`} target="_blank" rel="noopener" className="underline underline-offset-4">
                    {r.spot.latitude.toFixed(5)}, {r.spot.longitude.toFixed(5)}
                  </a>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </Popup>
  );
}
