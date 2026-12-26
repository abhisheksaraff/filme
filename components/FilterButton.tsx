// components/FilterButton.tsx
// The round button that opens and closes a page's filter; black only while it is open.
"use client";

import RoundButton from "@/components/RoundButton";

export default function FilterButton({ open, onToggle, className }: { open: boolean; onToggle: () => void; className?: string }) {
  return <span data-filter-part className="contents"><RoundButton icon="filter" label="Filter" pressed={open} onClick={onToggle} className={className} /></span>;
}
