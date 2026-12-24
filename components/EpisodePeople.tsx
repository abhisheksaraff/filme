// components/EpisodePeople.tsx
// The cast and crew of one episode, one row per heading; headings with nobody are left out.
"use client";

import { useEffect, useState } from "react";
import PersonCircle from "@/components/PersonCircle";
import { refreshPart } from "@/lib/refresh";
import { keepIfSame } from "@/lib/same";
import { peopleOf, type ScopePerson } from "@/lib/scopePeople";

interface Props {
  tmdbId: number;
  /** The show in your log, or null when it has no viewings yet. */
  mediaId: string | null;
  season: number;
  episode: number;
}

/** How many of TMDB's people the cast rows show; anyone you added is always there. */
const CAST_SHOWN = 12;
const short = (list: ScopePerson[]) => [...list.filter((p) => p.order !== -1).slice(0, CAST_SHOWN), ...list.filter((p) => p.order === -1)];

export default function EpisodePeople({ tmdbId, mediaId, season, episode }: Props) {
  const key = `${tmdbId}:${season}:${episode}`;
  const [loaded, setLoaded] = useState<{ key: string; people: ScopePerson[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => peopleOf({ tmdbId, mediaId }, season, episode).then((res) => {
      if (!cancelled && res.ok) setLoaded((prev) => keepIfSame(prev, { key, people: res.value }));
    });
    void load();
    if (mediaId) void refreshPart(mediaId, tmdbId, season, episode).then((changed) => {
      if (changed && !cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [key, tmdbId, mediaId, season, episode]);

  const people = loaded?.key === key ? loaded.people : [];
  const groups: [string, ScopePerson[]][] = [
    ["Cast", short(people.filter((p) => p.role === "actor" && !p.guest))],
    ["Guest stars", short(people.filter((p) => p.role === "actor" && p.guest))],
    ["Director", people.filter((p) => p.role === "director")],
    ["Writer", people.filter((p) => p.role === "writer")],
  ];

  return groups.map(([label, list]) =>
    list.length === 0 ? null : (
      <section key={label} className="flex flex-col gap-2">
        <h2 className="font-serif text-lg">{label}</h2>
        <ul className="-mx-5 flex gap-3 overflow-x-auto px-5">
          {list.map((p) => (
            <PersonCircle key={`${label}-${p.tmdbId ?? p.personId}`} href={p.personId ? `/person/?id=${p.personId}` : `/person/?tmdb=${p.tmdbId}`} name={p.name} profilePath={p.profilePath} note={p.character} />
          ))}
        </ul>
      </section>
    ),
  );
}
