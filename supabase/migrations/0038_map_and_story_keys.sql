-- 0038_map_and_story_keys.sql
-- CARTO (map picture) and Openverse (story stickers and music) keys can be saved in the app too.
alter table public.api_keys drop constraint if exists api_keys_provider_check;
alter table public.api_keys add constraint api_keys_provider_check
  check (provider in ('gemini', 'openai', 'claude', 'tmdb', 'omdb', 'geoapify', 'carto', 'openverse'));
