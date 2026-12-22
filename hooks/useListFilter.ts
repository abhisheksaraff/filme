// hooks/useListFilter.ts
// A page's filter, kept on the account so it is the same after closing the app and on every device. The device's own copy is
// used at once; the account's replaces it as soon as it arrives, unless something was changed here in the meantime.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY_FILTER, listFilterSchema, type FilterPage, type ListFilter } from "@/lib/domain/listFilter";
import { services } from "@/lib/services";

/** A slider or a few quick taps are saved as one change. */
const SAVE_AFTER_MS = 600;
const keyOf = (page: FilterPage) => `filme-filter-${page}`;

interface Kept {
  filter: ListFilter;
  /** Changed here but not saved to the account yet. */
  pending: boolean;
}

function readKept(page: FilterPage): Kept | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(localStorage.getItem(keyOf(page)) ?? "null") as Partial<Kept> | null;
    const parsed = listFilterSchema.safeParse(value?.filter);
    return parsed.success ? { filter: parsed.data, pending: value?.pending === true } : null;
  } catch {
    return null;
  }
}

function keep(page: FilterPage, filter: ListFilter, pending: boolean): void {
  try {
    localStorage.setItem(keyOf(page), JSON.stringify({ filter, pending }));
  } catch {
    // It is still saved to the account.
  }
}

async function send(page: FilterPage, filter: ListFilter): Promise<void> {
  const res = await services.settings.saveListFilter(page, filter);
  // Only what was sent counts as saved; a change made meanwhile is sent by itself.
  if (res.ok && JSON.stringify(readKept(page)?.filter) === JSON.stringify(filter)) keep(page, filter, false);
}

export function useListFilter(page: FilterPage, ready: boolean): [ListFilter, (next: ListFilter) => void] {
  const [filter, setFilter] = useState<ListFilter>(() => readKept(page)?.filter ?? EMPTY_FILTER);
  const touched = useRef(false);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; filter: ListFilter } | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const kept = readKept(page);
    // A change that could not be saved last time goes up first, so the account's older copy never replaces it.
    if (kept?.pending) void send(page, kept.filter);
    else {
      void services.settings.listFilter(page).then((res) => {
        if (cancelled || touched.current || !res.ok) return;
        const theirs = res.value ?? EMPTY_FILTER;
        keep(page, theirs, false);
        setFilter((mine) => (JSON.stringify(mine) === JSON.stringify(theirs) ? mine : theirs));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [page, ready]);

  // Leaving the page, or the app, sends what is waiting at once.
  useEffect(() => {
    const flush = () => {
      const last = waiting.current;
      if (!last) return;
      clearTimeout(last.timer);
      waiting.current = null;
      void send(page, last.filter);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [page]);

  const change = useCallback((next: ListFilter) => {
    touched.current = true;
    setFilter(next);
    keep(page, next, true);
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { filter: next, timer: setTimeout(() => {
      waiting.current = null;
      void send(page, next);
    }, SAVE_AFTER_MS) };
  }, [page]);

  return [filter, change];
}
