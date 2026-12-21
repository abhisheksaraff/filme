// components/PageHeader.tsx
// A page's title with its buttons, in the line of the back button on every screen: the title just right of the back arrow,
// the buttons at the far right. The row is as wide as the column the back button sits in, so it lines up on every page.
// A long title wraps to two lines beside the arrow, then ends in "…", and never slides under it.
// The page's <main> has no top padding of its own (pt-0); this row lifts itself up to the back button.
import type { ReactNode } from "react";

/** The row's place and width, for a page whose top is more than a title (a person's photo and name). */
export const HEADER_ROW =
  "relative left-1/2 flex min-h-10 -translate-x-1/2 items-center gap-3 " +
  // Level with the back button, which floats max(0.75rem, the safe area) from the top over a 4rem spacer.
  "mt-[calc(max(0.75rem,env(safe-area-inset-top))-4rem)] " +
  // As wide as the back button's column at each size; the title starts after the arrow (1rem in, 2.5rem wide, 0.75rem gap).
  "w-[min(100vw,28rem)] md:w-[min(100vw,48rem)] lg:w-[min(100vw,64rem)] pl-[4.25rem] pr-6 " +
  "wide:w-[min(100vw,64rem)] wide:pl-[5.75rem] wide:pr-4";

export default function PageHeader({ title, children, className = "" }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`${HEADER_ROW} justify-between ${className}`}>
      <h1 className="line-clamp-2 min-w-0 font-serif text-3xl leading-tight tracking-tight">{title}</h1>
      {children && <span className="flex shrink-0 items-center gap-2">{children}</span>}
    </div>
  );
}
