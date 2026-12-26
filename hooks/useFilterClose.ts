// hooks/useFilterClose.ts
// Closes an open filter on a click or tap anywhere outside it. Nothing is laid over the page, so whatever was clicked still does
// its job. The filter's own button is left to open and close it.
"use client";

import { useEffect, useEffectEvent } from "react";

/** Marks the filter's panel, and the button that opens it. */
export const FILTER_PART = "data-filter-part";
/** Moving further than this is a scroll or a drag, not a tap. */
const TAP_PX = 10;

/** `drags` closes it on a drag as well, for the map, where dragging moves the map and not a page. */
export function useFilterClose(open: boolean, close: () => void, drags = false): void {
  const shut = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    let start: { id: number; x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      const inside = (e.target as Element | null)?.closest?.(`[${FILTER_PART}]`);
      start = inside || e.button !== 0 || !e.isPrimary ? null : { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => {
      if (start?.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_PX;
      start = null;
      if (!moved || drags) shut();
    };
    const cancel = () => {
      start = null;
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", cancel, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", cancel, true);
    };
  }, [open, drags]);
}
