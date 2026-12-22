// lib/adapters/supabase/SupabaseStoryLookRepository.ts
// What each story was made of, shared by all of your devices.
import { fail, ok, type Result } from "@/lib/ports/result";
import type { StoryLook, StoryLookRepository } from "@/lib/ports/storyLooks";
import { getSupabase } from "./client";

const PROBLEM = "Could not load this story's look.";
const table = () => getSupabase().from("story_looks");

async function read(kind: string, period: string): Promise<Result<(StoryLook & { version: number }) | null>> {
  const { data, error } = await table().select("version, seed, style, theme, media, fact").eq("kind", kind).eq("period", period).maybeSingle();
  return error ? fail(PROBLEM) : ok(data as (StoryLook & { version: number }) | null);
}

export const supabaseStoryLookRepository: StoryLookRepository = {
  async open(kind, period, version, mine) {
    const there = await read(kind, period);
    if (!there.ok) return there;
    if (there.value?.version === version) return ok(there.value);
    // A newer version of the app made it, so this one leaves it alone.
    if (there.value && there.value.version > version) return fail(PROBLEM);
    // Whichever device is first settles it; the others find its look when they read again.
    const { error } = there.value
      ? await table().update({ ...mine, version }).eq("kind", kind).eq("period", period).lt("version", version)
      : await table().upsert({ kind, period, version, ...mine }, { onConflict: "user_id,kind,period", ignoreDuplicates: true });
    if (error) return fail(PROBLEM);
    const now = await read(kind, period);
    return !now.ok ? now : now.value ? ok(now.value) : fail(PROBLEM);
  },

  async fill(kind, period, seed, part, value, replace = false) {
    const change = table().update({ [part]: value }).eq("kind", kind).eq("period", period).eq("seed", seed);
    const { error } = await (replace ? change : change.is(part, null));
    if (error) return fail(PROBLEM);
    const now = await read(kind, period);
    return !now.ok ? now : now.value ? ok(now.value) : fail(PROBLEM);
  },

  async restart(kind, period, version, seed) {
    const { error } = await table().upsert({ kind, period, version, seed, style: null, theme: null, media: null, fact: null }, { onConflict: "user_id,kind,period" });
    return error ? fail(PROBLEM) : ok(undefined);
  },
};
