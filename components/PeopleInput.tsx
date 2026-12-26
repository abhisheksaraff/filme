// components/PeopleInput.tsx
// One row of people on a title (starring, director, ...), as removable bubbles in a single line that
// scrolls sideways. Suggests people from your own log first, then the catalogue; anyone else can still
// be added by name and gets the default person icon. For a concert the artists come from MusicBrainz instead.
"use client";

import { FIELD_FULL } from "@/components/ui/fields";
import SuggestionList, { SUGGESTION_NOTE, SuggestionItem } from "@/components/ui/SuggestionList";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useOutsideClose } from "@/components/ui/useOutsideClose";
import Icon from "@/components/Icon";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import type { StarringPick } from "@/lib/adapters/supabase/credits";
import { samePick } from "@/components/entryDraft";
import { services } from "@/lib/services";

interface Props {
  /** Shown above the row, such as "Director". */
  label: string;
  people: StarringPick[];
  onChange: (next: StarringPick[]) => void;
  disabled?: boolean;
  /** Suggests bands and musicians, for a concert. */
  artists?: boolean;
}

interface Suggestion extends StarringPick {
  /** True for people already in the user's log. */
  own: boolean;
  /** Tells artists with the same name apart. */
  note?: string | null;
}

function Face({ path, size }: { path: string | null; size: number }) {
  const src = tmdbImageUrl(path, "w185");
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover" />
  ) : (
    <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950">
      <Icon name="user" size={Math.round(size * 0.55)} />
    </span>
  );
}

async function searchCatalog(text: string): Promise<Suggestion[]> {
  const res = await services.catalog.searchPeople(text);
  return res.ok ? res.value.map((p) => ({ personId: null, tmdbId: p.tmdbId, name: p.name, profilePath: p.profilePath, own: false })) : [];
}

async function searchArtists(text: string): Promise<Suggestion[]> {
  const res = await services.artists.search(text);
  return res.ok ? res.value.map((a) => ({ personId: null, tmdbId: null, musicbrainzId: a.id, name: a.name, profilePath: null, own: false, note: a.note })) : [];
}

export default function PeopleInput({ label, people, onChange, disabled, artists = false }: Props) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: Suggestion[] }>({ query: "", items: [] });
  // Names show in at most two rows; the rest open with "Show more".
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // The text whose suggestions were closed by a tap elsewhere; typing more brings them back.
  const [closedFor, setClosedFor] = useState("");
  useLayoutEffect(() => {
    const el = list.current;
    if (el) setOverflows(el.scrollHeight > 72 + 1);
  }, [people]);

  // Looks a moment after typing stops: own history first, then everyone on TMDB.
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const [own, others] = await Promise.all([services.browse.searchPeople(text), artists ? searchArtists(text) : searchCatalog(text)]);
      if (stale) return;
      const mine: Suggestion[] = own.ok ? own.value.map((p) => ({ ...p, own: true })) : [];
      // The same person from both is offered once; artists have no shared id with your log, so they go by name.
      const keyOf = (p: Suggestion) => (artists ? p.name.toLowerCase() : p.tmdbId);
      const known = new Set(mine.map(keyOf));
      const more = others.filter((p) => !known.has(keyOf(p)));
      setFound({ query: text, items: [...mine, ...more].filter((s) => !people.some((p) => samePick(p, s))) });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, people, artists]);

  function add(pick: StarringPick) {
    if (!people.some((p) => samePick(p, pick))) onChange([...people, { personId: pick.personId, tmdbId: pick.tmdbId, name: pick.name, profilePath: pick.profilePath, ...(pick.musicbrainzId ? { musicbrainzId: pick.musicbrainzId } : {}) }]);
    setQuery("");
  }

  const text = query.trim();
  const items = text.length >= 2 && found.query === text ? found.items : [];
  const listOpen = text.length >= 2 && closedFor !== text;
  useOutsideClose(wrap, listOpen, () => setClosedFor(text));
  const exact = items.find((s) => s.name.toLowerCase() === text.toLowerCase());

  return (
    <div ref={wrap} className="flex flex-col gap-2">
      <span className="px-1 text-xs text-neutral-500">{label}</span>

      {people.length > 0 && (
        <div className="flex flex-col items-start gap-1">
          <div ref={list} className="flex flex-wrap gap-2 overflow-hidden" style={expanded ? undefined : { maxHeight: 72 }}>
            {people.map((p, index) => (
              <span key={`${p.name}-${index}`} className={`inline-flex max-w-full items-center gap-2 rounded-full bg-neutral-900 py-1 pl-1 text-sm text-white dark:bg-white dark:text-neutral-900 ${p.fromMatch ? "pr-3" : "pr-2"}`}>
                <Face path={p.profilePath} size={24} />
                <span className="truncate">{p.name}</span>
                {/* Names that came with the title are fixed; only the ones added here can be taken out. */}
                {!p.fromMatch && <button type="button" disabled={disabled} aria-label={`Remove ${p.name} from ${label}`} onClick={() => onChange(people.filter((_, i) => i !== index))}>✕</button>}
              </span>
            ))}
          </div>
          {(overflows || expanded) && (
            <button type="button" onClick={() => setExpanded((o) => !o)} className="self-end px-1 text-sm text-neutral-500">{expanded ? "Show less" : "Show more"}</button>
          )}
        </div>
      )}

      <input
        value={query}
        disabled={disabled}
        placeholder={`Add to ${label.toLowerCase()}`}
        enterKeyHint="done"
        autoCorrect="off"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter must not submit the whole form.
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (!text) return;
          add(exact ?? { personId: null, tmdbId: null, name: text, profilePath: null });
        }}
        className={FIELD_FULL}
      />

      {listOpen && (
        <SuggestionList>
          {items.map((s) => (
            <SuggestionItem key={`${s.personId ?? "t"}-${s.tmdbId ?? s.musicbrainzId ?? s.name}`}>
              <button type="button" onClick={() => add(s)} className="press flex w-full items-center gap-3 px-3 py-2 text-left text-sm">
                <Face path={s.profilePath} size={32} />
                <span className="font-medium">{s.name}</span>
                <span className={`ml-auto ${SUGGESTION_NOTE}`}>{s.own ? "In your log" : artists ? s.note ?? "MusicBrainz" : "TMDB"}</span>
              </button>
            </SuggestionItem>
          ))}
          {!exact && (
            <SuggestionItem>
              <button type="button" onClick={() => add({ personId: null, tmdbId: null, name: text, profilePath: null })} className="press flex w-full items-center gap-3 px-3 py-2 text-left text-sm">
                <Face path={null} size={32} />
                <span>Add “{text}”</span>
              </button>
            </SuggestionItem>
          )}
        </SuggestionList>
      )}
    </div>
  );
}
