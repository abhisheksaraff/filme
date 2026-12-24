// components/ScopePeople.tsx
// The cast and crew of one season or episode, a row per heading. A season's guest stars open with "Show more", as there can be many.
"use client";

import { useEffect, useState } from "react";
import PersonCircle from "@/components/PersonCircle";
import { keepIfSame } from "@/lib/same";
import { peopleOf, type ScopePerson } from "@/lib/scopePeople";

interface Props {
  tmdbId: number;
  /** The show in your log, or null when it has no viewings yet. */
  mediaId: string | null;
  season: number;
  /** Null for the whole season. */
  episode: number | null;
}

const CREW = [["director", "Director"], ["writer", "Writer"], ["producer", "Producer"], ["creator", "Creator"]] as const;

export default function ScopePeople({ tmdbId, mediaId, season, episode }: Props) {
  const key = `${tmdbId}:${season}:${episode}`;
  const [loaded, setLoaded] = useState<{ key: string; people: ScopePerson[] } | null>(null);
  // Which season's guests are open, so moving to another starts closed.
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    peopleOf({ tmdbId, mediaId }, season, episode).then((res) => {
      if (!cancelled && res.ok) setLoaded((prev) => keepIfSame(prev, { key, people: res.value }));
    });
    return () => {
      cancelled = true;
    };
  }, [key, tmdbId, mediaId, season, episode]);

  const people = loaded?.key === key ? loaded.people : [];
  const cast = people.filter((p) => p.role === "actor");
  const guests = cast.filter((p) => p.guest);
  const hideGuests = episode === null && open !== key;
  const groups: [string, ScopePerson[]][] = [
    ["Cast", cast.filter((p) => !p.guest)],
    ["Guest stars", guests],
    ...CREW.map(([role, label]): [string, ScopePerson[]] => [label, people.filter((p) => p.role === role)]),
  ];

  return groups.map(([label, list]) =>
    list.length === 0 ? null : (
      <section key={label} className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-serif text-lg">{label}</h2>
          {label === "Guest stars" && episode === null && (
            <button type="button" aria-expanded={!hideGuests} onClick={() => setOpen(hideGuests ? key : null)} className="text-sm font-medium">{hideGuests ? "Show more" : "Show less"}</button>
          )}
        </div>
        {!(label === "Guest stars" && hideGuests) && (
          <ul className="-mx-5 flex gap-3 overflow-x-auto px-5">
            {list.map((p) => (
              <PersonCircle key={`${label}-${p.tmdbId ?? p.personId}`} href={p.personId ? `/person/?id=${p.personId}` : `/person/?tmdb=${p.tmdbId}`} name={p.name} profilePath={p.profilePath} note={p.character} />
            ))}
          </ul>
        )}
      </section>
    ),
  );
}
