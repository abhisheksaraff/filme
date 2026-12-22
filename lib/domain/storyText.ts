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

/** A comparison with the public: the AI's wording only when it keeps the key part and every number, years included. */
export function funLine(fact: { id: string; key: string; say: string }, lines: Record<string, string> = {}): string {
  const text = lines[fact.id]?.trim() ?? "";
  const want = numbersIn(fact.say).sort().join();
  const same = text.length > 0 && text.length <= 220 && text.toLowerCase().includes(fact.key.toLowerCase()) && numbersIn(text).sort().join() === want && !NUMBER_WORDS.test(text);
  return same ? text : fact.say;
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
