// lib/adapters/openverse/OpenverseSearch.ts
// Looks up openly licensed pictures and music on Openverse. It needs no key; anonymous use is limited
// (about 20 searches a minute and 200 a day), so every answer is kept on the device for a month.
import { readStored, writeStored } from "@/lib/persistentCache";
import { callFunction } from "@/lib/adapters/supabase/functions";
import type { MediaCredit, MediaPicture, MediaSearch, MediaTrack } from "@/lib/ports/media";

const BASE = "https://api.openverse.org/v1";
const TIMEOUT_MS = 8_000;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** Every search for a story's music and stickers is written to the browser's console, under "[story music]" or "[story pictures]". */
const logMusic = (path: string, ...parts: unknown[]) => {
  console.info(path === "audio" ? "[story music]" : "[story pictures]", ...parts);
};

interface Row {
  url: string;
  title?: string | null;
  creator?: string | null;
  license: string;
  license_version?: string | null;
  duration?: number | null;
  tags?: ({ name?: string } | string)[] | null;
  genres?: string[] | null;
}

/** Everything said about a song: its title, tags and genres. */
const aboutOf = (row: Row): string =>
  [row.title ?? "", ...(row.tags ?? []).map((t) => (typeof t === "string" ? t : t.name ?? "")), ...(row.genres ?? [])].join(" ").toLowerCase().slice(0, 600);

const creditOf = (row: Row): MediaCredit => ({
  title: row.title?.trim() || "Untitled",
  creator: row.creator?.trim() || null,
  license: `CC ${row.license.toUpperCase()}${row.license_version ? ` ${row.license_version}` : ""}`,
});

/** After Openverse says "too many", no searches for an hour, so every story does not try and fail in turn. */
const WAIT_KEY = "filme-openverse-wait";
const WAIT_MS = 60 * 60 * 1000;
const waiting = (): boolean => {
  try {
    return Date.now() < Number(localStorage.getItem(WAIT_KEY) ?? 0);
  } catch {
    return false;
  }
};
const backOff = () => {
  try {
    localStorage.setItem(WAIT_KEY, String(Date.now() + WAIT_MS));
  } catch {
    // Not remembered; the next search may simply be refused again.
  }
};
/** Whether the app's own registered search (on the server) is set up; null until first asked. */
let viaServer: boolean | null = null;

async function search(path: "images" | "audio", query: string, extra: string): Promise<Row[]> {
  const key = `ov:${path}:${query}:${extra}`;
  const kept = readStored<Row[]>(key, KEEP_MS);
  // A search that found nothing is never reused: it is asked again, since the library or the limit may have changed.
  if (kept && kept.length > 0) {
    logMusic(path, `search "${query}": cached, ${kept.length} results`);
    return kept;
  }
  if (waiting()) {
    logMusic(path, `search "${query}": skipped, Openverse said too many searches less than an hour ago`);
    return [];
  }
  // The registered search on the server first, which Openverse allows more of; the phone's own search when it is not set up.
  if (viaServer !== false) {
    const res = await callFunction<{ results?: Row[]; notSetUp?: boolean; limited?: boolean }>("media", { kind: path, q: query });
    if (res.ok && res.value.notSetUp) {
      viaServer = false;
      logMusic(path, "the app's own Openverse sign-in is not set up yet; searching from this device");
    } else if (res.ok && res.value.limited) {
      backOff();
      logMusic(path, `search "${query}": Openverse said too many searches (via the server); pausing for an hour`);
      return [];
    } else if (res.ok) {
      viaServer = true;
      const rows = (res.value.results ?? []).filter((r) => typeof r.url === "string" && r.url.startsWith("https://"));
      logMusic(path, `search "${query}": ${rows.length} results (via the server)`, rows.map((r) => ({ source: (r as Row & { source?: string }).source, seconds: Math.round((r.duration ?? 0) / 1000), url: r.url })));
      if (rows.length > 0) writeStored(key, rows);
      return rows;
    } else {
      logMusic(path, `search "${query}": the server search failed (${res.error}); trying from this device`);
    }
  }
  try {
    const res = await fetch(`${BASE}/${path}/?q=${encodeURIComponent(query)}&page_size=20&mature=false&${extra}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) {
      logMusic(path, `search "${query}": Openverse answered ${res.status}${res.status === 429 ? " (too many searches; pausing for an hour)" : ""}`);
      if (res.status === 429) backOff();
      return [];
    }
    const body = (await res.json()) as { results?: Row[] };
    const rows = (body.results ?? []).filter((r) => typeof r.url === "string" && r.url.startsWith("https://"));
    logMusic(path, `search "${query}": ${res.status}, ${rows.length} results`, rows.map((r) => ({ source: (r as Row & { source?: string }).source, seconds: Math.round((r.duration ?? 0) / 1000), url: r.url })));
    if (rows.length > 0) writeStored(key, rows);
    return rows;
  } catch (err) {
    logMusic(path, `search "${query}": failed`, err);
    return [];
  }
}

export const openverseSearch: MediaSearch = {
  async pictures(query): Promise<MediaPicture[]> {
    const rows = await search("images", query, "extension=png&category=illustration&excluded_source=svgsilh,inaturalist");
    return rows.map((r) => ({ url: r.url, credit: creditOf(r) }));
  },

  async music(query): Promise<MediaTrack[]> {
    const rows = await search("audio", query, "category=music");
    const tracks = rows
      .map((r): MediaTrack => ({ url: r.url, seconds: Math.round((r.duration ?? 0) / 1000), credit: creditOf(r), about: aboutOf(r) }))
      // A minute to five minutes loops without feeling abrupt and does not download a whole album.
      .filter((t) => t.seconds >= 60 && t.seconds <= 300);
    console.info("[story music]", `search "${query}": ${tracks.length} of ${rows.length} are 1 to 5 minutes long`);
    return tracks;
  },
};
