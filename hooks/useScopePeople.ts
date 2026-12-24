// hooks/useScopePeople.ts
// Follows the season and episode typed in an entry form and fetches who worked on that very one.
"use client";

import { useEffect, useEffectEvent } from "react";
import { peopleOf, type ScopePerson } from "@/lib/scopePeople";
import type { EntryDraft } from "@/components/entryDraft";

/** Typing "1" on the way to "12" should not ask about episode 1. */
const DELAY_MS = 500;

const numberIn = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : null);

/** The season and episode a form is about; null for a whole series or anything that is not a show. */
export function scopeIn(draft: Pick<EntryDraft, "category" | "season" | "episode"> | null): { season: number; episode: number | null } | null {
  const season = draft?.category === "TV Show" ? numberIn(draft.season) : null;
  return season === null || !draft ? null : { season, episode: numberIn(draft.episode) };
}

/**
 * Calls `onPeople` with everyone on the season or episode in the form, now and after each change of it, and with null when the
 * form is about the whole series or nobody is known for that part, so the show's own people are used.
 */
export function useScopePeople(tmdbId: number | null, mediaId: string | null, draft: EntryDraft | null, onPeople: (people: ScopePerson[] | null) => void): void {
  const scope = scopeIn(draft);
  const season = scope?.season ?? null;
  const episode = scope?.episode ?? null;
  const isShow = draft?.category === "TV Show";
  const give = useEffectEvent(onPeople);
  useEffect(() => {
    if (tmdbId === null || !isShow) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (season === null) return give(null);
      const res = await peopleOf({ tmdbId, mediaId }, season, episode);
      if (!cancelled) give(res.ok && res.value.length > 0 ? res.value : null);
    }, season === null ? 0 : DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tmdbId, mediaId, isShow, season, episode]);
}
