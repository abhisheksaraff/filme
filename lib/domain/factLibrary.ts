// lib/domain/factLibrary.ts
// A few hundred ways to picture the time someone spent watching: walks, rides and flights it would cover, things it is long enough
// to do, what bodies, animals and planets get done meanwhile. Each is worked out from the real time, so only the ones that come out
// at a sensible size are offered. Distances are by road and all figures are rounded, everyday ones.

export interface FunFact {
  id: string;
  /** The part set large. */
  key: string;
  say: string;
  /** Facts of one sort share a group, so no sort crowds out the others. */
  group: string;
}

/** Road distances in kilometres. */
const TRIPS: [string, string, number][] = [
  ["Tokyo", "Yokohama", 30], ["Kyoto", "Osaka", 55], ["Toronto", "Hamilton", 68], ["Edinburgh", "Glasgow", 75], ["Melbourne", "Geelong", 75],
  ["Madrid", "Toledo", 75], ["Vienna", "Bratislava", 80], ["Amsterdam", "Rotterdam", 80], ["London", "Brighton", 87], ["London", "Oxford", 90],
  ["Vancouver", "Whistler", 120], ["Toronto", "Niagara Falls", 130], ["Munich", "Salzburg", 145], ["Paris", "Reims", 145], ["Mumbai", "Pune", 150],
  ["New York", "Philadelphia", 155], ["Sydney", "Newcastle", 160], ["Los Angeles", "San Diego", 195], ["Ottawa", "Montreal", 200], ["Amsterdam", "Brussels", 210],
  ["Dublin", "Galway", 210], ["Cairo", "Alexandria", 220], ["Rome", "Naples", 225], ["Delhi", "Agra", 230], ["Rome", "Florence", 280],
  ["Geneva", "Zurich", 280], ["Sydney", "Canberra", 285], ["Berlin", "Hamburg", 290], ["Calgary", "Edmonton", 300], ["Vienna", "Salzburg", 300],
  ["Lisbon", "Porto", 315], ["Boston", "New York", 345], ["Barcelona", "Valencia", 350], ["Berlin", "Prague", 350], ["Toronto", "Ottawa", 450],
  ["Kyoto", "Tokyo", 455], ["Paris", "Lyon", 465], ["Toronto", "Montreal", 540], ["San Francisco", "Los Angeles", 615], ["London", "Edinburgh", 650],
  ["Toronto", "New York", 790], ["Toronto", "Quebec City", 800], ["Rome", "Paris", 1420], ["Toronto", "Halifax", 1790], ["Toronto", "Miami", 2400],
  ["Toronto", "Vancouver", 4400], ["New York", "Los Angeles", 4500],
];

/** Usual hours in the air, one way. */
const FLIGHTS: [string, string, number][] = [
  ["Toronto", "New York", 1.5], ["Rome", "Athens", 2], ["London", "Rome", 2.5], ["Sydney", "Auckland", 3], ["Dubai", "Mumbai", 3], ["Toronto", "Miami", 3.25],
  ["Delhi", "Bangkok", 4], ["Toronto", "Cancun", 4], ["Toronto", "Calgary", 4.25], ["Toronto", "Vancouver", 5], ["Toronto", "Reykjavik", 5.5], ["New York", "Los Angeles", 6],
  ["Los Angeles", "Honolulu", 6], ["Toronto", "Lisbon", 6.75], ["Toronto", "London", 7], ["London", "Dubai", 7], ["Singapore", "Tokyo", 7], ["Toronto", "Paris", 7.5],
  ["New York", "Paris", 7.5], ["London", "New York", 8], ["Toronto", "Rome", 8.5], ["Mumbai", "London", 9.5], ["London", "Cape Town", 11.5], ["Los Angeles", "Tokyo", 11.5],
  ["Madrid", "Buenos Aires", 12.5], ["Toronto", "Dubai", 12.5], ["Toronto", "Tokyo", 13], ["Vancouver", "Hong Kong", 13], ["London", "Singapore", 13.5], ["Toronto", "Seoul", 14],
  ["Paris", "Tokyo", 14], ["Toronto", "Delhi", 14], ["Vancouver", "Sydney", 15.5], ["New York", "Singapore", 18.5],
];

