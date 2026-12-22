// lib/adapters/supabase/SupabaseKeyVault.ts
// Settings are read straight from RLS-protected tables; every change goes through the `keys` function.
import { AI_KEY_PROVIDERS, type AiKeyProvider, type KeyConfig, type KeyTestResult } from "@/lib/domain/keys";
import type { KeyVault } from "@/lib/ports/keys";
import { fail, ok, type Result } from "@/lib/ports/result";
import { getSupabase } from "./client";
import { callFunction } from "./functions";

/** Asked once per visit, and again after any key is changed. */
let mapKey: Promise<Result<string | null>> | null = null;

async function change(body: Record<string, unknown>): Promise<Result<void>> {
  const res = await callFunction("keys", body);
  mapKey = null;
  return res.ok ? ok(undefined) : res;
}

export const supabaseKeyVault: KeyVault = {
  async load() {
    const db = getSupabase();
    const [keys, models, order] = await Promise.all([
      db.from("api_keys").select("id, provider, label, sort_order, hint, last_ok, last_message, last_checked_at").order("sort_order"),
      db.from("provider_models").select("id, provider, model, sort_order").order("sort_order"),
      db.from("provider_order").select("provider").order("sort_order"),
    ]);
    if (keys.error || models.error || order.error) return fail("Could not load your keys.");

    const ranked = order.data.map((r) => r.provider as AiKeyProvider);
    const config: KeyConfig = {
      keys: keys.data.map((r) => ({
        id: r.id,
        provider: r.provider,
        label: r.label,
        sortOrder: r.sort_order,
        hint: r.hint,
        lastOk: r.last_ok ?? null,
        lastMessage: r.last_message ?? null,
        lastCheckedAt: r.last_checked_at ?? null,
      })),
      models: models.data.map((r) => ({ id: r.id, provider: r.provider, model: r.model, sortOrder: r.sort_order })),
      providerOrder: [...ranked, ...AI_KEY_PROVIDERS.filter((p) => !ranked.includes(p))],
    };
    return ok(config);
  },

  addKeys: (provider, secrets) => change({ action: "addKeys", provider, secrets }),
  removeKey: (id) => change({ action: "remove", id }),
  reorderKeys: (ids) => change({ action: "reorder", ids }),

  async testKeys(id) {
    const res = await callFunction<{ results: KeyTestResult[] }>("keys", { action: "test", id });
    return res.ok ? ok(res.value.results) : res;
  },

  mapKey() {
    mapKey ??= callFunction<{ key: string | null }>("keys", { action: "mapKey" }).then((res) => {
      if (res.ok) return ok(res.value.key);
      mapKey = null;
      return res;
    });
    return mapKey;
  },

  setModels: (provider, models) => change({ action: "setModels", provider, models }),
  reorderProviders: (providers) => change({ action: "reorderProviders", providers }),
};
