// lib/adapters/imdb/ImdbList.ts
// One page of a public IMDb list, read by the `imdb-list` Edge Function because the phone cannot read IMDb's pages itself.
import { callFunction } from "@/lib/adapters/supabase/functions";
import type { ImdbLists } from "@/lib/ports/imdbLists";
import { fail, ok } from "@/lib/ports/result";

export const imdbList: ImdbLists = {
  async page(listId, page) {
    const res = await callFunction<{ name?: string | null; ids?: string[] }>("imdb-list", { list: listId, page });
    if (!res.ok) return fail(res.error);
    return ok({ name: res.value.name ?? null, ids: (res.value.ids ?? []).filter((id) => /^tt\d{5,10}$/.test(id)) });
  },
};
