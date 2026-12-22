// lib/story/sample.ts
// The sample story: every kind of card with its smallest and largest numbers, made from invented viewings by the same code that makes
// the real ones. Your own posters are borrowed where there are enough, and drawn ones fill in.
import { everySlide, type Slide, type SlideDesign, type StoryKind } from "@/lib/domain/stories";
import { funFacts } from "@/lib/domain/publicFacts";
import type { StatRow } from "@/lib/domain/stats";
import { publicHours } from "@/lib/publicStats";

const TITLES = ["Paper Moons", "The Long Quiet", "Neon Harbor", "Glass Orchard", "Saltwater", "Midnight Ferry", "Red Kite", "Low Tide", "The Last Lighthouse", "Velvet Hour",
  "Cedar Street", "Northbound", "A Small Eclipse", "The Clockmaker", "Winter Fruit", "Echo Park Nights", "Blue Cartography", "Second Violin", "Tin Roof", "The Understudy",
  "Marigold", "Static", "Honest Weather", "Eleven Bridges"];
const LONG_TITLE = "The Unbelievably Long and Winding Journey of Nobody in Particular";
const INKS = [["#e8a33d", "#7a2430"], ["#8fb3c9", "#23384d"], ["#f0468a", "#2b1a63"], ["#7fc79a", "#17453c"], ["#5bc0de", "#0d4a6b"], ["#8a7bd8", "#1d1440"], ["#ef5b3a", "#6d1522"], ["#d9c7a0", "#5a6b58"]];

