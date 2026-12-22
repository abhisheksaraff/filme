// supabase/functions/_shared/openverse.ts
// Signs in to Openverse as a registered application. Its key is two values, saved together as "client id:client secret".

export const OPENVERSE_BASE = "https://api.openverse.org/v1";
const TIMEOUT_MS = 10_000;

const tokens = new Map<string, { value: string; until: number }>();

export type SignIn = { token: string } | { refused: true } | { failed: number | null };

/** The access token for one key, asked for once and kept until shortly before it expires. */
export async function openverseSignIn(key: string, fresh = false): Promise<SignIn> {
  const kept = tokens.get(key);
  if (!fresh && kept && kept.until > Date.now() + 60_000) return { token: kept.value };
  tokens.delete(key);
  const cut = key.indexOf(":");
  if (cut < 1 || cut === key.length - 1) return { refused: true };
  try {
    const res = await fetch(`${OPENVERSE_BASE}/auth_tokens/token/`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: key.slice(0, cut), client_secret: key.slice(cut + 1) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel();
      return res.status === 400 || res.status === 401 || res.status === 403 ? { refused: true } : { failed: res.status };
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return { failed: null };
    tokens.set(key, { value: data.access_token, until: Date.now() + (data.expires_in ?? 3600) * 1000 });
    return { token: data.access_token };
  } catch {
    return { failed: null };
  }
}
