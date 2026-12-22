// lib/story/pages.ts
// Turns a story's slides into its screens: one short thought each. When a slide's sentence and its small facts are too much
// together, they follow on a second screen (or a third) where the picture stays and only the words change.
import { funLine, headlineOf, type Headline } from "@/lib/domain/storyText";
import type { Slide } from "@/lib/domain/stories";

export interface StoryPage {
  slide: Slide;
  /** Which picture and background this screen has; screens of the same slide share theirs. */
  scene: number;
  words: Headline;
  /** One small sentence under the large one. */
  small: string | null;
}

/** The most letters a slide's own sentence and its fact may have together on one screen. */
const TOGETHER = 60;
/** The same for a fact with a comparison under it, which is set small. */
const FACT_AND_FUN = 115;

/** A fact as a large sentence, its key part set larger; without one the whole sentence is one size. */
function factWords(fact: string, key: string | null | undefined): Headline {
  const text = fact.replace(/\.$/, "");
  const at = key ? text.toLowerCase().indexOf(key.toLowerCase()) : -1;
  if (!key || at < 0) return { before: text, key: "", after: "" };
  return { before: text.slice(0, at).trim(), key: text.slice(at, at + key.length), after: text.slice(at + key.length).replace(/^[\s.,!;:]+/, "").trim() };
}

export const lettersIn = (page: Pick<StoryPage, "words" | "small">): number =>
  page.words.before.length + page.words.key.length + page.words.after.length + (page.small?.length ?? 0);

export function pagesOf(slides: Slide[], lines: Record<string, string> = {}): StoryPage[] {
  return slides.flatMap((slide, scene): StoryPage[] => {
    const words = headlineOf(slide, lines);
    const fact = slide.fact ?? null;
    const fun = slide.fun ? funLine(slide.fun, lines) : null;
    const page = (w: Headline, small: string | null): StoryPage => ({ slide, scene, words: w, small });
    const own = lettersIn({ words, small: null });
    const only = fact && fun ? null : (fact ?? fun);
    if (!fact && !fun) return [page(words, null)];
    if (only && own + only.length <= TOGETHER) return [page(words, only)];
    if (!fact) return [page(words, null), page(factWords(fun as string, slide.fun?.key), null)];
    const second = factWords(fact, slide.factKey);
    if (!fun) return [page(words, null), page(second, null)];
    return fact.length + fun.length <= FACT_AND_FUN
      ? [page(words, null), page(second, fun)]
      : [page(words, null), page(second, null), page(factWords(fun, slide.fun?.key), null)];
  });
}

/** How long a screen stays: long enough to read it without hurrying, never dragging. */
export const pageMs = (page: StoryPage): number => Math.round(Math.min(7000, Math.max(4000, 2900 + lettersIn(page) * 38)));
