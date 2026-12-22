// lib/ports/settings.ts
import type { Appearance } from "@/lib/domain/appearance";
import type { FilterPage, ListFilter } from "@/lib/domain/listFilter";
import type { MovingDates } from "@/lib/domain/holidays";
import type { WatchLinks } from "@/lib/domain/watchLinks";
import type { Result } from "./result";

/** Where the user is, for theatre listings and the "Current location" label. */
export interface UserLocation {
  city: string;
  /** ISO country code, upper case. */
  region: string;
}

/** Per-user preferences. */
export interface SettingsRepository {
  /** Ids of the Home rows switched on, in order. Empty means Home has not been customised. */
  homeRows(): Promise<Result<string[]>>;
  saveHomeRows(ids: string[]): Promise<Result<void>>;
  /** Whether Home shows its rows in a random order each time it opens. */
  homeShuffle(): Promise<Result<boolean>>;
  saveHomeShuffle(on: boolean): Promise<Result<void>>;
  appearance(): Promise<Result<Appearance>>;
  saveAppearance(appearance: Appearance): Promise<Result<void>>;
  location(): Promise<Result<UserLocation | null>>;
  saveLocation(location: UserLocation): Promise<Result<void>>;
  /** When the user last made a backup, as an ISO time, or null. */
  lastBackup(): Promise<Result<string | null>>;
  markBackup(): Promise<Result<void>>;
  /** The link templates the Watch button uses. */
  watchLinks(): Promise<Result<WatchLinks>>;
  saveWatchLinks(links: WatchLinks): Promise<Result<void>>;
  /** What a list page is filtered and sorted by; null when that was never changed. */
  listFilter(page: FilterPage): Promise<Result<ListFilter | null>>;
  saveListFilter(page: FilterPage, filter: ListFilter): Promise<Result<void>>;
  movingDates(year: number): Promise<Result<MovingDates>>;
  saveMovingDates(year: number, dates: MovingDates): Promise<Result<void>>;
}
