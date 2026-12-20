// components/ui/Labeled.tsx
// A small grey title above a field, so every box on the entry pages and the collection form is named the same way.
import type { ReactNode } from "react";

export default function Labeled({ label, children, plain = false }: { label: string; children: ReactNode; plain?: boolean }) {
  // A date box with an x inside a <label> sends the x's taps to the date picker, so those use a plain wrapper.
  const Wrap = plain ? "div" : "label";
  return (
    <Wrap className="flex flex-col gap-1">
      <span className="px-1 text-xs text-neutral-500">{label}</span>
      {children}
    </Wrap>
  );
}