/** Minutes each, what several are called, and the start of the sentence. */
const THINGS: [string, number, string, string][] = [
  ["laundry", 45, "loads of laundry", "You could have done"], ["popcorn", 3, "bags of popcorn", "You could have microwaved"], ["eggs", 10, "eggs one by one", "You could have boiled"],
  ["bread", 180, "loaves of bread in a row", "You could have baked"], ["cookies", 12, "batches of cookies", "You could have baked"], ["lasagna", 60, "lasagnas in a row", "You could have baked"],
  ["coffee", 5, "pots of coffee", "You could have brewed"], ["tea", 4, "cups of tea one by one", "You could have steeped"], ["pizza", 15, "frozen pizzas one by one", "You could have baked"],
  ["turkey", 240, "whole turkeys in a row", "You could have roasted"], ["shower", 8, "showers", "You could have taken"], ["nap", 20, "power naps", "You could have taken"],
  ["night", 480, "full nights of sleep", "You could have had"], ["teeth", 2, "tooth brushings", "You could have fitted in"], ["haircut", 40, "haircuts", "You could have sat through"],
  ["marathon", 270, "marathons", "You could have run"], ["half", 130, "half marathons", "You could have run"], ["fivek", 32, "five-kilometre races", "You could have run"], ["mile", 10, "miles", "You could have jogged"],
  ["football", 90, "football matches", "You could have watched"], ["hockey", 150, "hockey games", "You could have watched"], ["baseball", 160, "baseball games", "You could have watched"], ["basketball", 140, "basketball games", "You could have watched"],
  ["cricket", 210, "T20 cricket matches", "You could have watched"], ["tennis", 165, "five-set tennis matches", "You could have watched"], ["golf", 240, "rounds of golf", "You could have played"], ["chess", 60, "long games of chess", "You could have played"],
  ["bowling", 10, "games of bowling on your own", "You could have played"], ["monopoly", 90, "games of Monopoly", "You could have played"], ["puzzle", 480, "thousand-piece puzzles", "You could have finished"], ["crossword", 25, "crosswords", "You could have solved"],
  ["yoga", 60, "yoga classes", "You could have taken"], ["swim", 1, "laps of an Olympic pool", "You could have swum"], ["dog", 30, "dog walks", "You could have gone on"], ["dishes", 15, "sinks of dishes", "You could have washed"],
  ["car", 20, "cars", "You could have washed"], ["lawn", 45, "lawns", "You could have mowed"], ["scarf", 600, "scarves", "You could have knitted"], ["novel", 480, "novels", "You could have read"],
  ["gatsby", 210, "copies of The Great Gatsby", "You could have read"], ["song", 3.5, "songs", "You could have listened to"], ["album", 42, "albums", "You could have listened to"], ["ninth", 70, "performances of Beethoven's Ninth", "You could have heard"],
  ["ring", 900, "complete Ring cycles", "You could have heard"], ["nutcracker", 110, "performances of The Nutcracker", "You could have seen"], ["hamlet", 240, "uncut performances of Hamlet", "You could have seen"], ["sitcom", 22, "sitcom episodes", "You could have watched"],
  ["titanic", 195, "showings of Titanic", "You could have fitted in"], ["wind", 238, "showings of Gone with the Wind", "You could have fitted in"], ["lotr", 686, "extended Lord of the Rings trilogies", "You could have watched"], ["godfather", 539, "Godfather trilogies", "You could have watched"],
  ["future", 342, "Back to the Future trilogies", "You could have watched"], ["potter", 1179, "runs of all eight Harry Potter films", "You could have watched"], ["toy", 376, "runs of the first four Toy Story films", "You could have watched"], ["shorts", 8, "silent film shorts", "You could have watched"],
  ["elevator", 1, "rides to the top of the CN Tower", "You could have taken"], ["niagara", 20, "boat trips to the foot of Niagara Falls", "You could have taken"], ["ferris", 30, "turns on the London Eye", "You could have taken"],
  ["golden", 35, "walks across the Golden Gate Bridge", "You could have taken"], ["brooklyn", 25, "walks across the Brooklyn Bridge", "You could have taken"], ["champs", 25, "strolls down the Champs-Élysées", "You could have taken"], ["park", 120, "walks around Central Park", "You could have taken"],
];

