// lib/ports/ai.ts
import type { ExtractedData } from "@/lib/domain/extraction";
import type { AskPlan } from "@/lib/domain/askPlan";
import type { LogFilter } from "@/lib/domain/askLog";
import type { MovingDates } from "@/lib/domain/holidays";
import type { Result } from "./result";

/** What the AI chooses for one story: a sentence for each fact, picture searches and music styles. */
export interface StoryTheme {
  /** The AI's wording of each fact, by the fact's id. */
  lines: Record<string, string>;
  /** A short aside on one of the facts, by the fact's id, or none; missing from an older server. */
  remarks?: Record<string, string>;
  /** The stickers that go with each fact, by the fact's id: none, two or three names from `pictures` or the app's own. */
  picks: Record<string, string[]>;
  /** A thing to look for; `parts` are the separate things to try when a pair has one combined word that finds nothing. */
  pictures: { word: string; parts: string[] }[];
  /** The music styles that suit the story, from the ones given; these get a better chance. */
  music: string[];
  /** The id of the background look it chose; null or missing when it chose none the app has. */
  style?: string | null;
}

/** What the AI is told about a story. */
export interface StoryThemeInput {
  label: string;
  titles: string[];
  places: string[];
  festival: string | null;
  season: string;
  /** From the viewings in the story: the most common genres, the decades the titles came out, their original languages, and formats such as IMAX. */
  genres: string[];
  decades: string[];
  languages: string[];
  formats: string[];
  /** The true sentences the story can show, each with the key part its rewording must keep. */
  facts: { id: string; key: string; say: string }[];
  /** The ids of the facts this story really shows, which the aside may be about. */
  remarkOn: string[];
  /** Stickers the app always has, which the AI may choose as well. */
  stickers: string[];
  /** The music styles to choose from. */
  musicStyles: string[];
  /** Pictures used for the last few stories, so the next one is different. */
  recentPictures: string[];
  /** The background looks to choose from, each "id: what it is", and the ids of the last few used. */
  styles: string[];
  recentStyles: string[];
}

/** The AI jobs the app uses. */
export interface AiProvider {
  /** Reads ticket text into structured data. */
  /** Reads a ticket. The same text is answered from memory unless `fresh` is set (a rescan). */
  extractTicket(text: string, fresh?: boolean): Promise<Result<ExtractedData>>;
  /** Which of these places the ticket is for, by its position in the list, or null for none of them. */
  pickPlace(ticket: string, places: { name: string; address: string | null }[]): Promise<Result<number | null>>;
  /** The dates of the holidays that move, for one year. Each date is checked before it is returned. */
  holidayDates(year: number, slugs: string[]): Promise<Result<MovingDates>>;
  /** The words, picture searches and music styles for a story. The reply is checked before it is returned. */
  storyTheme(input: StoryThemeInput): Promise<Result<StoryTheme>>;
  /** Turns a plain-language question about the log into filters. */
  askLog(question: string): Promise<Result<{ filter: LogFilter; plan: AskPlan }>>;
}
