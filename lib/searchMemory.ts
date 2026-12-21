// lib/searchMemory.ts
// Keeps the Search page as you left it (what you typed, the filters, the AI's answer, the results and where you had scrolled to)
// for as long as the tab is open, so coming back from anywhere shows it again without asking TMDB or the AI a second time.
// It starts over only when Search is opened fresh: from Home's search bar, or from a search button on another page.
"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

const KEY = "filme_search";
/** Only the latest searches' results are kept, so the store does not slowly fill up. */
const MAX_RESULTS = 20;

interface Store {
  /** The page's own state (typed text, filters, Ask AI, the plan, the pills). */
  state: Record<string, unknown>;
  /** Results by what was searched for, newest last. */
  results: [string, unknown][];
  /** The AI's answers by question, so the same question never costs twice. */
  answers: [string, unknown][];
  scroll: number;
}

const empty = (): Store => ({ state: {}, results: [], answers: [], scroll: 0 });

function read(): Store {
  if (typeof window === "undefined") return empty();
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? { ...empty(), ...(JSON.parse(raw) as Store) } : empty();
  } catch {
    return empty();
  }
}

let store: Store = read();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

/** Written a moment after the last change, so typing or scrolling does not write on every key or frame. */
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(store));
    } catch {
      // Storage full or switched off: the page still works, it just will not remember.
    }
  }, 200);
}

const questionKey = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

export const searchMemory = {
  /** Call during the tap that opens Search fresh (Home's search bar, a search button on another page): it starts over. */
  fresh() {
    store = { ...empty(), answers: store.answers };
    save();
  },
  /** Everything forgotten, AI answers included; for signing out. */
  clear() {
    store = empty();
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Nothing to clear.
    }
  },
  results<T>(key: string): T | undefined {
    return store.results.find(([k]) => k === key)?.[1] as T | undefined;
  },
  keepResults(key: string, value: unknown) {
    store.results = [...store.results.filter(([k]) => k !== key), [key, value] as [string, unknown]].slice(-MAX_RESULTS);
    save();
  },
  /** Drops every kept result, for when what they were made from changed (a collection of yours edited). */
  forgetResults() {
    store.results = [];
    save();
  },
  answer<T>(question: string): T | undefined {
    return store.answers.find(([k]) => k === questionKey(question))?.[1] as T | undefined;
  },
  keepAnswer(question: string, value: unknown) {
    const k = questionKey(question);
    store.answers = [...store.answers.filter(([q]) => q !== k), [k, value] as [string, unknown]].slice(-MAX_RESULTS);
    save();
  },
  scroll: () => store.scroll,
  keepScroll(y: number) {
    store.scroll = y;
    save();
  },
};

/** Like useState, but the value is kept for the Search page until it is opened fresh. The key must be unique on the page. */
export function useSearchState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => (key in store.state ? (store.state[key] as T) : initial));
  useEffect(() => {
    store.state[key] = value;
    save();
  }, [key, value]);
  return [value, setValue];
}
