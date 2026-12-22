-- 0040_list_filters.sql
-- What each list page is filtered and sorted by, so it is the same on every device. One column a page, so changing one never undoes another.
alter table public.user_settings
  add column if not exists filter_watched jsonb,
  add column if not exists filter_watchlist jsonb,
  add column if not exists filter_map jsonb,
  add column if not exists filter_calendar jsonb;
