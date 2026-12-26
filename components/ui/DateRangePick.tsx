// components/ui/DateRangePick.tsx
// The Date Range drop-down: All, the last week, month, six months or year, or a custom range, which shows a from and a to box.
"use client";

import { useState } from "react";
import DateField from "@/components/ui/DateField";
import DropPills, { Field } from "@/components/ui/DropPills";
import { ANY_DATE, DATE_RANGES, type DateChoice } from "@/lib/domain/dateRange";

/** In half a row a date only just fits beside its x, so its box has less room around it, and on a computer smaller text and no calendar icon (the whole box opens the calendar). */
const DATES = "grid grid-cols-2 gap-2 [&_input]:!pl-3 [&_input]:!pr-2 [&_input+span]:!left-3 [@media(pointer:fine)]:[&_input]:!text-sm " +
  "[&_input::-webkit-calendar-picker-indicator]:absolute [&_input::-webkit-calendar-picker-indicator]:inset-0 [&_input::-webkit-calendar-picker-indicator]:h-full [&_input::-webkit-calendar-picker-indicator]:w-full [&_input::-webkit-calendar-picker-indicator]:cursor-pointer [&_input::-webkit-calendar-picker-indicator]:opacity-0";

interface Props {
  value: DateChoice;
  onChange: (next: DateChoice) => void;
  /** What the dates are of, before "from" and "to". */
  what: "Watched" | "Released";
  /** Whether its choices are showing, where the page keeps only one drop-down open at a time. */
  open?: boolean;
  onToggle?: () => void;
}

export default function DateRangePick({ value, onChange, what, open, onToggle }: Props) {
  const [own, setOwn] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm">
      <DropPills label="Date Range" single options={[...DATE_RANGES]} chosen={value.range ? [value.range] : []} open={open ?? own} onToggle={onToggle ?? (() => setOwn((o) => !o))}
        onChange={([id]) => onChange({ ...ANY_DATE, range: DATE_RANGES.find((r) => r.id === id)?.id ?? null })} />
      {value.range === "custom" && (
        <div className={DATES}>
          <Field label={`${what} from`}><DateField value={value.from} onChange={(from) => onChange({ ...value, from })} label={`${what} from`} hint="yearAgo" /></Field>
          <Field label={`${what} to`}><DateField value={value.to} onChange={(to) => onChange({ ...value, to })} label={`${what} to`} /></Field>
        </div>
      )}
    </div>
  );
}
