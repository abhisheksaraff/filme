// hooks/useMapKey.ts
"use client";

import { useEffect, useState } from "react";
import { services } from "@/lib/services";

/** The key the app was built with, used when none saved in the app works. */
const BUILT_IN = process.env.NEXT_PUBLIC_CARTO_KEY ?? "";

/** The key for the map picture: undefined until known, empty when there is none. */
export function useMapKey(): string | undefined {
  const [key, setKey] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    services.keys.mapKey().then((res) => {
      if (!cancelled) setKey((res.ok ? res.value : null) ?? BUILT_IN);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return key;
}
