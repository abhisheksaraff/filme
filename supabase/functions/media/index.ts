// supabase/functions/media/index.ts
// Searches Openverse for story stickers and music as a registered application, which Openverse allows more searches than an
// anonymous phone. It uses the keys saved in the app, then the Supabase secrets (OPENVERSE_CLIENT_ID, OPENVERSE_CLIENT_SECRET)
// if those are set; none of them reach the browser. With neither, it answers { notSetUp: true } and the app searches
// Openverse directly.
import { enforceLimit, requireUser } from "../_shared/auth.ts";
import { HttpError, readJson, serve } from "../_shared/http.ts";
import { OPENVERSE_BASE, openverseSignIn } from "../_shared/openverse.ts";
import { loadSlots, recordKeyResult } from "../_shared/providers.ts";

const TIMEOUT_MS = 10_000;
// Each story uses a handful of searches; this is plenty for one person and stops a runaway loop.
const DAILY_LIMIT = 300;

const tagNames = (tags: unknown): string[] =>
  (Array.isArray(tags) ? tags : []).flatMap((t) => (typeof t?.name === "string" ? [t.name] : [])).slice(0, 30);

serve(async (req) => {
  const { userId } = await requireUser(req);
  const body = await readJson(req);

  // SECURITY: only a picture or music search with plain words is passed on, so the request cannot be bent into anything else.
  const kind = body.kind === "images" || body.kind === "audio" ? body.kind : null;
  if (!kind) throw new HttpError(400, "Choose pictures or music.");
  const q = typeof body.q === "string" ? body.q.trim().slice(0, 80) : "";
  if (!q || !/^[\p{L}\p{N} '&-]+$/u.test(q)) throw new HttpError(400, "That is not a search.");

  const keys: { id: string | null; secret: string }[] = await loadSlots(userId, ["openverse"]);
  const envId = Deno.env.get("OPENVERSE_CLIENT_ID");
  const envSecret = Deno.env.get("OPENVERSE_CLIENT_SECRET");
  if (envId && envSecret) keys.push({ id: null, secret: `${envId}:${envSecret}` });
  if (keys.length === 0) return { notSetUp: true };
  await enforceLimit(userId, "media", DAILY_LIMIT);

  const params = new URLSearchParams({ q, page_size: "20", mature: "false" });
  if (kind === "images") {
    // Drawn pictures are far more often cut-outs than photos are; two sources whose files cannot be drawn on a canvas are left out.
    params.set("extension", "png");
    params.set("category", "illustration");
    params.set("excluded_source", "svgsilh,inaturalist");
  } else params.set("category", "music");

  let limited = false;
  let lastError = "Could not reach Openverse.";
  for (const key of keys) {
    const note = (ok: boolean, message: string) => (key.id ? recordKeyResult(userId, key.id, ok, message) : Promise.resolve());
    const signIn = await openverseSignIn(key.secret);
    if (!("token" in signIn)) {
      if ("refused" in signIn) {
        lastError = "Openverse rejected the saved key.";
        await note(false, lastError);
      } else if (signIn.failed === 429) limited = true;
      continue;
    }
    let res: Response;
    try {
      res = await fetch(`${OPENVERSE_BASE}/${kind}/?${params}`, {
        headers: { Authorization: `Bearer ${signIn.token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      if (res.status === 429) limited = true;
      else lastError = `Openverse answered ${res.status}.`;
      if (res.status === 401 || res.status === 403) await note(false, "Openverse rejected this key.");
      continue;
    }
    const data = (await res.json().catch(() => null)) as { results?: Record<string, unknown>[] } | null;
    if (!data) continue;
    await note(true, "Worked on its last use.");
    // Only what the app uses goes back.
    const results = (data.results ?? []).map((r) => ({
      url: r.url, title: r.title, creator: r.creator, license: r.license, license_version: r.license_version, duration: r.duration, source: r.source,
      // What a song is tagged as, so sad ones can be passed over.
      ...(kind === "audio" ? { tags: tagNames(r.tags), genres: r.genres } : {}),
    }));
    return { results };
  }
  if (limited) return { limited: true };
  throw new HttpError(502, lastError);
});
