// components/HideButton.tsx
// The one Hide button on every details page: a movie, show, concert, live event, custom title or collection. "Hide" keeps it off
// Home (and a collection's completion card off Watched); once on it reads "Hidden", and tapping it again unhides. It shows its state
// every time the page opens, and nothing is ever deleted.
"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { toast } from "@/components/Toast";
import { clearHomeCache } from "@/lib/home/rows";
import { sameHidden, type HiddenTitle } from "@/lib/ports/hidden";
import { services } from "@/lib/services";

type Subject = { title: HiddenTitle } | { collectionId: number };

async function isHidden(subject: Subject): Promise<boolean | null> {
  if ("collectionId" in subject) {
    const res = await services.passes.hiddenCollectionIds();
    return res.ok ? res.value.has(subject.collectionId) : null;
  }
  const res = await services.hidden.list();
  return res.ok ? res.value.some((t) => sameHidden(t, subject.title)) : null;
}

async function setHidden(subject: Subject, hidden: boolean) {
  if ("collectionId" in subject) return services.passes.setCollectionHidden(subject.collectionId, hidden);
  return hidden ? services.hidden.hide(subject.title) : services.hidden.restore(subject.title);
}

export default function HideButton(subject: Subject) {
  // null until the state arrives, so the pill never flashes the wrong one.
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const key = "collectionId" in subject ? `c:${subject.collectionId}` : `t:${subject.title.category}:${subject.title.tmdbId ?? subject.title.mediaId}`;

  useEffect(() => {
    let cancelled = false;
    void isHidden(subject).then((v) => !cancelled && v !== null && setOn(v));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function toggle() {
    if (on === null) return;
    const next = !on;
    setBusy(true);
    setOn(next);
    const res = await setHidden(subject, next);
    setBusy(false);
    if (!res.ok) {
      setOn(!next);
      return toast(res.error);
    }
    // Home is rebuilt with or without it the next time it opens.
    clearHomeCache();
  }

  if (on === null) return null;
  return (
    <button type="button" aria-pressed={on} disabled={busy} onClick={() => void toggle()}
      className={`inline-flex w-fit items-center justify-center gap-2 self-center rounded-full px-6 py-2.5 text-center text-sm transition-colors ${on ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`}>
      <span>{on ? "Hidden" : "Hide"}</span>
      {on && <Icon name="check" size={18} />}
    </button>
  );
}
