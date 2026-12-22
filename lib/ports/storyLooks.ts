import type { StoryTheme } from "./ai";
import type { MediaPicture, MediaTrack } from "./media";
import type { Result } from "./result";

export interface SavedMedia {
  stickers: MediaPicture[];
  tracks: MediaTrack[];
  /** When they were searched for, in milliseconds. */
  lookedAt: number;
}

/** Everything about a story that is chosen rather than counted. */
export interface StoryLook {
  /** Settles the extra slides, their order, backgrounds and layouts. */
  seed: number;
  /** The id of its background style. */
  style: string | null;
  theme: StoryTheme | null;
  media: SavedMedia | null;
  /** The id of its fun fact. */
  fact: string | null;
}

/** The looks of stories, stored in the database so every device shows the same one. */
export interface StoryLookRepository {
  /** The story's look. When it has none yet, or only one from an older version of the app, `mine` becomes it. */
  open(kind: string, period: string, version: number, mine: StoryLook): Promise<Result<StoryLook>>;
  /** Adds a part to the look with this seed, unless it already has that part and `replace` is off. Answers with the look as it then stands: another device may have been first. */
  fill<K extends "style" | "theme" | "media" | "fact">(kind: string, period: string, seed: number, part: K, value: StoryLook[K], replace?: boolean): Promise<Result<StoryLook>>;
  /** Starts the story over with a new look. */
  restart(kind: string, period: string, version: number, seed: number): Promise<Result<void>>;
}
