// app/stack/page.tsx
// Edits a completion card (a season or the series finished episode by episode). The card mirrors the last episode watched;
// whatever is changed here is kept on its own, and "Reset to automatic" goes back to mirroring.
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import EntryForm from "@/components/EntryForm";
import { CancelButton } from "@/components/EntryActions";
import LoadingOverlay from "@/components/LoadingOverlay";
import { ConfirmPopup } from "@/components/Popup";
import ProblemPopup from "@/components/ProblemPopup";
import { draftFromEntry, entryFromDraft, type EntryDraft } from "@/components/entryDraft";
import { useRequireSession } from "@/hooks/useRequireSession";
import type { StackNode } from "@/lib/domain/passes";
import type { LogEntry } from "@/lib/domain/entry";
import { loadSeasons } from "@/lib/logShow";
import type { StackFields } from "@/lib/ports/passes";
import SessionPicturesEditor from "@/components/SessionPicturesEditor";
import { loadCollection } from "@/lib/collections";
import type { Completion, Subject } from "@/lib/ports/passes";
import { services } from "@/lib/services";
import { buildPasses, findStack } from "@/lib/showPasses";
import { localDay } from "@/lib/domain/dates";
import PageHeader from "@/components/PageHeader";

type Ask = "save" | "cancel" | "reset" | null;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** A card copies only the last viewing's date, time and place; the rest of the form starts empty. */
const blankCard = (entry: LogEntry): LogEntry => ({ ...entry, auditorium: null, seats: [], totalTickets: null, primaryFormat: null, addons: [], rating: null, notes: null });

