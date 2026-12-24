// lib/services.ts
// Composition root: the only file that chooses which adapter backs each port.
import { musicBrainzArtists } from "@/lib/adapters/musicbrainz/MusicBrainzArtists";
import { openverseSearch } from "@/lib/adapters/openverse/OpenverseSearch";
import { placeGeocoder } from "@/lib/adapters/geo/PlaceGeocoder";
import { edgeAiProvider } from "@/lib/adapters/ai/EdgeAIProvider";
import { supabaseAuth } from "@/lib/adapters/supabase/auth";
import { activeStore } from "@/lib/files";
import { supabaseLogRepository } from "@/lib/adapters/supabase/SupabaseLogRepository";
import { supabaseSettingsRepository } from "@/lib/adapters/supabase/SupabaseSettingsRepository";
import { supabaseBrowseRepository } from "@/lib/adapters/supabase/SupabaseBrowseRepository";
import { supabaseDataRepository } from "@/lib/adapters/supabase/SupabaseDataRepository";
import { supabaseImageRepository } from "@/lib/adapters/supabase/SupabaseImageRepository";
import { supabaseNotificationRepository } from "@/lib/adapters/supabase/SupabaseNotificationRepository";
import { supabaseStoryViewRepository } from "@/lib/adapters/supabase/SupabaseStoryViewRepository";
import { supabaseStoryLookRepository } from "@/lib/adapters/supabase/SupabaseStoryLookRepository";
import { supabaseFollowRepository } from "@/lib/adapters/supabase/SupabaseFollowRepository";
import { supabaseHiddenRepository } from "@/lib/adapters/supabase/SupabaseHiddenRepository";
import { supabasePassRepository } from "@/lib/adapters/supabase/SupabasePassRepository";
import { supabaseProgressRepository } from "@/lib/adapters/supabase/SupabaseProgressRepository";
import { supabaseRatingsRepository } from "@/lib/adapters/supabase/SupabaseRatingsRepository";
import { supabaseWantedRepository } from "@/lib/adapters/supabase/SupabaseWantedRepository";
import { supabaseKeyVault } from "@/lib/adapters/supabase/SupabaseKeyVault";
import { edgeCatalog } from "@/lib/adapters/tmdb/EdgeCatalog";
import { supabaseMyCollectionRepository } from "@/lib/adapters/supabase/SupabaseMyCollectionRepository";
import { imdbList } from "@/lib/adapters/imdb/ImdbList";
import type { MyCollectionRepository } from "@/lib/ports/myCollections";
import type { ImdbLists } from "@/lib/ports/imdbLists";
import type { AiProvider } from "@/lib/ports/ai";
import type { AuthProvider } from "@/lib/ports/auth";
import type { FileStore } from "@/lib/ports/files";
import type { ArtistSearch } from "@/lib/ports/artists";
import type { BrowseRepository } from "@/lib/ports/browse";
import type { DataRepository } from "@/lib/ports/data";
import type { ImageRepository } from "@/lib/ports/images";
import type { NotificationRepository } from "@/lib/ports/notifications";
import type { StoryViewRepository } from "@/lib/ports/storyViews";
import type { StoryLookRepository } from "@/lib/ports/storyLooks";
import type { Catalog } from "@/lib/ports/catalog";
import type { Geocoder } from "@/lib/ports/geo";
import type { MediaSearch } from "@/lib/ports/media";
import type { KeyVault } from "@/lib/ports/keys";
import type { LogRepository } from "@/lib/ports/log";
import type { SettingsRepository } from "@/lib/ports/settings";
import type { FollowRepository } from "@/lib/ports/follows";
import type { HiddenRepository } from "@/lib/ports/hidden";
import type { PassRepository } from "@/lib/ports/passes";
import type { ProgressRepository } from "@/lib/ports/progress";
import type { RatingsRepository } from "@/lib/ports/ratings";
import type { WantedRepository } from "@/lib/ports/wanted";

