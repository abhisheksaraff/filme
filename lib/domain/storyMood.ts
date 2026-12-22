// lib/domain/storyMood.ts
// What a story should look and sound like: its base colour, which cut-out pictures to look for and what
// music to look for, from the period it covers and the festival on that day, if any.
import { activeHoliday, type MovingDates, type Theme } from "./holidays";
import type { StoryKind } from "./stories";

export interface Mood {
  /** Base hue in degrees, used for slides with no poster of their own. */
  hue: number;
  holiday: Theme | null;
  /** "winter", "spring", "summer" or "autumn". */
  season: string;
  /** The festival's own phrases to search for cut-out pictures, best first; empty with no festival. */
  stickers: string[];
  /** The festival's own cheerful phrases to search for music, best first; empty with no festival. */
  music: string[];
}

const SEASON_HUE = { winter: 215, spring: 140, summer: 32, autumn: 18 } as const;

/** What to look for on each festival's days; the first words describe the picture, the rest are fallbacks. */
const FESTIVAL: Record<string, { stickers: string[]; music: string[] }> = {
  "new-year": { stickers: ["fireworks", "champagne", "party popper"], music: ["new year party", "party dance"] },
  valentines: { stickers: ["red rose", "heart", "love letter"], music: ["happy love pop", "soul love"] },
  "lunar-new-year": { stickers: ["red lantern", "dragon", "red envelope"], music: ["chinese new year", "chinese festival drums"] },
  "st-patricks": { stickers: ["shamrock", "pot of gold", "leprechaun hat"], music: ["irish jig", "irish dance"] },
  easter: { stickers: ["easter egg", "bunny", "tulip"], music: ["happy spring", "cheerful ukulele"] },
  "eid-al-fitr": { stickers: ["crescent moon", "lantern", "mosque"], music: ["arabic dance", "arabic pop"] },
  "eid-al-adha": { stickers: ["crescent moon", "lantern", "mosque"], music: ["arabic dance", "arabic pop"] },
  "canada-day": { stickers: ["maple leaf", "fireworks", "canadian flag"], music: ["upbeat folk", "summer party"] },
  birthday: { stickers: ["birthday cake", "party hat", "balloons"], music: ["birthday party", "happy party"] },
  diwali: { stickers: ["diya lamp", "rangoli", "firework"], music: ["bhangra", "indian dance"] },
  halloween: { stickers: ["jack o lantern", "ghost", "witch hat"], music: ["halloween party", "spooky funk"] },
  hanukkah: { stickers: ["menorah", "dreidel", "star of david"], music: ["klezmer dance", "klezmer"] },
  christmas: { stickers: ["christmas ornament", "candy cane", "snowman"], music: ["jingle bells", "upbeat christmas"] },
};

function seasonOf(month: number): keyof typeof SEASON_HUE {
  return month === 12 || month <= 2 ? "winter" : month <= 5 ? "spring" : month <= 8 ? "summer" : "autumn";
}

/** The festival on a given day, or null. It does not depend on the user's theme settings. */
export function festivalOn(date: Date, moving: MovingDates): Theme | null {
  return activeHoliday(date, { holidayThemeEnabled: true, holidayTheme: null }, { moving, holidaysOnly: true });
}

/** The mood of a story. Only a day story takes on a festival; months and years take their season. */
export function moodFor(kind: StoryKind, period: string, moving: MovingDates): Mood {
  const month = Number(period.slice(5, 7)) || 6;
  const season = seasonOf(kind === "year" ? 6 : month);
  const holiday = kind === "day" ? festivalOn(new Date(Number(period.slice(0, 4)), month - 1, Number(period.slice(8, 10))), moving) : null;
  const festival = holiday ? FESTIVAL[holiday.slug] : undefined;

  return {
    hue: holiday ? holiday.hue : SEASON_HUE[season],
    holiday,
    season,
    stickers: festival?.stickers ?? [],
    music: festival?.music ?? [],
  };
}
