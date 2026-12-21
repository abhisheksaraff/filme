// app/home/customize/page.tsx
// Choose which rows Home shows and in what order: tick a row to show it, drag it by its six dots to move it. Save is grey until
// something changes, and leaving with unsaved changes asks first.
"use client";

import ProblemPopup from "@/components/ProblemPopup";
import Choice from "@/components/ui/Choice";
import DragList from "@/components/DragList";
import RoundButton from "@/components/RoundButton";
import { ConfirmPopup } from "@/components/Popup";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useRequireSession } from "@/hooks/useRequireSession";
import { arrangeHomeRows, resolveHomeRows, type HomeRowState } from "@/lib/domain/home";
import { homeSnapshot } from "@/lib/home/session";
import { leaveGuard } from "@/lib/leaveGuard";
import { services } from "@/lib/services";
import PageHeader from "@/components/PageHeader";

/** The header buttons shrink from 40px to 32px on the narrowest phones (under 360px), so "Customize" is never cut off. */
const NARROW = "max-[359px]:!h-8 max-[359px]:!w-8";

/** What Save would store, the switched-on rows in order, and Shuffle. */
const savedForm = (rows: HomeRowState[] | null, shuffle: boolean) => JSON.stringify([rows?.filter((r) => r.on).map((r) => r.id) ?? null, shuffle]);

export default function CustomizeHomePage() {
  const ready = useRequireSession();
  const router = useRouter();
  const [rows, setRows] = useState<HomeRowState[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  // What is saved now, to tell whether anything has changed since.
  const [saved, setSaved] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void Promise.all([services.settings.homeShuffle(), services.settings.homeRows()]).then(([sh, res]) => {
      if (cancelled) return;
      if (!res.ok) setProblem(res.error);
      const loaded = arrangeHomeRows(resolveHomeRows(res.ok ? res.value : []));
      const on = sh.ok ? sh.value : false;
      setRows(loaded);
      setShuffle(on);
      setSaved(savedForm(loaded, on));
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  const changed = saved !== null && savedForm(rows, shuffle) !== saved;

  // With unsaved changes, the back arrow and the bottom bar ask before leaving.
  useEffect(() => {
    leaveGuard.set(changed ? (go) => (setLeaving(() => go), true) : null);
    return () => leaveGuard.set(null);
  }, [changed]);

  function toggle(index: number) {
    setRows((current) => current && current.map((row, i) => (i === index ? { ...row, on: !row.on } : row)));
  }

  async function save() {
    if (!rows) return;
    const ids = rows.filter((row) => row.on).map((row) => row.id);
    if (ids.length === 0) {
      setProblem("Keep at least one row switched on.");
      return;
    }
    setBusy(true);
    setProblem(null);
    const [res, shuffled] = await Promise.all([services.settings.saveHomeRows(ids), services.settings.saveHomeShuffle(shuffle)]);
    if (res.ok && !shuffled.ok) {
      setProblem(shuffled.error);
      setBusy(false);
      return;
    }
    if (!res.ok) {
      setProblem(res.error);
      setBusy(false);
      return;
    }
    // Home starts over from the saved choices, so a new order (or a switched-off shuffle) shows straight away.
    homeSnapshot.rows = null;
    homeSnapshot.claims = {};
    leaveGuard.set(null);
    router.replace("/home/");
  }

  if (!ready) return null;

  return (
    <main className="mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-5 px-6 pb-8 pt-0">
      <PageHeader title="Customize Home">
        {/* Three buttons the size of the pencil beside the profile picture; a little smaller on the narrowest phones so the title fits. */}
        {/* On: Home shows the rows in a new random order each time it opens, until this is switched off and saved. */}
        <RoundButton icon="shuffle" label={shuffle ? "Stop shuffling rows" : "Shuffle rows"} pressed={shuffle} disabled={busy} onClick={() => setShuffle((on) => !on)} className={NARROW} />
        <RoundButton icon="undo" label="Reset to the standard rows" disabled={busy} onClick={() => setRows(arrangeHomeRows(resolveHomeRows([])))} className={NARROW} />
        {/* Grey and not tappable until something changes, then black. */}
        <RoundButton icon="save" label="Save" tone="dark" disabled={busy || !changed} onClick={() => void save()}
          className={`${NARROW} ${changed ? "" : "!bg-neutral-200 !text-neutral-400 disabled:!opacity-100 dark:!bg-neutral-800 dark:!text-neutral-500"}`} />
      </PageHeader>
      <p className="text-sm text-neutral-500">Switch rows on or off and drag the dots to change their order.</p>
      <ProblemPopup message={problem} onClose={() => setProblem(null)} />

      {rows && (
        <DragList
          items={rows}
          keyOf={(row) => row.id}
          disabled={busy}
          onReorder={setRows}
          render={(row, handle, i) => (
            <div className="flex items-center gap-3 rounded-3xl bg-neutral-100 p-3 pl-4 dark:bg-neutral-900">
              <Choice type="checkbox" checked={row.on} onChange={() => toggle(i)} className="flex-1">{row.label}</Choice>
              {handle}
            </div>
          )}
        />
      )}

      {leaving && (
        <ConfirmPopup title="Discard your changes?" message="Your changes to Home won't be saved." confirmLabel="Discard" confirmIcon="trash"
          onConfirm={() => { const go = leaving; setLeaving(null); leaveGuard.set(null); go(); }} onCancel={() => setLeaving(null)} />
      )}
    </main>
  );
}
