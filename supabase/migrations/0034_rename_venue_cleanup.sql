-- 0034_rename_venue_cleanup.sql
-- The app calls the venue cleanup from 0022 itself, but names starting with app_ are kept for functions only the Edge Functions
-- may call, so the RLS check (supabase/tests/rls.sql) flagged it. It is renamed; what it does and who may call it stay the same.
-- Run after 0033. Safe to run again.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'app_cleanup_venues') then
    alter function public.app_cleanup_venues() rename to cleanup_my_venues;
  end if;
end $$;
