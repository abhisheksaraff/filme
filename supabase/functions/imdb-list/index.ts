// supabase/functions/imdb-list/index.ts
// Reads one page of a public IMDb list for your own collections: its name and the IMDb ids on it, in the list's order.
// IMDb has no API for lists, so this reads the list's web page. It only ever asks for imdb.com/list/ls… pages, and only
// for a signed-in user. IMDb may refuse it at any time; the app then says it could not read the link.
import { enforceLimit, requireUser } from "../_shared/auth.ts";
import { HttpError, readJson, serve } from "../_shared/http.ts";

const DAILY_LIMIT = 120;
const TIMEOUT_MS = 15_000;
const MAX_PAGE = 20;
/** More than any list page needs; a bigger answer is not read. */
const MAX_BYTES = 6_000_000;

const TT = /^tt\d{5,10}$/;

/** The id at the end of an IMDb title link, such as tt0371746. */
function idOf(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const found = url.match(/\/title\/(tt\d{5,10})/);
  return found ? found[1] : null;
}

/** IMDb describes the list for search engines: its name and every title on the page, in order. */
function fromJsonLd(html: string): { name: string | null; ids: string[] } | null {
  const blocks = html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g);
  for (const block of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(block[1]);
    } catch {
      continue;
    }
    const list = data as { "@type"?: string; name?: string; itemListElement?: { item?: { url?: string }; url?: string }[] };
    if (list?.["@type"] !== "ItemList" || !Array.isArray(list.itemListElement)) continue;
    const ids = list.itemListElement.map((e) => idOf(e?.item?.url ?? e?.url)).filter((id): id is string => !!id);
    if (ids.length > 0) return { name: typeof list.name === "string" ? list.name : null, ids };
  }
  return null;
}

/** The page's own data: every list entry ("listItem") with a title id, in the order they come. */
function fromPageData(html: string): string[] {
  const block = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!block) return [];
  let data: unknown;
  try {
    data = JSON.parse(block[1]);
  } catch {
    return [];
  }
  const ids: string[] = [];
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 40) return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child, depth + 1);
      return;
    }
    const obj = node as Record<string, unknown>;
    const item = obj.listItem as Record<string, unknown> | undefined;
    if (item && typeof item.id === "string" && TT.test(item.id)) ids.push(item.id);
    for (const value of Object.values(obj)) walk(value, depth + 1);
  };
  walk(data, 0);
  return ids;
}

function titleOf(html: string): string | null {
  const og = html.match(/<meta property="og:title" content="([^"]+)"/);
  const raw = og?.[1] ?? html.match(/<title>([^<]+)<\/title>/)?.[1] ?? null;
  if (!raw) return null;
  return raw.replace(/\s*[-|]\s*IMDb\s*$/i, "").replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').trim() || null;
}

serve(async (req) => {
  const { userId } = await requireUser(req);
  const body = await readJson(req);
  const list = body.list;
  const page = Number(body.page ?? 1);
  // SECURITY: only an IMDb list id is taken, never a link, so this cannot be pointed anywhere else.
  if (typeof list !== "string" || !/^ls\d{6,12}$/.test(list)) throw new HttpError(400, "That is not an IMDb list.");
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) throw new HttpError(400, "That page is not allowed.");
  await enforceLimit(userId, "imdb-list", DAILY_LIMIT);

  let res: Response;
  try {
    res = await fetch(`https://www.imdb.com/list/${list}/?page=${page}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
        "Accept": "text/html",
        "Accept-Language": "en-CA,en;q=0.9",
      },
    });
  } catch {
    throw new HttpError(502, "Could not reach IMDb.");
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new HttpError(res.status === 404 ? 404 : 502, res.status === 404 ? "That IMDb list was not found." : "IMDb would not show the list.");
  }
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) {
    await res.body?.cancel();
    throw new HttpError(502, "IMDb's page was too big to read.");
  }
  const html = (await res.text()).slice(0, MAX_BYTES);

  const ld = fromJsonLd(html);
  const ids = ld?.ids.length ? ld.ids : fromPageData(html);
  return { name: ld?.name ?? titleOf(html), ids: [...new Set(ids)] };
});
