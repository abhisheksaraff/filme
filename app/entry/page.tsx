// app/entry/page.tsx
// Edits one saved viewing, including its title or type.
"use client";

import ProblemPopup from "@/components/ProblemPopup";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import EntryForm from "@/components/EntryForm";
import { ConfirmPopup } from "@/components/Popup";
import SessionPicturesEditor from "@/components/SessionPicturesEditor";
import LoadingOverlay from "@/components/LoadingOverlay";
import { CancelButton, RescanButton } from "@/components/EntryActions";
import { TitleHits, useTitleHits } from "@/components/TitleHits";
import { OcrClient } from "@/lib/ocrClient";
import { changesFromEdit, draftFromEntry, emptyPeople, entryFromDraft, draftFromExtraction, fillFromScan, keepAdded, mediaFromCatalog, peopleFromMatch, peopleFromSaved, titleAfterPick, titleCredits, withoutMatchPeople, type EntryDraft, type PeopleDraft } from "@/components/entryDraft";
import { useRequireSession } from "@/hooks/useRequireSession";
import type { EntryMedia, LogEntry } from "@/lib/domain/entry";
import type { CatalogDetails, CatalogHit } from "@/lib/ports/catalog";
import PosterChooser, { type CoverChoice } from "@/components/PosterChooser";
import { useScopePeople } from "@/hooks/useScopePeople";
import { useTitlePictures } from "@/hooks/useTitlePictures";
import { applyCovers } from "@/lib/covers";
import { toast } from "@/lib/toast";
import { placeFromTicket, withPlace } from "@/lib/venueMatch";
import { syncCredits } from "@/lib/credits";
import { saveViewingPeople } from "@/lib/scopePeople";
import { withCoverage } from "@/lib/logShow";
import { previousPath } from "@/lib/pageMemory";
import { services } from "@/lib/services";
import PageHeader from "@/components/PageHeader";

