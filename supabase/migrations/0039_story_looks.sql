-- 0039_story_looks.sql
-- What a story was made of (its background style and order, wording, stickers, music and fun fact), so it is the same on every device.
create table if not exists public.story_looks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('day', 'month', 'year')),
  period text not null,
  version int not null,
  seed bigint not null,
  style text,
  theme jsonb,
  media jsonb,
  fact text,
  primary key (user_id, kind, period)
);
alter table public.story_looks enable row level security;
drop policy if exists "owner only" on public.story_looks;
create policy "owner only" on public.story_looks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.story_looks from anon;
