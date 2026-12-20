// components/RatingsLine.tsx
// Under a title: a plain-text IMDb link, then IMDb's rating (or the catalogue's when IMDb has none).
import Icon from "@/components/Icon";
import { formatScore } from "@/lib/domain/score";
import type { TitleLinks } from "@/lib/ports/ratings";

interface Props {
  links: TitleLinks | null;
}

const num = formatScore;

export default function RatingsLine({ links }: Props) {
  // IMDb's rating; when IMDb has none yet, the catalogue's score stands in; with neither, no rating is drawn.
  const shown = links?.imdbRating ?? (links?.tmdbRating != null && links.tmdbRating > 0 ? Math.round(links.tmdbRating * 10) / 10 : null);

  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
      {/* Dark text with a share arrow so it reads as a link; grey and inert when there is no IMDb page. */}
      {links?.imdbId ? (
        <a href={`https://www.imdb.com/title/${links.imdbId}/`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-medium text-neutral-950 dark:text-white">
          IMDb<Icon name="open" size={14} />
        </a>
      ) : (
        <span aria-disabled="true" title="No IMDb page for this title" className="flex items-center gap-1 text-neutral-400 dark:text-neutral-600">
          IMDb<Icon name="open" size={14} />
        </span>
      )}
      {shown !== null && <span className="text-xs text-neutral-400">★ {num(shown)}</span>}
    </p>
  );
}