function StackEditView() {
  const ready = useRequireSession();
  const router = useRouter();
  const params = useSearchParams();
  const mediaId = params.get("id");
  const sParam = params.get("s");
  // A movie collection's card is opened with c (its TMDB id); its films stand in for a season, number 1.
  const cParam = Number(params.get("c")) || null;
  const season = cParam !== null ? 1 : sParam === "show" ? null : Number(sParam);
  const passKey = params.get("k");
  const subject: Subject | null = cParam !== null ? { collectionId: cParam } : mediaId;
  const [comp, setComp] = useState<Completion | null>(null);

  const [node, setNode] = useState<StackNode | null>(null);
  const [title, setTitle] = useState("");
  const [original, setOriginal] = useState<LogEntry | null>(null);
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  // Only a card you have changed (its details or pictures) has anything of yours to delete; an automatic one has none.
  const [hasEdits, setHasEdits] = useState(false);

  useEffect(() => {
    if (!ready || (!mediaId && cParam === null) || !passKey) return;
    let cancelled = false;
    (async () => {
      if (cParam !== null) {
        const res = await loadCollection(cParam);
        if (cancelled) return;
        if (!res.ok) return setProblem(res.error);
        const found = findStack(res.value.stacks, 1, passKey);
        if (!found) return setProblem("This card is no longer there.");
        const base = await services.log.getViewing(found.last.viewingId);
        if (cancelled) return;
        if (!base.ok) return setProblem(base.error);
        const saved = res.value.edits.find((e) => e.season === 1 && e.passKey === passKey)?.fields;
        const { venueId: _a, venueLatitude: _b, venueLongitude: _c, ...own } = saved ?? {};
        void _a; void _b; void _c;
        setTitle(res.value.detail.name);
        setHasEdits(saved !== undefined);
        setNode(found);
        const blank = blankCard(base.value.entry);
        setOriginal(blank);
        setDraft({ ...draftFromEntry({ ...blank, ...own }), season: "", episode: "" });
        const row = await services.passes.completion({ collectionId: cParam }, 1, passKey);
        if (!cancelled && row.ok) {
          setComp(row.value);
          if (row.value?.ownPictures) setHasEdits(true);
        }
        return;
      }
      if (!mediaId) return;
      const detail = await services.log.titleDetail(mediaId);
      if (cancelled) return;
      if (!detail.ok || detail.value.tmdbId === null) return setProblem(detail.ok ? "This show has no catalogue page." : detail.error);
      const [data, resets, edits] = await Promise.all([loadSeasons(detail.value.tmdbId), services.passes.resets(mediaId), services.passes.edits(mediaId)]);
      if (cancelled) return;
      if (!data.ok) return setProblem(data.error);
      const built = buildPasses(detail.value.viewings, data.value, resets.ok ? resets.value : [], localDay());
      const found = findStack(built.stacks, season, passKey);
      if (!found) return setProblem("This card is no longer there.");
      const base = await services.log.getViewing(found.last.viewingId);
      if (cancelled) return;
      if (!base.ok) return setProblem(base.error);
      const saved = edits.ok ? edits.value.find((e) => e.season === season && e.passKey === passKey)?.fields : undefined;
      const { venueId: _a, venueLatitude: _b, venueLongitude: _c, ...own } = saved ?? {};
      void _a; void _b; void _c;
      const entry = blankCard(base.value.entry);
      setTitle(detail.value.title);
      setHasEdits(saved !== undefined);
      setNode(found);
      setOriginal(entry);
      setDraft({ ...draftFromEntry({ ...entry, ...own }), season: season === null ? "" : String(season), episode: "" });
      const row = await services.passes.completion(mediaId, season, passKey);
      if (!cancelled && row.ok) {
        setComp(row.value);
        if (row.value?.ownPictures) setHasEdits(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, mediaId, cParam, passKey, season]);

  function leave() {
    if (window.history.length > 1) router.back();
    else router.replace(mediaId ? `/title/?id=${mediaId}` : cParam !== null ? `/collection/?id=${cParam}` : "/watchlist/");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setAsk("save");
  }

  /** Keeps only what differs from the last episode, so everything else keeps mirroring it. */
  async function onSave() {
    if (!subject || !passKey || !draft || !original) return;
    const entry = entryFromDraft(draft, null);
    if (!entry.ok) return setProblem(entry.error);
    const next = entry.value;
    const fields: StackFields = {};
    if (!same(next.location, original.location) || !same(next.address, original.address) || !same(next.venueType, original.venueType)) {
      fields.location = next.location;
      fields.address = next.address;
      fields.venueType = next.venueType ?? null;
      if (next.location) {
        const found = await services.browse.searchVenues(next.location);
        const hit = found.ok ? found.value.find((v) => v.name.toLowerCase() === (next.location ?? "").toLowerCase()) : undefined;
        const points = hit ? await services.browse.venuePoints() : null;
        const point = points?.ok ? points.value.find((p) => p.id === hit?.id) : undefined;
        fields.venueId = hit?.id ?? null;
        fields.venueLatitude = next.spot?.latitude ?? point?.latitude ?? null;
        fields.venueLongitude = next.spot?.longitude ?? point?.longitude ?? null;
      }
    }
    if (!same(next.auditorium, original.auditorium)) fields.auditorium = next.auditorium;
    if (!same(next.date, original.date)) fields.date = next.date;
    if (!same(next.time, original.time)) fields.time = next.time;
    if (!same(next.seats, original.seats)) fields.seats = next.seats;
    if (!same(next.totalTickets, original.totalTickets)) fields.totalTickets = next.totalTickets;
    if (!same(next.primaryFormat, original.primaryFormat)) fields.primaryFormat = next.primaryFormat;
    if (!same(next.addons, original.addons)) fields.addons = next.addons;
    if (!same(next.rating, original.rating)) fields.rating = next.rating;
    if (!same(next.notes, original.notes)) fields.notes = next.notes;

    setBusy(true);
    const res = Object.keys(fields).length === 0 ? await services.passes.clearEdit(subject, season, passKey) : await services.passes.saveEdit(subject, season, passKey, fields);
    setBusy(false);
    if (!res.ok) return setProblem(res.error);
    leave();
  }

  /** Delete my changes: your details and pictures go, and the card is automatic again. No viewing is touched. */
  async function onReset() {
    if (!subject || !passKey) return;
    setBusy(true);
    const res = await services.passes.clearEdit(subject, season, passKey);
    if (res.ok && comp?.ownPictures) {
      const pictures = await services.images.list({ completionId: comp.id }, ["photo", "ticket"]);
      if (pictures.ok) for (const picture of pictures.value) await services.images.remove(picture.id);
      await services.passes.dropOwnPictures(comp.id);
    }
    setBusy(false);
    if (!res.ok) return setProblem(res.error);
    leave();
  }

  if (!ready) return null;
  if ((!mediaId && cParam === null) || !passKey) return <main className="p-6 text-sm">No card selected.</main>;
  const label = cParam !== null ? "Collection completed" : season === null ? "Series completed" : `Season ${season} completed`;

  return (
    <main className="mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-5 px-6 pb-8 pt-0">
      <LoadingOverlay active={busy} hiddenAtStart />
      <PageHeader title={title || "Completed"} />
      <span className="-mt-3 text-sm text-neutral-500">{label}</span>
      <ProblemPopup message={problem} onClose={() => setProblem(null)} />

      {draft && node && (
        <form onSubmit={onSubmit} className="flex flex-col gap-5">
          <p className="text-sm text-neutral-500">This card copies the date, time and place of the last viewing. Anything you change here stays as you set it.</p>
          <EntryForm draft={draft} onChange={setDraft} disabled={busy} lockTitle hideScope />
          {comp && <SessionPicturesEditor sessionId={node.last.viewingId} completion={{ id: comp.id, own: true }} />}
          <button type="submit" disabled={busy} className="rounded-2xl bg-neutral-900 px-5 py-3 text-base font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900 wide:w-[22.5rem] wide:self-center">
            Save changes
          </button>
          <CancelButton shape="box" disabled={busy} onClick={() => setAsk("cancel")} />
          {/* The card is made from your viewings, so it is never deleted: only what you changed on it can be. */}
          {hasEdits && (
            <button type="button" disabled={busy} onClick={() => setAsk("reset")} className="self-center py-2 text-sm font-medium text-neutral-950 disabled:opacity-40 dark:text-white">
              Delete my changes
            </button>
          )}
        </form>
      )}

      {ask === "save" && <ConfirmPopup title="Save your changes?" message="This card keeps these details from now on." confirmLabel="Save" busy={busy} onConfirm={() => { setAsk(null); void onSave(); }} onCancel={() => setAsk(null)} />}
      {ask === "cancel" && <ConfirmPopup title="Discard your changes?" message="Your edits won't be saved." confirmLabel="Discard" confirmIcon="trash" onConfirm={() => { setAsk(null); leave(); }} onCancel={() => setAsk(null)} />}
      {ask === "reset" && <ConfirmPopup title="Go back to the automatic card?" message="Your changes and pictures on this card are removed. Your viewings stay." confirmLabel="Delete" confirmIcon="trash" busy={busy} onConfirm={() => { setAsk(null); void onReset(); }} onCancel={() => setAsk(null)} />}
    </main>
  );
}

export default function StackEditPage() {
  return (
    <Suspense>
      <StackEditView />
    </Suspense>
  );
}
