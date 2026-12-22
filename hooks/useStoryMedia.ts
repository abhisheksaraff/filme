// hooks/useStoryMedia.ts
// Gets a story's cut-out pictures and music ready when it opens. Pictures are only kept when they really are cut-outs;
// the answer is remembered per story, and Home usually has done all of it already.
"use client";

import { useEffect, useState } from "react";
import type { Mood } from "@/lib/domain/storyMood";
import type { StoryTheme } from "@/lib/ports/ai";
import type { MediaPicture, MediaTrack } from "@/lib/ports/media";
import { heardSong, loadStoryMedia, nextSong, readyStickers, warmPictures } from "@/lib/storyLoaders";
import { devLog } from "@/lib/devLog";
import { preloadTrack } from "@/lib/storyAudio";

export interface StoryMedia {
  stickers: MediaPicture[];
  tracks: MediaTrack[];
  /** True once the pictures are fetched and the music is downloaded, so the story can open. */
  ready: boolean;
}

/** Empty lists until everything is ready; with no theme nothing is searched. */
export function useStoryMedia(storyKey: string | null, mood: Mood | null, theme: StoryTheme | null, fromAi = true): StoryMedia {
  const [media, setMedia] = useState<StoryMedia>({ stickers: [], tracks: [], ready: false });

  useEffect(() => {
    if (!storyKey || !mood || !theme) return;
    let cancelled = false;
    (async () => {
      const found = await loadStoryMedia(storyKey, mood, theme, fromAi);
      if (cancelled) return;
      // The story waits here, so its pictures and music are ready the moment it opens.
      const tracks = nextSong(storyKey, found.tracks, true);
      heardSong(tracks[0]);
      devLog("storyMusic", `${storyKey}: this time it starts with "${tracks[0]?.credit.title ?? "nothing"}"`, tracks.map((t) => t.credit.title));
      const [stickers] = await Promise.all([
        readyStickers(found.stickers).then(async (all) => {
          await warmPictures(all.map((s) => s.url));
          return all;
        }),
        preloadTrack(tracks),
      ]);
      if (!cancelled) setMedia({ stickers, tracks, ready: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [storyKey, mood, theme, fromAi]);

  return media;
}