/** What happens in an hour: how much, how it is counted, and the sentence round it. */
const MEANWHILE: { id: string; each: number; unit: string; say: (amount: string, time: string) => string }[] = [
  { id: "heart", each: 4200, unit: "times", say: (n, t) => `Your heart beat about ${n} in those ${t}.` },
  { id: "blink", each: 900, unit: "times", say: (n, t) => `You blinked about ${n} in those ${t}.` },
  { id: "breath", each: 900, unit: "breaths", say: (n, t) => `You took about ${n} in those ${t}.` },
  { id: "blood", each: 300, unit: "litres", say: (n, t) => `Your heart pumped about ${n} of blood in those ${t}.` },
  { id: "frames", each: 86_400, unit: "pictures", say: (n, t) => `At 24 a second, ${n} went past your eyes in those ${t}.` },
  { id: "sun", each: 107_000, unit: "km", say: (n, t) => `The Earth moved ${n} around the Sun in those ${t}.` },
  { id: "station", each: 27_600, unit: "km", say: (n, t) => `The space station flew ${n} in those ${t}.` },
  { id: "voyager", each: 61_000, unit: "km", say: (n, t) => `Voyager 1 got ${n} further from the Sun in those ${t}.` },
  { id: "moon", each: 3680, unit: "km", say: (n, t) => `The Moon travelled ${n} in those ${t}.` },
  { id: "light", each: 1_079_000_000, unit: "km", say: (n, t) => `Light travelled ${n} in those ${t}.` },
  { id: "lightning", each: 158_000, unit: "times", say: (n, t) => `Lightning flashed about ${n} around the world in those ${t}.` },
  { id: "births", each: 15_000, unit: "babies", say: (n, t) => `About ${n} were born around the world in those ${t}.` },
  { id: "hummingbird", each: 180_000, unit: "times", say: (n, t) => `A hummingbird could beat its wings ${n} in ${t}.` },
  { id: "bee", each: 828_000, unit: "times", say: (n, t) => `A honeybee could beat its wings ${n} in ${t}.` },
  { id: "snail", each: 48, unit: "metres", say: (n, t) => `A garden snail could crawl ${n} in ${t}.` },
  { id: "sloth", each: 240, unit: "metres", say: (n, t) => `A sloth in a hurry could cover ${n} in ${t}.` },
  { id: "tortoise", each: 270, unit: "metres", say: (n, t) => `A giant tortoise could walk ${n} in ${t}.` },
  { id: "penguin", each: 8, unit: "km", say: (n, t) => `An emperor penguin could swim ${n} in ${t}.` },
  { id: "goose", each: 65, unit: "km", say: (n, t) => `A Canada goose could fly ${n} in ${t}.` },
  { id: "bamboo", each: 3.8, unit: "cm", say: (n, t) => `The fastest bamboo could grow ${n} in ${t}.` },
  { id: "steps", each: 6000, unit: "steps", say: (n, t) => `You could have walked ${n} in ${t}.` },
  { id: "typing", each: 2400, unit: "words", say: (n, t) => `You could have typed ${n} in ${t}.` },
  { id: "reading", each: 40, unit: "pages", say: (n, t) => `You could have read ${n} in ${t}.` },
  { id: "horse", each: 13, unit: "km", say: (n, t) => `A horse could trot ${n} in ${t}.` },
  { id: "bullet", each: 285, unit: "km", say: (n, t) => `A Japanese bullet train could cover ${n} in ${t}.` },
];

/** Hours of sleep a day. */
const SLEEPERS: [string, number][] = [["An elephant", 2], ["A horse", 3], ["A cow", 4], ["A guinea pig", 9], ["A dog", 11], ["A cat", 13], ["A lion", 16], ["A python", 18], ["A little brown bat", 20]];

/** Heights in metres. */
const TOWERS: [string, number][] = [["the Eiffel Tower", 330], ["the CN Tower", 553], ["the Empire State Building", 443], ["the Burj Khalifa", 830], ["the Statue of Liberty", 93], ["the Great Pyramid", 139], ["Big Ben", 96], ["Mount Everest", 8849], ["Mount Fuji", 3776], ["Niagara Falls", 57]];

/** A count people can take in: rounded, and in words from a million up. */
export function roundCount(n: number): string {
  const tidy = (v: number) => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
  if (n >= 1e9) return `${tidy(n / 1e9)} billion`;
  if (n >= 1e6) return `${tidy(n / 1e6)} million`;
  const step = n >= 10_000 ? 1000 : n >= 1000 ? 100 : n >= 100 ? 10 : 1;
  return (Math.round(n / step) * step).toLocaleString("en");
}

