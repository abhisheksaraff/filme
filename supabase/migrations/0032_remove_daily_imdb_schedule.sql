-- 0032_remove_daily_imdb_schedule.sql
-- IMDb's ratings file is no longer read on a schedule. The app asks the "imdb-file" function only when it is about to show a
-- rating that OMDb does not have, so nothing runs while the app is closed. This removes the morning schedule from 0031.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'imdb-daily') then
    perform cron.unschedule('imdb-daily');
  end if;
end $$;
