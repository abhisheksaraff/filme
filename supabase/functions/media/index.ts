// supabase/functions/media/index.ts
// Searches Openverse for story stickers and music as the app's own registered application, which Openverse allows more
// searches than an anonymous phone. The client id and secret are Supabase secrets (OPENVERSE_CLIENT_ID,
// OPENVERSE_CLIENT_SECRET) and never reach the browser. Until they are set, it answers { notSetUp: true } and the app
// searches Openverse directly, as before.
import { enforceLimit, requireUser } from "../_shared/auth.ts";
import { HttpError, readJson, serve } from "../_shared/http.ts";

const BASE = "https://api.openverse.org/v1";
const TIMEOUT_MS = 10_000;
// Each story uses a handful of searches; this is plenty for one person and stops a runaway loop.
const DAILY_LIMIT = 300;

let token: { value: string; until: number } | null = null;

/** The app's access token, asked for once and kept until shortly before it expires. */
async function accessToken(id: string, secret: string): Promise<string> {
  if (token && token.until > Date.now() + 60_000) return token.value;
  const res = await fetch(`${BASE}/auth_tokens/token/`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new HttpError(502, "Openverse did not accept the app's sign-in.");
  }
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new HttpError(502, "Openverse did not send a sign-in token.");
  token = { value: data.access_token, until: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return token.value;
}

serve(async (req) => {
  const { userId } = await requireUser(req);
  const body = await readJson(req);

  // SECURITY: only a picture or music search with plain words is passed on, so the request cannot be bent into anything else.
  const kind = body.kind === "images" || body.kind === "audio" ? body.kind : null;
  if (!kind) throw new HttpError(400, "Choose pictures or music.");
  const q = typeof body.q === "string" ? body.q.trim().slice(0, 80) : "";
  if (!q || !/^[\p{L}\p{N} '&-]+$/u.test(q)) throw new HttpError(400, "That is not a search.");

  const id = Deno.env.get("OPENVERSE_CLIENT_ID");
  const secret = Deno.env.get("OPENVERSE_CLIENT_SECRET");
  if (!id || !secret) return { notSetUp: true };
  await enforceLimit(userId, "media", DAILY_LIMIT);

  const params = new URLSearchParams({ q, page_size: "20", mature: "false" });
  if (kind === "images") {
    // Drawn pictures are far more often cut-outs than photos are; two sources whose files cannot be drawn on a canvas are left out.
    params.set("extension", "png");
    params.set("category", "illustration");
    params.set("excluded_source", "svgsilh,inaturalist");
  } else params.set("category", "music");

  const res = await fetch(`${BASE}/${kind}/?${params}`, {
    headers: { Authorization: `Bearer ${await accessToken(id, secret)}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 429) {
    await res.body?.cancel();
    return { limited: true };
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new HttpError(502, `Openverse answered ${res.status}.`);
  }
  const data = (await res.json()) as { results?: Record<string, unknown>[] };
  // Only what the app uses goes back.
  const results = (data.results ?? []).map((r) => ({
    url: r.url, title: r.title, creator: r.creator, license: r.license, license_version: r.license_version, duration: r.duration, source: r.source,
  }));
  return { results };
});
