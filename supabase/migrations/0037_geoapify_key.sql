-- 0037_geoapify_key.sql
-- Geoapify is a new kind of key, used to find addresses OpenStreetMap does not have.
alter table public.api_keys drop constraint if exists api_keys_provider_check;
alter table public.api_keys add constraint api_keys_provider_check
  check (provider in ('gemini', 'openai', 'claude', 'tmdb', 'omdb', 'geoapify'));
