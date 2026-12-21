// lib/leaveGuard.ts
// Lets a page with unsaved changes ask before the app's own back arrow or bottom bar takes you away. The page sets a guard
// while it has changes; the guard gets where the tap was going and returns true when it is handling it (by asking first).
// The phone's own swipe back and closing the tab cannot be stopped this way.
"use client";

type Guard = (go: () => void) => boolean;

let guard: Guard | null = null;

export const leaveGuard = {
  set(next: Guard | null) {
    guard = next;
  },
  /** True when the page is asking first; the caller then does nothing, and `go` runs if the user chooses to leave. */
  stops(go: () => void): boolean {
    return guard ? guard(go) : false;
  },
};
