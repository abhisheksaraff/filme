// lib/domain/storyMusic.ts
// Tells cheerful songs from downers by what is written about them. The music library has no mood of its own, so this goes by a
// song's title, tags and genres; one with little written about it can still slip through.

const DOWN = /\b(sad\w*|sorrow\w*|melanchol\w*|lonel\w*|alone|cry\w*|tears?|grief|griev\w*|mourn\w*|funeral|requiem|lament\w*|elegy|gloom\w*|depress\w*|heartbr\w*|broken|goodbye|farewell|pain\w*|hurt\w*|dead|death|dying|die|doom\w*|suicid\w*|somb\w*|moody|emotional|tragic|tragedy|dark\w*|horror|creepy|slow\w*|sleep\w*|lullab\w*|ambient|drone|meditat\w*|calm\w*|relax\w*|chill\w*|downtempo|lo-?fi|ballad\w*|cinematic|soundscape|noise|rain\w*|lost|nostalgi\w*)\b/;
const UP = /\b(happy|happiness|joy\w*|upbeat|uplift\w*|energetic|energy|party|danc\w*|fun|funk\w*|groov\w*|cheer\w*|positive|bright|summer|festiv\w*|celebrat\w*|disco|playful|lively|feel-?good|catchy)\b/;

export const isDowner = (about: string): boolean => DOWN.test(about);
export const isCheerful = (about: string): boolean => UP.test(about) && !DOWN.test(about);

/** The songs worth playing, the ones known to be cheerful first; the order within each group is kept. */
export function cheerfulFirst<T>(songs: readonly T[], about: (song: T) => string): T[] {
  const fine = songs.filter((s) => !isDowner(about(s)));
  return [...fine.filter((s) => isCheerful(about(s))), ...fine.filter((s) => !isCheerful(about(s)))];
}