/** After a viewing is saved, changed, deleted or restored, the stored completion cards are brought up to date in the background. */
function syncLater(mediaId: string | null | undefined): void {
  if (!mediaId) return;
  void import("@/lib/completions").then((m) => m.syncAfterChange(mediaId));
  // For a show, the people of a season or episode that has none saved yet.
  void import("@/lib/scopePeople").then((m) => m.syncScopes(mediaId)).catch(() => undefined);
}

const trackedLog: LogRepository = {
  ...supabaseLogRepository,
  async saveEntry(entry, stubs) {
    const res = await supabaseLogRepository.saveEntry(entry, stubs);
    if (res.ok) {
      const { mediaId } = res.value;
      const { category, media, season, episode, seasonsCovered } = entry;
      if (category === "TV Show" && media) {
        // Added, perhaps not for the first time: its people are checked again before anything else fills in.
        void import("@/lib/scopePeople").then((m) => m.recheckPeople(mediaId, media.tmdbId, season, episode, seasonsCovered ?? null)).catch(() => undefined).then(() => syncLater(mediaId));
      } else syncLater(mediaId);
    }
    return res;
  },
  async updateViewing(id, entry) {
    const before = await supabaseLogRepository.getViewing(id);
    const res = await supabaseLogRepository.updateViewing(id, entry);
    if (res.ok) {
      syncLater(res.value.mediaId);
      if (before.ok && before.value.mediaId !== res.value.mediaId) syncLater(before.value.mediaId);
    }
    return res;
  },
  async deleteViewing(id) {
    const before = await supabaseLogRepository.getViewing(id);
    const res = await supabaseLogRepository.deleteViewing(id);
    if (res.ok && before.ok) syncLater(before.value.mediaId);
    return res;
  },
  async restoreViewing(id) {
    const res = await supabaseLogRepository.restoreViewing(id);
    if (res.ok) {
      const after = await supabaseLogRepository.getViewing(id);
      if (after.ok) syncLater(after.value.mediaId);
    }
    return res;
  },
};

/** Collections watched: TMDB's (found from the films logged) and your own with a title watched. */
const trackedPasses: PassRepository = {
  ...supabasePassRepository,
  async collectionsSeen() {
    const [tmdb, mine] = await Promise.all([supabasePassRepository.collectionsSeen(), supabaseMyCollectionRepository.started()]);
    if (!tmdb.ok) return tmdb;
    // Yours first: there are few of them, and lists that only look at the first few should not miss them.
    return { ok: true, value: [...(mine.ok ? mine.value : []), ...tmdb.value] };
  },
};

export const services: {
  ai: AiProvider;
  artists: ArtistSearch;
  auth: AuthProvider;
  files: FileStore;
  browse: BrowseRepository;
  data: DataRepository;
  images: ImageRepository;
  notifications: NotificationRepository;
  storyViews: StoryViewRepository;
  storyLooks: StoryLookRepository;
  geo: Geocoder;
  media: MediaSearch;
  catalog: Catalog;
  keys: KeyVault;
  log: LogRepository;
  hidden: HiddenRepository;
  follows: FollowRepository;
  ratings: RatingsRepository;
  progress: ProgressRepository;
  passes: PassRepository;
  settings: SettingsRepository;
  wanted: WantedRepository;
  myCollections: MyCollectionRepository;
  imdbLists: ImdbLists;
} = {
  ai: edgeAiProvider,
  artists: musicBrainzArtists,
  auth: supabaseAuth,
  files: activeStore,
  browse: supabaseBrowseRepository,
  data: supabaseDataRepository,
  images: supabaseImageRepository,
  notifications: supabaseNotificationRepository,
  storyViews: supabaseStoryViewRepository,
  storyLooks: supabaseStoryLookRepository,
  geo: placeGeocoder,
  media: openverseSearch,
  catalog: edgeCatalog,
  keys: supabaseKeyVault,
  log: trackedLog,
  hidden: supabaseHiddenRepository,
  follows: supabaseFollowRepository,
  ratings: supabaseRatingsRepository,
  progress: supabaseProgressRepository,
  passes: trackedPasses,
  settings: supabaseSettingsRepository,
  wanted: supabaseWantedRepository,
  myCollections: supabaseMyCollectionRepository,
  imdbLists: imdbList,
};