function EditView() {
  const ready = useRequireSession();
  const router = useRouter();
  const id = useSearchParams().get("id");

  const [mediaId, setMediaId] = useState<string | null>(null);
  const [original, setOriginal] = useState<LogEntry | null>(null);
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  /** The title's cast and crew as loaded, to work out what the user changed. */
  const [loadedPeople, setLoadedPeople] = useState<PeopleDraft>(emptyPeople);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** The TMDB title this viewing is linked to; a typed title never changes it, only picking another or the chip's x does. */
  const [media, setMedia] = useState<EntryMedia | null>(null);
  const peopleRound = useRef(0);
  /** The poster and cover the title has now, and the ones chosen in this form (null keeps them). */
  const [ownPictures, setOwnPictures] = useState<{ poster: string | null; backdrop: string | null }>({ poster: null, backdrop: null });
  const [poster, setPoster] = useState<CoverChoice>(null);
  const [backdrop, setBackdrop] = useState<CoverChoice>(null);
  /** The title picked in this form, when it is not the one the viewing had. */
  const [picked, setPicked] = useState<CatalogDetails | null>(null);
  /** Counts the rescans that filled the form in, so the extra details open to show what they found. */
  const [scans, setScans] = useState(0);
  const [ticketUrls, setTicketUrls] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<"save" | "cancel" | "rescan" | null>(null);
  const { hits, done } = useTitleHits(draft?.title ?? "", draft?.category ?? "Movie", draft !== null && draft.title !== original?.title);

  useEffect(() => {
    if (!ready || !id) return;
    let cancelled = false;
    services.log.getViewing(id).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setMediaId(res.value.mediaId);
        services.log.titleDetail(res.value.mediaId).then((title) => {
          if (!cancelled && title.ok) setOwnPictures({ poster: title.value.posterPath, backdrop: title.value.backdropPath });
        });
        setOriginal(res.value.entry);
        setMedia(res.value.entry.media);
        setDraft(draftFromEntry(res.value.entry));
        // A show's rows depend on the season and episode, so they are filled further down.
        if (res.value.entry.category === "TV Show" && res.value.entry.media) return;
        services.browse.titleCredits(res.value.mediaId).then((credits) => {
          if (cancelled || !credits.ok) return;
          const people = peopleFromSaved(credits.value.people);
          setLoadedPeople(people);
          setDraft((current) => (current ? { ...current, people } : current));
        });
      } else {
        setProblem(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready, id]);

  // The rows follow the season and episode: each has its own cast and crew, beside the show's creators.
  const linked = media?.tmdbId ?? null;
  const inLog = linked !== null && linked === (original?.media?.tmdbId ?? null) && draft?.category === original?.category ? mediaId : null;
  useScopePeople(linked, inLog, draft, async (list) => {
    const round = ++peopleRound.current;
    // The show's own: everyone saved on it for a whole series, only its creators for a season or an episode.
    const own = inLog ? await services.browse.titleCredits(inLog) : null;
    // A slower, older answer must not replace a newer one.
    if (round !== peopleRound.current) return;
    const show = own?.ok ? peopleFromSaved(own.value.people) : picked ? peopleFromMatch(emptyPeople(), { credits: titleCredits(picked) }) : emptyPeople();
    const next = list ? { ...peopleFromSaved(list), creator: show.creator } : show;
    setLoadedPeople(next);
    setDraft((current) => (current ? { ...current, people: keepAdded(next, current.people, loadedPeople) } : current));
  });

  // TMDB's posters and covers for the title it is linked to, as in a new entry.
  const pictureKind = draft?.category === "Movie" || draft?.category === "TV Show" ? draft.category : null;
  const pictures = useTitlePictures(pictureKind, linked);
  // Still the title it was: its own poster and cover are the ones selected. Another TMDB title starts with TMDB's.
  const sameAsSaved = linked === (original?.media?.tmdbId ?? null);
  const shownPictures = sameAsSaved ? ownPictures : { poster: media?.posterPath ?? null, backdrop: media?.backdropPath ?? null };
  /** A TMDB picture chosen for one title is not for another; a picture of your own stays. */
  function forgetTmdbChoices() {
    setPoster((c) => (c?.kind === "tmdb" ? null : c));
    setBackdrop((c) => (c?.kind === "tmdb" ? null : c));
  }

  /** Goes back to the page that opened this one, keeping its scroll and open card; `fallback` is used when there is no such page. */
  function leave(fallback: string) {
    if (window.history.length > 1) router.back();
    else router.replace(fallback);
  }

  /** Saving asks first; the form's own submit only opens that question. */
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setConfirm("save");
  }

  async function onSave() {
    if (!id || !draft || !original) return;
    setProblem(null);

    const entry = entryFromDraft(draft, media);
    if (!entry.ok) {
      setProblem(entry.error);
      return;
    }
    setBusy(true);
    const saved = await services.log.updateViewing(id, await withCoverage(entry.value));
    if (!saved.ok) {
      setProblem(saved.error);
      setBusy(false);
      return;
    }
    // The rows are compared with what they were filled with; a new custom title starts with nobody.
    const sameTitle = saved.value.mediaId === mediaId;
    const changes = changesFromEdit(sameTitle || media ? loadedPeople : emptyPeople(), draft.people, entry.value.category);
    await saveViewingPeople(saved.value.mediaId, { ...entry.value, tmdbId: media?.tmdbId ?? null }, changes.added, changes.removed);
    const coverProblem = await applyCovers(saved.value.mediaId, poster, backdrop);
    if (coverProblem) toast(coverProblem);
    // A changed title may be a new one that has no genres or cast yet; the same title keeps what was saved when it was added.
    const tmdbId = entry.value.media?.tmdbId;
    if (!sameTitle && tmdbId && (entry.value.category === "Movie" || entry.value.category === "TV Show")) {
      void syncCredits(saved.value.mediaId, entry.value.category, tmdbId);
    }
    // Back to the page the edit was opened from, at the same place; a changed title has no such page to go back to.
    if (sameTitle) leave(`/title/?id=${saved.value.mediaId}`);
    else router.replace(`/title/?id=${saved.value.mediaId}`);
  }

  /** A TMDB title picked from the list: it becomes the link and brings its cast and crew; the typed words stay if they already contain its name. */
  async function pickHit(hit: CatalogHit) {
    done();
    setBusy(true);
    const details = await services.catalog.details(hit);
    setBusy(false);
    if (!details.ok) return setProblem(details.error);
    setDraft((current) => (current ? { ...current, title: titleAfterPick(current.title, details.value.title), category: hit.kind } : current));
    link(details.value);
  }

  /** Links the viewing to a TMDB title and fills the rows with its people. */
  function link(details: CatalogDetails) {
    if (details.tmdbId !== media?.tmdbId) forgetTmdbChoices();
    setMedia(mediaFromCatalog(details));
    setPicked(details);
    const credits = titleCredits(details);
    setLoadedPeople(peopleFromMatch(emptyPeople(), { credits }));
    setDraft((current) => (current ? { ...current, people: peopleFromMatch(current.people, { credits }) } : current));
  }

  /** Reads the saved ticket pictures again and fills the form from them, keeping the rating, notes and people, and whatever the tickets do not say. */
  async function rescan() {
    setBusy(true);
    setProblem(null);
    try {
      const pictures = await Promise.all(ticketUrls.map(async (url) => {
        const blob = await (await fetch(url)).blob();
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read a ticket picture."));
          reader.readAsDataURL(blob);
        });
      }));
      const texts = await OcrClient.extractTextFromImages(pictures);
      const combined = texts.filter(Boolean).join("\n--- PAGE BREAK ---\n");
      if (!combined.trim()) return setProblem("Could not detect any readable text on the tickets.");
      const result = await services.ai.extractTicket(combined, true);
      if (!result.ok) return setProblem(result.error);
      setDraft((current) => (current ? fillFromScan(current, result.value) : current));
      setScans((n) => n + 1);
      // A ticket for one of your own places uses your name and address for it.
      const read = draftFromExtraction(result.value);
      const place = await placeFromTicket(read.location, read.address, combined);
      setDraft((current) => (current ? withPlace(current, read, place) : current));
      const name = result.value.tmdbTitle ?? result.value.title;
      if (name) {
        setMedia(null);
        const found = await services.catalog.findClosest(name, result.value.category ?? draft?.category ?? "Movie");
        if (found.ok && found.value) {
          const details = await services.catalog.details(found.value);
          if (details.ok) link(details.value);
        }
      }
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not rescan the tickets.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!id || !mediaId) return;
    setBusy(true);
    const res = await services.log.deleteViewing(id);
    if (!res.ok) {
      setBusy(false);
      setConfirmDelete(false);
      return setProblem(res.error);
    }
    // Back to the title, unless that was its only viewing; then the title has nothing to show.
    const left = await services.log.titleDetail(mediaId);
    // Back to where the edit began, unless that was this title's page and its only viewing is gone.
    if (left.ok && left.value.viewings.length > 0) leave(`/title/?id=${mediaId}`);
    else if (previousPath().startsWith("/title/")) router.replace("/watchlist/");
    else leave("/watchlist/");
  }

  if (!ready) return null;
  if (!id) return <main className="p-6 text-sm">No viewing selected.</main>;

  return (
    <main className="mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-5 px-6 pb-8 pt-0">
      <LoadingOverlay active={busy} hiddenAtStart />
            <PageHeader title={original?.title ?? "Edit viewing"} />
      <ProblemPopup message={problem} onClose={() => setProblem(null)} />

      {draft && (
        <form onSubmit={onSubmit} className="flex flex-col gap-5">
          <EntryForm
            draft={draft}
            onChange={setDraft}
            disabled={busy}
            scans={scans}
            showTmdbId={draft.category === "TV Show" ? (media?.tmdbId ?? null) : null}
            titleExtra={<TitleHits hits={hits} onPick={pickHit} onClose={done} />}
            link={media ? { tmdbId: media.tmdbId, label: `${media.title}${media.releaseDate ? ` · ${media.releaseDate.slice(0, 4)}` : ""}`, onClear: () => { setMedia(null); forgetTmdbChoices(); setPicked(null); setLoadedPeople(emptyPeople()); setDraft((current) => (current ? { ...current, people: withoutMatchPeople(current.people) } : current)); } } : null}
          />
          <PosterChooser title="Poster" shape="poster" paths={pictures.posters} defaultPath={shownPictures.poster} choice={poster} onChoose={setPoster} />
          <PosterChooser title="Cover" shape="backdrop" paths={pictures.backdrops} defaultPath={shownPictures.backdrop} choice={backdrop} onChoose={setBackdrop} />
          {id && <SessionPicturesEditor sessionId={id} onTickets={setTicketUrls} />}
          {ticketUrls.length > 0 && <RescanButton shape="box" disabled={busy} onClick={() => setConfirm("rescan")} />}
          <button type="submit" disabled={busy}
            className="rounded-2xl bg-neutral-900 px-5 py-3 text-base font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900 wide:w-[22.5rem] wide:self-center">
            Save changes
          </button>
          <CancelButton shape="box" disabled={busy} onClick={() => setConfirm("cancel")} />
          {/* Plain black text, not a button; it asks before anything is deleted. */}
          <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className="self-center py-2 text-sm font-medium text-neutral-950 disabled:opacity-40 dark:text-white">
            Delete
          </button>
        </form>
      )}
      {confirm === "save" && (
        <ConfirmPopup title="Save your changes?" message="This updates the viewing." confirmLabel="Save" busy={busy}
          onConfirm={() => { setConfirm(null); void onSave(); }} onCancel={() => setConfirm(null)} />
      )}
      {confirm === "cancel" && (
        <ConfirmPopup title="Discard your changes?" message="Your edits won't be saved." confirmLabel="Discard" confirmIcon="trash"
          onConfirm={() => { setConfirm(null); leave(id ? `/title/?id=${mediaId ?? ""}` : "/watchlist/"); }} onCancel={() => setConfirm(null)} />
      )}
      {confirm === "rescan" && (
        <ConfirmPopup title="Rescan your tickets?" message="What your tickets say will replace the details filled in above." confirmLabel="Rescan" confirmIcon="refresh"
          onConfirm={() => { setConfirm(null); void rescan(); }} onCancel={() => setConfirm(null)} />
      )}
      {confirmDelete && (
        <ConfirmPopup title="Delete this viewing?" message="You can restore it from Watched for 24 hours." confirmLabel="Delete" confirmIcon="trash" busy={busy} onConfirm={onDelete} onCancel={() => setConfirmDelete(false)} />
      )}
    </main>
  );
}

export default function EntryPage() {
  return (
    <Suspense>
      <EditView />
    </Suspense>
  );
}
