// hooks/useStoryMemories.ts
// Ticket stubs and photos from the viewings a story slide talks about, loaded when the slide comes up and remembered
// for the rest of the visit. They decorate the slide round its edges.
"use client";

import { useEffect, useState } from "react";
import { services } from "@/lib/services";
import { WIDE_STUB } from "@/lib/story/tickets";

export interface Memory {
  id: string;
  url: string;
  kind: "stub" | "photo";
  /** The viewing it is from. */
  sessionId: string;
  /** Its height divided by its width, since tickets come upright, wide and square. */
  ratio: number;
}

/** A picture that has not loaded by then is taken to be a wide stub. */
const MEASURE_MS = 6000;

/** Loads a picture and gives its shape; it is then also ready to show. */
function shapeOf(url: string): Promise<number> {
  const measured = new Promise<number>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalHeight / img.naturalWidth : WIDE_STUB);
    img.onerror = () => resolve(WIDE_STUB);
    img.src = url;
  });
  return Promise.race([measured, new Promise<number>((resolve) => setTimeout(() => resolve(WIDE_STUB), MEASURE_MS))]);
}

const known = new Map<string, Memory[]>();
/** A slide about hundreds of viewings does not ask about all of them. */
const MAX_VIEWINGS = 12;

/** Up to `max` ids spread evenly along the list, so the picks come from all through the period and not just its start. */
function spread(ids: string[], max: number): string[] {
  if (ids.length <= max) return ids;
  return Array.from({ length: max }, (_, i) => ids[Math.floor((i * ids.length) / max)]);
}

/** The ones already loaded for these viewings, without waiting. */
export const knownMemories = (sessionIds: string[] | undefined): Memory[] =>
  spread(sessionIds ?? [], MAX_VIEWINGS).flatMap((id) => known.get(id) ?? []);

async function load(sessionId: string): Promise<Memory[]> {
  const hit = known.get(sessionId);
  if (hit) return hit;
  const [stubs, photos] = await Promise.all([services.images.list({ sessionId }, ["ticket"]), services.images.list({ sessionId }, ["photo"])]);
  const all: Memory[] = [
    ...(stubs.ok ? await Promise.all(stubs.value.map(async (i): Promise<Memory> => ({ id: i.id, url: i.url, kind: "stub", sessionId, ratio: await shapeOf(i.url) }))) : []),
    ...(photos.ok ? photos.value.map((i): Memory => ({ id: i.id, url: i.url, kind: "photo", sessionId, ratio: 1.25 })) : []),
  ];
  known.set(sessionId, all);
  return all;
}

/** Stubs and photos for the given viewings, stubs first; null until they have loaded. */
export function useStoryMemories(sessionIds: string[] | undefined): Memory[] | null {
  const [memories, setMemories] = useState<Memory[] | null>(null);
  const key = spread(sessionIds ?? [], MAX_VIEWINGS).join(",");

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    Promise.all(ids.map(load)).then((lists) => {
      if (cancelled) return;
      setMemories(lists.flat());
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return memories;
}
