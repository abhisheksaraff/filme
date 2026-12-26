// components/ui/DropPills.tsx
// A filter's drop-down whose choices open underneath as pills, and the small label above a field.
"use client";

import type { ReactNode } from "react";
import Icon from "@/components/Icon";

export interface Option {
  id: string;
  label: string;
}

const LABEL = "px-1 text-xs text-neutral-500";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-1"><span className={LABEL}>{label}</span>{children}</div>;
}

interface DropProps {
  label: string;
  options: Option[];
  chosen: string[];
  onChange: (ids: string[]) => void;
  /** Only one can be chosen at a time. */
  single?: boolean;
  open: boolean;
  onToggle: () => void;
}

/** A drop-down that is grey on All and black once something is chosen, with its choices underneath while it is open. */
export default function DropPills({ label, options, chosen, onChange, single = false, open, onToggle }: DropProps) {
  const on = chosen.length > 0;
  const tap = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : single ? [id] : [...chosen, id]);
  return (
    <div className="flex flex-col gap-2">
      <Field label={label}>
        <div className="flex min-w-0 items-center gap-1">
          <button type="button" aria-expanded={open} aria-label={label} onClick={onToggle}
            className={`flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-full px-4 ${on ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`}>
            <span className="truncate">{on ? options.filter((o) => chosen.includes(o.id)).map((o) => o.label).join(", ") : "All"}</span>
            <span className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`}><Icon name="chevronDown" size={16} /></span>
          </button>
          {on && (
            <button type="button" aria-label={`Clear ${label}`} onClick={() => onChange([])} className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-500/15 text-neutral-500 before:absolute before:-inset-1.5 before:content-['']">
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      </Field>
      {open && (
        <div className="flex flex-wrap gap-2">
          {[null, ...options].map((option) => {
            const picked = option === null ? !on : chosen.includes(option.id);
            return (
              <button key={option?.id ?? "all"} type="button" aria-pressed={picked} onClick={() => (option === null ? onChange([]) : tap(option.id))}
                className={`rounded-full px-3 py-1 ${picked ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950" : "bg-neutral-100 dark:bg-neutral-800"}`}>
                {option?.label ?? "All"}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
