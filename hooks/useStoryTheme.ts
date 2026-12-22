// hooks/useStoryTheme.ts
// Asks for a story's theme (its wording, picture searches and music styles) when the story opens. The AI is asked once
// and the answer is kept, so reopening costs nothing; Home usually has it ready already. Without an answer the story goes on with
// its own words and the app's own stickers.
"use client";

import { useEffect, useState } from "react";
import type { StoryTheme } from "@/lib/ports/ai";
import { loadStoryTheme, themeWithoutAi, type StoryInput } from "@/lib/storyLoaders";

export interface StoryThemeState {
  /** Null until there is an answer, or it is clear there will be none. */
  theme: StoryTheme | null;
  /** False when the AI could not be reached. */
  fromAi: boolean;
}

/** `input` is null until the story's content is known. */
export function useStoryTheme(storyKey: string | null, input: StoryInput | null): StoryThemeState {
  const [state, setState] = useState<StoryThemeState>({ theme: null, fromAi: true });
  const inputKey = input ? JSON.stringify(input) : null;

  useEffect(() => {
    if (!storyKey || !inputKey) return;
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      const res = await loadStoryTheme(storyKey, JSON.parse(inputKey) as StoryInput);
      if (!cancelled) setState(res.ok ? { theme: res.value, fromAi: true } : { theme: themeWithoutAi(), fromAi: false });
    })();
    return () => {
      cancelled = true;
    };
  }, [storyKey, inputKey]);

  return state;
}
