// lib/domain/storyText.ts
// The words on a story slide: one sentence said to you, with its key part (a number, a title, a place) set large. The AI may
// word the sentence, but its version is only used when it keeps the key part and brings in no number of its own.
import type { Slide } from "./stories";

export interface Headline {
  before: string;
  key: string;
  after: string;
}

const MAX_LENGTH = 120;
const numbersIn = (text: string): string[] => text.match(/\d+(?:[.,:]\d+)*/g) ?? [];
/** Counts written as words, which could hide a wrong number. "One" is left out, as it is mostly not a count. */
const NUMBER_WORDS = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|twice|double|half|hundreds?|thousands?)\b/i;

/** Whether an AI sentence says the same as the slide's own: the key part is there and every number comes from the slide. */
export function isFaithful(line: string, slide: Pick<Slide, "big" | "say">): boolean {
  const text = line.trim();
  if (!text || text.length > MAX_LENGTH || !text.toLowerCase().includes(slide.big.toLowerCase())) return false;
  const allowed = new Set(numbersIn(slide.say));
  if (!numbersIn(text).every((n) => allowed.has(n))) return false;
  const word = NUMBER_WORDS.exec(text.replace(slide.big, ""));
  return !word || slide.say.toLowerCase().includes(word[0].toLowerCase());
}

const REMARK_LENGTH = 100;

/** The words that carry meaning: four letters or more. */
const contentWords = (text: string): string[] => text.toLowerCase().match(/\p{L}{4,}/gu) ?? [];

/**
 * The AI's remark on a slide, when it adds something. One that names what the slide is about, or shares much of its wording, is only
 * saying the slide again and is left out; so is one that is long or brings in a number.
 */
export function remarkOf(slide: Pick<Slide, "topic" | "big" | "say" | "pictures">, remarks: Record<string, string>): string | null {
  const text = slide.topic ? remarks[slide.topic]?.trim().replace(/\.$/, "") : "";
  if (!text || text.length > REMARK_LENGTH || NUMBER_WORDS.test(text) || numbersIn(text).length > 0) return null;
  const words = contentWords(text);
  // A name is on the slide with a capital letter or as its key part; "movies" and the like are not names.
  const names = new Set([...(/\d/.test(slide.big) ? [] : contentWords(slide.big)), ...(slide.pictures ?? []).filter((p) => p.title && text.toLowerCase().includes(p.title.toLowerCase())).flatMap((p) => contentWords(p.title))]);
  if (words.some((w) => names.has(w))) return null;
  const said = new Set(contentWords(slide.say));
  return words.filter((w) => said.has(w)).length * 3 > words.length ? null : text;
}

/** The sentence for a slide, split round its key part. The AI's wording when it is faithful, otherwise the slide's own. */
export function headlineOf(slide: Slide, lines: Record<string, string> = {}): Headline {
  const ai = slide.topic ? lines[slide.topic] : undefined;
  const text = (ai && isFaithful(ai, slide) ? ai : slide.say).trim();
  const at = text.toLowerCase().indexOf(slide.big.toLowerCase());
  if (at < 0) return { before: "", key: text, after: "" };
  return {
    before: text.slice(0, at).trim(),
    key: text.slice(at, at + slide.big.length),
    // The key part sits on its own lines, so punctuation straight after it would start the next one.
    after: text.slice(at + slide.big.length).replace(/^[\s.,!;:]+/, "").trim(),
  };
}
