// components/ui/SearchBox.tsx
// A simple search pill for filtering a list on the page: it filters as you type, the x clears it, and the arrow or Enter
// closes the keyboard (the results are already showing).
"use client";

import { useRef } from "react";
import Icon from "@/components/Icon";
import { FIELD_SM_FULL } from "@/components/ui/fields";

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}

export default function SearchBox({ value, onChange, placeholder }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const done = () => input.current?.blur();
  return (
    <form role="search" className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); done(); }}>
      <div className="relative min-w-0 flex-1">
        <input ref={input} type="search" enterKeyHint="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)}
          className={`${FIELD_SM_FULL} pr-11 [&::-webkit-search-cancel-button]:appearance-none`} />
        {value && (
          <button type="button" aria-label="Clear search" onClick={() => { onChange(""); input.current?.focus(); }}
            className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-neutral-500 before:absolute before:-inset-2 before:content-['']">
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      <button type="submit" aria-label="Search" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-300 text-neutral-500 dark:bg-neutral-600 dark:text-neutral-400">
        <Icon name="right" size={20} />
      </button>
    </form>
  );
}

/** Whether any of the texts contains what was typed, ignoring capitals. An empty search matches everything. */
export function matchesSearch(query: string, texts: readonly (string | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return texts.some((t) => t?.toLowerCase().includes(q));
}
