// lib/domain/storyMusic.ts
// Which music a story gets. Everything is a matter of chance: styles and songs heard lately come up less often, ones that suit the
// story and cheerful ones more often, and holiday songs only now and then, when their season is on.
//
// It tells cheerful songs from downers by what is written about them. The music library has no mood of its own, so this goes by a
// song's title, tags and genres; one with little written about it can still slip through.

const DOWN = /\b(sad\w*|sorrow\w*|melanchol\w*|lonel\w*|alone|cry\w*|tears?|grief|griev\w*|mourn\w*|funeral|requiem|lament\w*|elegy|gloom\w*|depress\w*|heartbr\w*|broken|goodbye|farewell|pain\w*|hurt\w*|dead|death|dying|die|doom\w*|suicid\w*|somb\w*|moody|emotional|tragic|tragedy|dark\w*|horror|creepy|slow\w*|sleep\w*|lullab\w*|ambient|drone|meditat\w*|calm\w*|relax\w*|chill\w*|downtempo|lo-?fi|ballad\w*|cinematic|soundscape|noise|rain\w*|lost|nostalgi\w*)\b/;
const UP = /\b(happy|happiness|joy\w*|upbeat|uplift\w*|energetic|energy|party|danc\w*|fun|funk\w*|groov\w*|cheer\w*|positive|bright|summer|festiv\w*|celebrat\w*|disco|playful|lively|feel-?good|catchy)\b/;

export const isDowner = (about: string): boolean => DOWN.test(about);
export const isCheerful = (about: string): boolean => UP.test(about) && !DOWN.test(about);

/** The styles a story's music comes from: ones whose ordinary songs are lively. */
export const LIVELY_STYLES = [
  "funk", "disco", "nu disco", "dance pop", "happy pop", "synthpop", "eurodance", "funky house", "french house", "indie dance",
  "latin dance", "salsa", "samba", "cumbia", "merengue", "mambo", "reggaeton", "soca", "reggae", "ska",
  "surf rock", "rockabilly", "rock and roll", "power pop", "boogie", "swing", "electro swing", "gypsy jazz", "afrobeat", "bhangra",
] as const;

const HOLIDAY = /\b(christmas\w*|x-?mas|santa|jingle|no[e\u00eb]l|carols?|caroling|snow\w*|sleigh\w*|reindeer|rudolph|advent|yule\w*|mistletoe|wonderland|nutcracker|navidad|weihnacht\w*|holidays|holiday season|new years?|halloween|spooky|hanukkah|chanukah|easter)\b/;
/** Belongs to a holiday, so it would sound out of place on any other day. */
export const isHolidaySong = (about: string): boolean => HOLIDAY.test(about);

/**
 * How often one of a story's four songs is a holiday one: always on a festival's day, and now and then for a month or year made in
 * December. It takes a random place among the four, so it plays about 1 time in 4 on the day and 1 in 10 in December.
 */
export const FESTIVE_CHANCE = { onTheDay: 1, inDecember: 0.4 };

/** One of the list at random, by weight; undefined when nothing has any. */
export function pickWeighted<T>(list: readonly T[], weight: (item: T) => number, random: () => number): T | undefined {
  const weights = list.map((item) => Math.max(0, weight(item)));
  let at = random() * weights.reduce((a, b) => a + b, 0);
  return list.find((_, i) => weights[i] > 0 && (at -= weights[i]) < 0);
}

/** The whole list in a random order in which heavier items tend to come first. */
export function orderedByChance<T>(list: readonly T[], weight: (item: T) => number, random: () => number): T[] {
  const left = [...list];
  const out: T[] = [];
  for (let next = pickWeighted(left, weight, random); next !== undefined; next = pickWeighted(left, weight, random)) {
    out.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return out;
}

/** How likely something heard lately is to come up again: hardly at all right after, and more the longer ago it was. `heard` is newest first. */
export function freshness(item: string, heard: readonly string[], remembered: number): number {
  const ago = heard.indexOf(item);
  return ago < 0 ? 1 : 0.03 + (0.97 * ago) / remembered;
}

/** A song's chance among those found: none for a sad one, more for a cheerful one, less for one heard lately. */
export const songChance = (about: string, fresh: number): number => (isDowner(about) ? 0 : isCheerful(about) ? 3 : 1) * fresh;
