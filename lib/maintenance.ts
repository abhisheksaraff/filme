// lib/maintenance.ts
// Small chores that run quietly when Home opens: cleanup, filling in credits, and report banners.
import { backfillCredits } from "@/lib/credits";
import { buildStory, periodFor, previousPeriod } from "@/lib/domain/stories";
import { moveLegacyImages } from "@/lib/imageMove";
import { checkNewEpisodes } from "@/lib/shows";
import { dailyCompletionCheck } from "@/lib/completions";
import { fillAllCollectionDetails, weeklyCollectionRefresh } from "@/lib/myCollections";
import { loadStatRows } from "@/lib/home/rows";
import { refreshPublicStats } from "@/lib/publicStats";
import { services } from "@/lib/services";
import { syncScopes } from "@/lib/scopePeople";
import { tidyOldTickets } from "@/lib/adapters/supabase/tidyTickets";
import { timed } from "@/lib/devLog";

const BACKUP_EVERY_DAYS = 30;

/** Creates the monthly report, yearly report and backup-reminder banners that are due. */
async function ensureBanners(): Promise<void> {
  const now = new Date();
  const rows = await loadStatRows();
  if (rows.ok) {
    const month = previousPeriod("month", now);
    if (buildStory(rows.value, "month", month).length > 0) await services.notifications.ensure("report-month", month);
    // The year in review becomes available once a new year has started.
    const year = previousPeriod("year", now);
    if (buildStory(rows.value, "year", year).length > 0) await services.notifications.ensure("report-year", year);
  }

  const last = await services.settings.lastBackup();
  if (last.ok) {
    const days = last.value ? (now.getTime() - new Date(last.value).getTime()) / 86_400_000 : Infinity;
    // One reminder per month, so dismissing it keeps it away until the next month.
    if (days > BACKUP_EVERY_DAYS && rows.ok && rows.value.length > 0) await services.notifications.ensure("backup", periodFor("month", now));
  }
}

const TIDIED_KEY = "filme:tickets-tidied";

/** Older viewings get the same screens and seats new ones are saved with; once per device, as nothing untidy is saved any more. */
async function tidyTicketsOnce(): Promise<number | null> {
  try {
    if (localStorage.getItem(TIDIED_KEY)) return 0;
  } catch {
    // Without storage it simply runs again, which changes nothing.
  }
  const changed = await tidyOldTickets();
  if (changed !== null) {
    try {
      localStorage.setItem(TIDIED_KEY, "1");
    } catch {
      // As above.
    }
  }
  return changed;
}

let started = false;

/** Runs once per page load; every step is allowed to fail without bothering the user. */
export function runMaintenance(): void {
  if (started) return;
  started = true;
  void (async () => {
    // On its own, so nothing here waits for it.
    void timed("jobs", "public averages for stories", refreshPublicStats).catch(() => undefined);
    await timed("jobs", "emptying the bin", () => services.log.purgeExpired());
    await timed("jobs", "new episodes", checkNewEpisodes);
    await timed("jobs", "refreshing linked collections", weeklyCollectionRefresh);
    await timed("jobs", "details of collection titles", fillAllCollectionDetails);
    await timed("jobs", "completion cards", dailyCompletionCheck);
    await timed("jobs", "reminders", ensureBanners);
    await timed("jobs", "credits", backfillCredits);
    await timed("jobs", "screens and seats of older viewings", tidyTicketsOnce, (n) => (n === null ? "could not finish, tried again next time" : `${n} changed`));
    await timed("jobs", "people by season and episode", () => syncScopes(), (n) => `${n} looked up`);
    await timed("jobs", "moving pictures", moveLegacyImages, (moved) => `${moved} moved`);
  })().catch(() => undefined);
}
