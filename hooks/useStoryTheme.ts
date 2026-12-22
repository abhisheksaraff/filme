// hooks/useStoryTheme.ts
// Asks for a story's theme (its wording, picture searches and music styles) when the story opens. The AI is asked once
// and the answer is kept, so reopening costs nothing; Home usually has it ready already. Without an answer the story goes on with
// its own words and the app's own stickers.
"use client";

import { useEffect, useState } from "react";
import type { StoryTheme } from "@/lib/ports/ai";
import type { StoryStyle } from "@/lib/domain/storyStyles";
import { loadStoryTheme, storyStyle, themeWithoutAi, type StoryInput } from "@/lib/storyLoaders";

export interface StoryThemeState {
  /** Null until there is an answer, or it is clear there will be none. */
  theme: StoryTheme | null;
  /** The background style; known together with the theme. */
  style: StoryStyle | null;
  /** False when the AI could not be reached. */
  fromAi: boolean;
}

/** `input` is null until the story's content is known. */
export function useStoryTheme(storyKey: string | null, input: StoryInput | null): StoryThemeState {
  const [state, setState] = useState<StoryThemeState>({ theme: null, style: null, fromAi: true });
  const inputKey = input ? JSON.stringify(input) : null;

  useEffect(() => {
    if (!storyKey || !inputKey) return;
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      const res = await loadStoryTheme(storyKey, JSON.parse(inputKey) as StoryInput);
      const theme = res.ok ? res.value : themeWithoutAi(storyKey);
      const style = await storyStyle(storyKey, theme);
      if (!cancelled) setState({ theme, style, fromAi: res.ok });
    })();
    return () => {
      cancelled = true;
    };
  }, [storyKey, inputKey]);

  return state;
}
