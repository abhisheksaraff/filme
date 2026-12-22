// supabase/functions/_shared/carto.ts
// Tells whether a CARTO map key works. CARTO answers a wrong key with the same "API key required" picture it sends when
// there is no key at all, so the two pictures are compared.
import { SITE_ORIGIN } from "./http.ts";

const TIMEOUT_MS = 10_000;
const TILE = "https://basemaps.cartocdn.com/rastertiles/light_all/5/9/11.png";

async function picture(url: string): Promise<{ ok: boolean; bytes: Uint8Array }> {
  // A key can be limited to the site's address, so the site is named as the page asking.
  const res = await fetch(url, { headers: { Referer: `${SITE_ORIGIN}/` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status >= 500 || res.status === 429) throw new Error(`CARTO answered ${res.status}.`);
  return { ok: res.ok, bytes: new Uint8Array(await res.arrayBuffer()) };
}

export async function checkCartoKey(key: string): Promise<"works" | "refused" | "unreachable"> {
  try {
    const [withKey, without] = await Promise.all([picture(`${TILE}?key=${encodeURIComponent(key)}`), picture(TILE)]);
    if (!withKey.ok) return "refused";
    const same = withKey.bytes.length === without.bytes.length && withKey.bytes.every((b, i) => b === without.bytes[i]);
    return same ? "refused" : "works";
  } catch {
    return "unreachable";
  }
}
