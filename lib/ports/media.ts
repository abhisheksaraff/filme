// lib/ports/media.ts
// Openly licensed pictures and music, for decorating stories. Everything here is a nicety: failures just mean "nothing found".

/** The credit a Creative Commons work needs wherever it is shown. */
export interface MediaCredit {
  title: string;
  creator: string | null;
  /** For example "CC BY 4.0". */
  license: string;
}

export interface MediaPicture {
  url: string;
  /** The thing it was found for, so it goes on the slides that ask for that. */
  word?: string;
  /** The picture has a see-through pattern painted on as its background, which is cleared before it is shown. */
  painted?: boolean;
  credit: MediaCredit;
}

export interface MediaTrack {
  url: string;
  seconds: number;
  credit: MediaCredit;
  /** Its title, tags and genres in small letters, for telling a cheerful song from a sad one. */
  about?: string;
  /** The style it was found for. */
  style?: string;
}

export interface MediaSearch {
  /** PNG pictures for a phrase; callers check which are real cut-outs. */
  pictures(query: string): Promise<MediaPicture[]>;
  /** Music for a phrase, a minute to a few minutes long. */
  music(query: string): Promise<MediaTrack[]>;
}