/** A simple drawn poster: two colours, a round moon and the title. */
function drawnPoster(title: string, i: number): string {
  const [a, b] = INKS[i % INKS.length];
  const lines = title.split(" ").reduce<string[]>((out, word) => {
    const last = out[out.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= 13) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
    return out;
  }, []).slice(0, 4);
  const text = lines.map((line, k) => `<text x="100" y="${268 - (lines.length - 1 - k) * 24}" font-family="Georgia,serif" font-size="21" fill="#fff" text-anchor="middle">${line}</text>`).join("");
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 200 300"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="200" height="300" fill="url(#a)"/><circle cx="${60 + ((i * 37) % 80)}" cy="${70 + ((i * 23) % 50)}" r="${34 + ((i * 11) % 22)}" fill="#fff" opacity=".82"/>${text}</svg>`)}`;
}

/** The most common names in a list. */
function commonest(names: string[]): string | null {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** The date so many days after 1 November 2026, going round the year. */
const dayAfter = (n: number, from = "2026-11-01") => new Date(Date.parse(from) + n * 86_400_000).toISOString().slice(0, 10);

export function sampleStory(mine: StatRow[], venue: string | null): { slides: Slide[]; rows: StatRow[] } {
  const own = [...new Set(mine.map((r) => r.posterPath))].filter((p): p is string => p !== null);
  const poster = (i: number) => own[i] ?? drawnPoster(TITLES[i % TITLES.length], i);
  const cinema = venue ?? "The Grand";
  const person = commonest(mine.flatMap((r) => r.actors)) ?? "Mara Quill";
  const hours = publicHours();
  const rows: StatRow[] = [];
  let made = 0;

  /** So many viewings, each its own title unless told otherwise. */
  const views = (n: number, change: (i: number) => Partial<StatRow> = () => ({})): StatRow[] =>
    Array.from({ length: n }, (_, i): StatRow => {
      const t = (change(i).tmdbId ?? i) as number;
      const row: StatRow = {
        id: `sample-${made++}`, mediaId: `s${t}`, title: TITLES[t % TITLES.length], category: "Movie", posterPath: poster(t), watchedOn: `2026-11-${pad((i % 28) + 1)}`, time: null,
        runtime: 118, releaseYear: 1990 + ((t * 7) % 36), venue: cinema, place: "cinema", tmdbId: t, collectionId: null, format: "Regular", addons: [], rating: null, score: null, tickets: null,
        language: "en", notes: null, scope: "show", season: null, episode: null, episodes: 1, seasons: 0, minutes: 118, genres: [], directors: [], actors: [], performers: [], ...change(i),
      };
      rows.push(row);
      return row;
    });

  const out: Slide[] = [];
  /** Adds one card of the slides these viewings give, named for what it shows. */
  const add = (label: string, topic: string, list: StatRow[], kind: StoryKind = "month", change: (s: Slide) => Slide = (s) => s) => {
    const slide = everySlide(list, kind, kind === "year" ? "2026" : kind === "day" ? "2026-11-14" : "2026-11", hours).find((s) => (s.topic ?? "wrap") === topic || s.topic?.startsWith(`${topic}-`));
    if (slide) out.push(change({ ...slide, heading: label, fun: null }));
  };
  const show = (n: number, i: number): Partial<StatRow> => ({ category: "TV Show", scope: "episode", tmdbId: n, season: 1, episode: i, minutes: 48 });

  add("Overview, fewest", "overview", views(1));
  add("Overview, a mix", "overview", views(9, (i) => (i < 5 ? {} : i < 8 ? show(20, i) : { category: "Concert", place: "venue" })));
  add("Overview, twelve", "overview", views(12));
  add("Overview, most", "overview", views(148, (i) => (i < 120 ? { tmdbId: i % 90 } : i < 140 ? show(90 + (i % 6), i) : { category: i % 2 ? "Concert" : "Live Event", tmdbId: 100 + i })));
  add("Watched the most, fewest", "most", views(4, (i) => ({ tmdbId: i < 2 ? 0 : i })));
  add("Watched the most, most", "most", views(30, (i) => ({ tmdbId: i < 14 ? 3 : i < 20 ? 5 : i < 24 ? 7 : i })));
  add("Watched the most, long title", "most", views(3, () => ({ tmdbId: 9, title: LONG_TITLE })));
  add("Favourite place, once", "place", views(1));
  add("Favourite place, seven", "place", views(7));
  add("Favourite place, most", "place", views(46));
  add("Favourite place, home", "place", views(5, () => ({ venue: "Home", place: "home" })));
  add("Format, once", "format", views(3, (i) => ({ format: i ? "Regular" : "IMAX", ...(i ? { format: `S${i}` } : {}) })).slice(0, 1).concat(views(2, (i) => ({ format: null, tmdbId: 10 + i }))));
  add("Format, seven", "format", views(9, (i) => ({ format: i < 7 ? "IMAX" : "Regular" })));
  add("Format, most", "format", views(40, () => ({ format: "Dolby Cinema" })));
  add("Format, a regular screen", "format", views(6));
  add("Busiest month, smallest", "busy", views(3), "year");
  add("Busiest month, biggest", "busy", views(38), "year");
  for (const n of [1, 2, 4, 7, 10]) add(`Tickets, ${n}`, "tickets", views(n, () => ({ tickets: 1 })));
  add("Tickets, most", "tickets", views(34, () => ({ tickets: 2 })));
  // Tickets come in every shape: upright, wide and square.
  const shaped = (label: string, ratios: number[]) => add(label, "tickets", views(ratios.length, () => ({ tickets: 1 })), "month", (slide) =>
    slide.design?.type === "tickets" ? { ...slide, design: { ...slide.design, outings: slide.design.outings.map((o, i) => ({ ...o, ratio: ratios[i] })) } } : slide);
  shaped("Tickets, one upright", [2.2]);
  shaped("Tickets, four upright", [2.2, 1.9, 2.4, 2.1]);
  shaped("Tickets, square", [1, 1, 1]);
  shaped("Tickets, mixed shapes", [2.2, 0.43, 1, 0.5, 1.8, 0.43]);
  shaped("Tickets, ten mixed", [2.2, 0.43, 1, 2, 0.5, 1.8, 0.43, 2.3, 1.1, 0.45]);
  add("Time, shortest", "time", views(1, () => ({ minutes: 64 })));
  add("Time, longest", "time", views(300, (i) => ({ tmdbId: i % 40, minutes: 131, ...(i > 200 ? show(41, i) : {}) })));
  add("Your era, old", "era", views(5, (i) => ({ releaseYear: 1931 + i * 6 })));
  add("Your era, new", "era", views(5, (i) => ({ releaseYear: 2026 - i })));
  add("Favourite day, fewest", "week", views(4, (i) => ({ watchedOn: i < 2 ? `2026-11-${pad(6 + i * 7)}` : `2026-11-${pad(8 + i)}` })));
  add("Favourite day, most", "week", views(60, (i) => ({ watchedOn: i < 34 ? `2026-11-${pad(7 + (i % 4) * 7)}` : `2026-11-${pad((i % 28) + 1)}` })));
  add("Streak, two days", "streak", views(3, (i) => ({ watchedOn: ["2026-11-05", "2026-11-13", "2026-11-14"][i] })));
  add("Streak, over two months", "streak", views(9, (i) => ({ watchedOn: dayAfter(i, "2026-10-27") })), "year");
  add("Streak, most", "streak", views(61, (i) => ({ watchedOn: dayAfter(i, "2026-09-10") })), "year");
  for (const [label, n] of [["fewest", 2], ["eight", 8], ["most", 23]] as const) add(`Person, ${label}`, "person", views(n, () => ({ directors: [person] })));
  for (const [label, time] of [["night owl", "10:15 PM"], ["evening", "7 PM"], ["afternoon", "2:30 PM"], ["early bird", "9 AM"]]) add(`Time of day, ${label}`, "clock", views(label === "evening" ? 26 : label === "early bird" ? 3 : 8, () => ({ time })));

  const collection = (label: string, count: number, left: number) => {
    const posters = Array.from({ length: count }, (_, i) => poster(i)), rest = Array.from({ length: left }, (_, i) => poster(count + i));
    const name = "Rainy Day Favourites";
    const design: SlideDesign = { type: "collection", name, posters, left: rest, total: count };
    out.push({
      heading: `Collection, ${label}`, topic: "collection", posterPath: null, sessionIds: [], design, big: left ? `${count} movies` : name,
      say: left ? `You watched ${count} movies from ${name}` : `You finished ${name}`, factKey: left ? `${left} left` : null, fact: left ? `You have ${left} left to finish it.` : null,
    });
  };
  collection("fewest", 2, 1);
  collection("some", 4, 5);
  collection("most", 27, 14);
  collection("finished", 6, 0);

  add("On this day, last year", "day", views(1, () => ({ watchedOn: "2025-11-14" })), "day");
  add("On this day, long ago", "day", views(1, () => ({ watchedOn: "2009-11-14", tmdbId: 6 })), "day");

  // One of every sort of fun fact, for a short time and for a long one.
  for (const [label, list] of [["short", views(3, () => ({ minutes: 100 }))], ["long", views(140, (i) => ({ tmdbId: i % 40 }))]] as const) {
    const facts = funFacts(list, list.reduce((sum, r) => sum + (r.minutes ?? 0), 0), "year", hours);
    for (const group of [...new Set(facts.map((f) => f.group))]) {
      const same = facts.filter((f) => f.group === group);
      const fact = same[Math.floor(Math.random() * same.length)];
      out.push({ heading: `Fun fact, ${label} time`, big: fact.key, say: fact.say.replace(/\.$/, ""), posterPath: null, sessionIds: list.slice(0, 14).map((r) => r.id) });
    }
  }

  add("Last card, two titles", "wrap", views(2));
  add("Last card", "wrap", views(12, (i) => ({ tmdbId: i % 5 })));
  return { slides: out, rows };
}
