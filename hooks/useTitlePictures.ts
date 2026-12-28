// hooks/useTitlePictures.ts
// The posters and covers TMDB has for a title; none while they load or for a title that is not on TMDB.
"use client";

import { useEffect, useState } from "react";
import type { CatalogKind } from "@/lib/ports/catalog";
import { services } from "@/lib/services";

const NONE = { posters: [] as string[], backdrops: [] as string[] };

export function useTitlePictures(kind: CatalogKind | null, tmdbId: number | null): typeof NONE {
  const [found, setFound] = useState({ key: "", ...NONE });
  const key = kind && tmdbId !== null ? `${kind}:${tmdbId}` : "";
  useEffect(() => {
    if (!kind || tmdbId === null) return;
    let cancelled = false;
    services.catalog.images({ kind, tmdbId }).then((res) => !cancelled && res.ok && setFound({ key, ...res.value }));
    return () => {
      cancelled = true;
    };
  }, [key, kind, tmdbId]);
  return key !== "" && found.key === key ? found : NONE;
}
