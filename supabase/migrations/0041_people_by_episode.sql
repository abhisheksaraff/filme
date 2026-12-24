-- 0041_people_by_episode.sql
-- Who worked on each season and episode you watched, kept apart from the show's own list, so every episode has its own people.
-- episode 0 stands for the whole season. Run once in the Supabase SQL editor. Safe to run again.

create table if not exists public.scope_people (
  media_id uuid not null references public.media_items (id) on delete cascade,
  season integer not null check (season >= 0),
  episode integer not null default 0 check (episode >= 0),
  person_id uuid not null references public.people (id) on delete cascade,
  role text not null check (role in ('actor', 'director', 'producer', 'writer', 'creator')),
  character text,
  billing_order integer,
  -- How many episodes of the season they did; 1 for an episode.
  episodes integer not null default 1 check (episodes >= 0),
  -- Not one of the regulars.
  guest boolean not null default false,
  -- Added or taken out in the app, so a refresh from TMDB never undoes it.
  by_hand boolean not null default false,
  removed boolean not null default false,
  primary key (media_id, season, episode, person_id, role)
);
create index if not exists scope_people_person_idx on public.scope_people (person_id);

-- Which seasons and episodes have been looked up, and how many episodes the season has, to work out each person's share of it.
create table if not exists public.media_scopes (
  media_id uuid not null references public.media_items (id) on delete cascade,
  season integer not null check (season >= 0),
  episode integer not null default 0 check (episode >= 0),
  total integer not null default 0 check (total >= 0),
  synced_at timestamptz not null default now(),
  primary key (media_id, season, episode)
);

do $$
declare t text;
begin
  foreach t in array array['scope_people', 'media_scopes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "signed in only" on public.%I', t);
    execute format('create policy "signed in only" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- The weekly clean-up removes people nobody refers to; those on a season or an episode are kept now. It also looked at a table that
-- was dropped in 0017 (collection_items), so it could not finish; it looks at your own collections instead.
create or replace function public.weekly_cleanup() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from watch_sessions where deleted_at < now() - interval '30 days';

  delete from venues v where not exists (select 1 from watch_sessions s where s.venue_id = v.id);

  delete from media_items m
  where not exists (select 1 from watch_sessions s where s.media_id = m.id)
    and not exists (select 1 from want_to_watch w where w.media_id = m.id)
    and not exists (select 1 from my_collection_items c where c.media_id = m.id)
    -- Hidden, followed, or with a picture of your own: kept too.
    and not exists (select 1 from hidden_titles h where h.media_id = m.id)
    and not exists (select 1 from show_follows f where f.media_id = m.id)
    and not exists (select 1 from images i where i.media_id = m.id)
    and not exists (select 1 from recommendations r where r.media_id = m.id);

  delete from people p
  where not exists (select 1 from media_people mp where mp.person_id = p.id)
    and not exists (select 1 from scope_people sp where sp.person_id = p.id)
    and not exists (select 1 from images i where i.person_id = p.id);

  delete from genres g where not exists (select 1 from media_genres x where x.genre_id = g.id);
  delete from keywords k where not exists (select 1 from media_keywords x where x.keyword_id = k.id);
  delete from companies c where not exists (select 1 from media_companies x where x.company_id = c.id);

  delete from recommendations where generated_at < now() - interval '14 days';
end $$;

revoke all on function public.weekly_cleanup() from public, anon, authenticated;
