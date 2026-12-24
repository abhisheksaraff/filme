// lib/justAdded.ts
// The viewing just saved from the entry form, so Watched can open on it. Read once; a reload forgets it.
let id: string | null = null;

export const markJustAdded = (sessionId: string): void => void (id = sessionId);

export function takeJustAdded(): string | null {
  const taken = id;
  id = null;
  return taken;
}
