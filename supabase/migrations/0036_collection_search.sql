-- 0036_collection_search.sql
-- What each title in your own collections is like, kept with it so your collections can be searched by who is in a title and
-- what kind it is: its genres, main cast, and directors or creators. Filled when a collection is saved or refreshed, and once
-- in the background for collections made before this.

alter table public.my_collection_items add column if not exists genres text[] not null default '{}';
alter table public.my_collection_items add column if not exists cast_names text[] not null default '{}';
alter table public.my_collection_items add column if not exists crew_names text[] not null default '{}';
-- When those were filled; null until then.
alter table public.my_collection_items add column if not exists details_at timestamptz;
