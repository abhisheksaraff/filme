// components/SessionPicturesEditor.tsx
// The edit page's photos and ticket stubs for one saved viewing: see them, add more, set the main one, delete.
"use client";

import ProblemPopup from "@/components/ProblemPopup";
import { useCallback, useEffect, useRef, useState } from "react";
import ImageViewer from "@/components/ImageViewer";
import { toast } from "@/components/Toast";
import { convertImage, PHOTO_PRESET, STUB_PRESET } from "@/lib/images/convert";
import type { StoredImage } from "@/lib/ports/images";
import { services } from "@/lib/services";

type Kind = "photo" | "ticket";

interface CompletionPictures {
  id: string;
  /** False while the card still shows the viewing's pictures; they are copied to the card the first time one changes. */
  own: boolean;
}

export default function SessionPicturesEditor({ sessionId, onTickets, completion }: { sessionId: string; onTickets?: (urls: string[]) => void; completion?: CompletionPictures }) {
  const ownRef = useRef(completion?.own ?? true);
  /** Whose pictures these are: the viewing's, or (once it has its own) the completion card's. */
  const owner = () => (completion && ownRef.current ? ({ completionId: completion.id } as const) : ({ sessionId } as const));
  /** A completion card gets its own copy of the viewing's pictures before the first change, so neither touches the other. */
  async function ensureOwn(): Promise<boolean> {
    if (!completion || ownRef.current) return true;
    const res = await services.passes.adoptPictures(completion.id, sessionId);
    if (!res.ok) {
      setProblem(res.error);
      return false;
    }
    ownRef.current = true;
    return true;
  }
  const [lists, setLists] = useState<Record<Kind, StoredImage[]>>({ photo: [], ticket: [] });
  const [viewing, setViewing] = useState<{ kind: Kind; start: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const stubInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [p, t] = await Promise.all([services.images.list(owner(), ["photo"]), services.images.list(owner(), ["ticket"])]);
    setLists({ photo: p.ok ? p.value : [], ticket: t.ok ? t.value : [] });
    onTickets?.(t.ok ? t.value.map((i) => i.url) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    // Loaded after the first paint so the form does not wait on the pictures.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  /** Adds the pictures as they are, only made smaller. */
  async function add(files: File[], kind: Kind) {
    if (files.length === 0 || !(await ensureOwn())) return;
    let added = 0;
    const failed: string[] = [];
    for (const file of files) {
      try {
        const res = await services.images.add(owner(), kind, await convertImage(file, kind === "photo" ? PHOTO_PRESET : STUB_PRESET), null);
        if (res.ok) added++;
        else failed.push(file.name);
      } catch {
        failed.push(file.name);
      }
    }
    if (added > 0) {
      await load();
      const one = kind === "photo" ? "Photo" : "Stub";
      toast(added === 1 ? `${one} added` : `${added} ${one.toLowerCase()}s added`);
    }
    if (failed.length > 0) setProblem(`Could not add ${failed.join(", ")}.`);
  }

  const thumb = "block h-14 w-14 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800";
  const plus = "flex h-14 w-14 items-center justify-center rounded-full bg-neutral-950 text-xl text-white dark:bg-white dark:text-neutral-950";

  function row(kind: Kind, label: string, input: React.RefObject<HTMLInputElement | null>) {
    return (
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-xs text-neutral-500">{label}</h2>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { void add([...(e.target.files ?? [])], kind); e.target.value = ""; }} />
        <ul className="flex flex-wrap gap-2">
          {lists[kind].map((image, i) => (
            <li key={image.id}>
              <button type="button" className={thumb} aria-label={image.note ?? `${label} ${i + 1}`} onClick={() => setViewing({ kind, start: i })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.url} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
          <li><button type="button" className={plus} aria-label={`Add to ${label.toLowerCase()}`} onClick={() => input.current?.click()}>+</button></li>
        </ul>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ProblemPopup message={problem} onClose={() => setProblem(null)} />
      {row("photo", "Photos", photoInput)}
      {row("ticket", "Ticket stubs", stubInput)}
      {viewing && lists[viewing.kind].length > 0 && (
        <ImageViewer
          images={lists[viewing.kind]}
          start={viewing.start}
          onClose={() => setViewing(null)}
          onAdd={() => (viewing.kind === "ticket" ? stubInput : photoInput).current?.click()}
          onSetDefault={async (image) => {
            if (!image.id) return;
            const at = lists[viewing.kind].findIndex((i) => i.id === image.id);
            const wasOwn = ownRef.current;
            if (!(await ensureOwn())) return;
            let id = image.id;
            if (completion && !wasOwn) {
              const fresh = await services.images.list(owner(), [viewing.kind]);
              if (fresh.ok) id = fresh.value[at]?.id ?? id;
            }
            await services.images.setDefault(owner(), id);
            await load();
          }}
          onDelete={async (image) => {
            if (!image.id) return;
            const at = lists[viewing.kind].findIndex((i) => i.id === image.id);
            const wasOwn = ownRef.current;
            if (!(await ensureOwn())) return;
            let id = image.id;
            // The copies keep the original order, so the picture at the same place is the card's copy of it.
            if (completion && !wasOwn) {
              const fresh = await services.images.list(owner(), [viewing.kind]);
              if (fresh.ok) id = fresh.value[at]?.id ?? id;
            }
            await services.images.remove(id);
            await load();
          }}
        />
      )}
    </div>
  );
}