const count = (n: number) => n.toLocaleString("en");
/** A number of days, in years once there are too many to picture. */
const daysOf = (n: number) => (n >= 730 ? `${count(Math.round(n / 365))} years` : `${n} days`);

/** All the facts that come out at a sensible size for this much watching. */
export function timeFacts(minutes: number, movieMinutes: number): FunFact[] {
  const hours = minutes / 60;
  if (minutes < 30) return [];
  const time = minutes < 120 ? `${minutes} minutes` : `${Math.round(hours).toLocaleString("en")} hours`;
  const out: FunFact[] = [];
  const add = (group: string, id: string, key: string, say: string) => out.push({ id: `${group}-${id}`, group, key, say });

  for (const [from, to, km] of TRIPS) {
    const slug = `${from}-${to}`.toLowerCase().replace(/\W+/g, "-");
    // Long enough to get there, and not so long that a longer trip would say it better.
    const walk = (hours * 5) / km, ride = (hours * 20) / km;
    if (walk >= 1 && walk < 2.2) add("walk", slug, `${from} to ${to}`, `In ${time} you could walk from ${from} to ${to}.`);
    if (ride >= 1 && ride < 1.8) add("ride", slug, `${from} to ${to}`, `In ${time} you could cycle from ${from} to ${to}.`);
  }
  for (const [from, to, each] of FLIGHTS) {
    const n = Math.floor(hours / each);
    const slug = `${from}-${to}`.toLowerCase().replace(/\W+/g, "-");
    if (n === 1) add("flight", slug, `${from} to ${to}`, `You could have flown from ${from} to ${to} in this time frame.`);
    else if (n >= 2 && n <= 30) add("flight", slug, `${n} times`, `You could have flown from ${from} to ${to} ${n} times in this time frame.`);
  }
  for (const [id, each, name, start] of THINGS) {
    const n = Math.floor(minutes / each);
    if (n >= 2 && n <= 250) add("thing", id, `${n} ${name}`, `${start} ${n} ${name} in this time frame.`);
  }
  for (const { id, each, unit, say } of MEANWHILE) {
    const amount = `${roundCount(each * hours)} ${unit}`;
    add("meanwhile", id, amount, say(amount, time));
  }
  for (const [animal, each] of SLEEPERS) {
    const n = Math.round(hours / each);
    if (n >= 2) add("sleeper", animal.toLowerCase().replace(/\W+/g, "-"), daysOf(n), `${animal} takes ${daysOf(n)} to sleep for ${time}.`);
  }
  // Thirty-five millimetre film runs at 27.4 metres a minute.
  const metres = movieMinutes * 27.4;
  if (metres >= 1000) {
    add("film", "length", `${roundCount(metres / 1000)} km`, `On real film, your movies would be a strip ${roundCount(metres / 1000)} km long.`);
    for (const [name, tall] of TOWERS) {
      const n = Math.floor(metres / tall);
      if (n >= 2) add("film", name.toLowerCase().replace(/\W+/g, "-"), `${n.toLocaleString("en")} times`, `On real film, your movies would be ${n.toLocaleString("en")} times as tall as ${name}.`);
    }
  }
  const orbits = Math.floor(minutes / 92);
  if (orbits >= 2) add("space", "orbits", `${count(orbits)} times`, `The space station circled the Earth ${count(orbits)} times in this time frame.`);
  // Apollo 11 reached the Moon after about 76 hours.
  const moon = hours / 76;
  if (moon >= 0.05) add("space", "apollo", moon < 1 ? `${Math.round(moon * 100)}%` : `${Math.floor(moon) === 1 ? "once" : `${count(Math.floor(moon))} times`}`,
    moon < 1 ? `Apollo 11 would have been ${Math.round(moon * 100)}% of the way to the Moon after ${time}.` : `Apollo 11 could have reached the Moon ${Math.floor(moon) === 1 ? "once" : `${count(Math.floor(moon))} times`} in this time frame.`);
  const sunlight = Math.floor(minutes / 8.3);
  if (sunlight >= 2) add("space", "sunlight", `${count(sunlight)} times`, `Sunlight could have made the trip from the Sun to the Earth ${count(sunlight)} times.`);
  return out;
}
