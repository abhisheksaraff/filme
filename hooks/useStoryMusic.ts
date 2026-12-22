// hooks/useStoryMusic.ts
// Background music for a story. It starts only after a tap (phones do not allow sound before one) and
// plays through a volume control, so it stays quiet even when the phone's volume is up. A track whose server
// does not allow that is skipped rather than played loudly.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaTrack } from "@/lib/ports/media";
import { clearPreloaded, takePreloaded } from "@/lib/storyAudio";

const PREF = "filme-story-sound";
/** A fraction of full volume. */
const VOLUME = 0.16;

/** Whether you left story music on. */
export const storyMusicWanted = () => {
  try {
    return localStorage.getItem(PREF) === "on";
  } catch {
    return false;
  }
};

export function useStoryMusic(tracks: MediaTrack[]) {
  const [on, setOn] = useState(storyMusicWanted);
  const [playing, setPlaying] = useState<MediaTrack | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const context = useRef<AudioContext | null>(null);
  const gain = useRef<GainNode | null>(null);
  const started = useRef(false);
  /** Set when the story closes, so a track that finishes loading afterwards never starts. */
  const closed = useRef(false);
  /** The story is paused, so nothing may play until it goes on. */
  const paused = useRef(false);
  /** The address already set on the element by the preload, so it is not set again. */
  const preSrc = useRef<string | null>(null);

  const tryTrack = useCallback((first: number) => {
    const el = audio.current;
    if (!el) return;
    // Each track that cannot be loaded or played passes on to the next.
    const attempt = (i: number): void => {
      if (closed.current) return;
      if (i >= tracks.length) {
        console.info("[story music]", "none of the tracks could play");
        return;
      }
      const host = (() => {
        try {
          return new URL(tracks[i].url).host;
        } catch {
          return "?";
        }
      })();
      console.info("[story music]", `trying track ${i + 1} of ${tracks.length} from ${host}`, tracks[i].url);
      if (preSrc.current !== tracks[i].url) el.src = tracks[i].url;
      el.onerror = () => {
        // A site that does not allow playing its file here shows as a load error (MEDIA_ERR_SRC_NOT_SUPPORTED, code 4).
        console.info("[story music]", `track ${i + 1} failed to load`, el.error ? `code ${el.error.code}: ${el.error.message || "no message"}` : "", "(often the site does not allow playing its files from another website)");
        attempt(i + 1);
      };
      el.play().then(() => {
        // Paused while it was loading: it stays loaded and plays when the story goes on.
        if (paused.current && !closed.current) {
          el.pause();
          setPlaying(tracks[i]);
          return;
        }
        if (closed.current) {
          el.pause();
          return;
        }
        const ctx = context.current;
        if (ctx && gain.current) gain.current.gain.setTargetAtTime(VOLUME, ctx.currentTime, 1.2);
        console.info("[story music]", `playing: ${tracks[i].credit.title}`);
        setPlaying(tracks[i]);
      }).catch((err: unknown) => {
        // Pausing stops a play that had not begun; that is not a failed track.
        if (paused.current && err instanceof Error && err.name === "AbortError") return setPlaying(tracks[i]);
        console.info("[story music]", `track ${i + 1} would not play`, err instanceof Error ? `${err.name}: ${err.message}` : err);
        attempt(i + 1);
      });
    };
    attempt(first);
  }, [tracks]);

  const start = useCallback(() => {
    if (tracks.length === 0) console.info("[story music]", "nothing to play: no music was found for this story");
    if (tracks.length === 0 || started.current) return;
    started.current = true;
    if (!audio.current) {
      const pre = takePreloaded(tracks);
      const el = pre?.el ?? new Audio();
      preSrc.current = pre ? pre.track.url : null;
      // Without the server's permission the browser would play it silently through the volume control, so it errors instead and the next track is tried.
      el.crossOrigin = "anonymous";
      el.loop = true;
      audio.current = el;
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const node = ctx.createGain();
      node.gain.value = 0;
      ctx.createMediaElementSource(el).connect(node);
      node.connect(ctx.destination);
      context.current = ctx;
      gain.current = node;
    }
    void context.current?.resume();
    // Starts with the track that was downloaded ahead, if there was one.
    const first = preSrc.current ? tracks.findIndex((t) => t.url === preSrc.current) : 0;
    tryTrack(Math.max(0, first));
  }, [tracks, tryTrack]);

  const stop = useCallback(() => {
    started.current = false;
    audio.current?.pause();
    if (context.current && gain.current) gain.current.gain.value = 0;
    setPlaying(null);
  }, []);

  /** The speaker button. Must run inside the tap so the phone lets the sound start. */
  const toggle = useCallback(() => {
    const next = !on;
    setOn(next);
    try {
      localStorage.setItem(PREF, next ? "on" : "off");
    } catch {
      // The choice is just not remembered.
    }
    if (next) start();
    else stop();
  }, [on, start, stop]);

  /** Any tap on the story: a remembered "on" starts the music with the first one. */
  const touch = useCallback(() => {
    if (on) start();
  }, [on, start]);

  /** Stops the music where it is while the story is paused, and goes on from there. */
  const hold = useCallback((still: boolean) => {
    if (paused.current === still) return;
    paused.current = still;
    const el = audio.current;
    if (!el || !started.current) return;
    if (still) return el.pause();
    void context.current?.resume();
    el.play().then(() => {
      const ctx = context.current;
      if (ctx && gain.current) gain.current.gain.setTargetAtTime(VOLUME, ctx.currentTime, 0.2);
    }).catch(() => {
      // The phone did not let it start again; the speaker button still does.
    });
  }, []);

  // Closing the story ends its music for good, including a track that was still loading.
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      started.current = false;
      audio.current?.pause();
      void context.current?.close();
      audio.current = null;
      context.current = null;
      gain.current = null;
      clearPreloaded();
    };
  }, []);

  return { available: tracks.length > 0, on, playing, toggle, touch, hold };
}
