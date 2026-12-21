-- 0035_hide_everything.sql
-- Hide works for every kind of title, not only TMDB movies and shows: concerts, live events and custom titles are hidden by
-- their own id in your log. Hidden collections get the day they were hidden, so the Hidden page can list everything newest first.

alter table public.hidden_titles drop constraint if exists hidden_titles_pkey;
alter table public.hidden_titles add column if not exists id bigint generated always as identity;
alter table public.hidden_titles add primary key (id);
alter table public.hidden_titles alter column tmdb_id drop not null;
alter table public.hidden_titles add column if not exists media_id uuid references public.media_items (id) on delete cascade;
alter table public.hidden_titles drop constraint if exists hidden_titles_category_check;
alter table public.hidden_titles add constraint hidden_titles_category_check check (category in ('Movie', 'TV Show', 'Concert', 'Live Event'));
alter table public.hidden_titles drop constraint if exists hidden_titles_has_key;
alter table public.hidden_titles add constraint hidden_titles_has_key check (tmdb_id is not null or media_id is not null);
create unique index if not exists hidden_titles_by_tmdb on public.hidden_titles (user_id, category, tmdb_id) where tmdb_id is not null;
create unique index if not exists hidden_titles_by_media on public.hidden_titles (user_id, media_id) where tmdb_id is null;

alter table public.collection_follows add column if not exists hidden_at timestamptz;
update public.collection_follows set hidden_at = now() where do_not_recommend and hidden_at is null;
