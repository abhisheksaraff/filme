// lib/devLog.ts
// Developer mode's logs. Every log belongs to a topic and is written only when developer mode and that topic are both on for this
// device; both start off. What is written goes to the browser's console and to a short list kept on the device, for phones, whose
// console cannot be seen. Anything secret is taken out before it is written.

export const LOG_TOPICS = [
  { id: "storyAi", label: "Stories: AI", note: "What it was asked, what it answered and wording that was turned down" },
  { id: "storyMusic", label: "Stories: music", note: "Searches, chances, and why a song was picked or skipped" },
  { id: "storyPictures", label: "Stories: stickers and backgrounds", note: "Pictures found or turned down, and the style chosen" },
  { id: "storySync", label: "Stories: syncing", note: "Whether the shared story or this device's own was used" },
  { id: "scan", label: "Ticket scanning", note: "The text read from a ticket and what the AI made of it" },
  { id: "search", label: "Search and Ask", note: "What you searched for, the filters used and how much was found" },
  { id: "movies", label: "Movie info", note: "Movie, rating and artist lookups, saved or fresh" },
  { id: "maps", label: "Maps", note: "Which service found an address, or that none did" },
  { id: "pictures", label: "Pictures", note: "Uploads, conversions and when the backup storage was used" },
  { id: "database", label: "Saving and database", note: "Every request, how long it took and the real error" },
  { id: "home", label: "Home", note: "What each row loaded, how long it took and why one is hidden" },
  { id: "jobs", label: "Background jobs", note: "New episodes, collections, clean-ups and reminders" },
  { id: "data", label: "Import and backup", note: "Rows read, matched and skipped, and why" },
  { id: "theme", label: "Theme and holidays", note: "Which theme is on and why" },
  { id: "crashes", label: "Crashes", note: "Unexpected errors and the page they happened on" },
] as const;

export type LogTopic = (typeof LOG_TOPICS)[number]["id"];

export interface DevMode {
  on: boolean;
  topics: LogTopic[];
}

export interface LogLine {
  at: number;
  topic: LogTopic;
  text: string;
}

const MODE_KEY = "filme-dev-mode";
const LINES_KEY = "filme-dev-logs";
const MAX_LINES = 200;
const MAX_TEXT = 1200;
/** The list is written to the device at most this often. */
const SAVE_MS = 800;

const OFF: DevMode = { on: false, topics: [] };
const NONE: LogLine[] = [];
let mode: DevMode | null = null;
let lines: LogLine[] | null = null;
let saving: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((run) => run());

function read<T>(key: string, valid: (value: unknown) => T | null): T | null {
  if (typeof window === "undefined") return null;
  try {
    return valid(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // It then lasts until the page closes.
  }
}

export function devMode(): DevMode {
  mode ??= read(MODE_KEY, (v) => {
    const o = v as Partial<DevMode> | null;
    return o && Array.isArray(o.topics) ? { on: o.on === true, topics: LOG_TOPICS.map((t) => t.id).filter((id) => o.topics?.includes(id)) } : null;
  }) ?? OFF;
  return mode;
}

export function setDevMode(next: DevMode): void {
  mode = next;
  write(MODE_KEY, next);
  tell();
}

/** Whether a topic is being logged, for work that is only worth doing then. */
export const logging = (topic: LogTopic): boolean => {
  const now = devMode();
  return now.on && now.topics.includes(topic);
};

/** The latest logs, oldest first. */
export function recentLogs(): LogLine[] {
  lines ??= read(LINES_KEY, (v) => (Array.isArray(v) ? (v as LogLine[]) : null)) ?? NONE;
  return lines;
}

function saveSoon(): void {
  saving ??= setTimeout(saveNow, SAVE_MS);
}

function saveNow(): void {
  if (saving) clearTimeout(saving);
  saving = null;
  if (lines) write(LINES_KEY, lines);
}

/** Keeps the last few logs when the page is about to close or reload. */
export const flushLogs = (): void => {
  if (saving) saveNow();
};

export function clearLogs(): void {
  lines = NONE;
  saveNow();
  tell();
}

/** For useSyncExternalStore. */
export function watchLogs(run: () => void): () => void {
  listeners.add(run);
  return () => listeners.delete(run);
}
export const noLogs = (): LogLine[] => NONE;
export const modeOff = (): DevMode => OFF;

const SECRET_NAME = /^(api_?key|secret|client_?secret|password|passwd|pwd|authorization|(access|refresh|id|provider)?_?token|jwt|session|email)$/i;
const HIDDEN = "(hidden)";

/** Takes out sign-in tokens, keys, email addresses and the signed part of a file's address. */
export function cleanText(text: string): string {
  return text
    .replace(/data:[a-z]+\/[^\s"']{40,}/gi, "(a file)")
    .replace(/\beyJ[\w-]{8,}\.[\w-]+(\.[\w-]*)?/g, HIDDEN)
    .replace(/\bBearer\s+[\w.~+/=-]+/gi, `Bearer ${HIDDEN}`)
    .replace(/\b(sk-|AIza|sb_secret_|sb_publishable_|ghp_|gsk_)[\w-]{8,}/g, HIDDEN)
    .replace(/([?&](?:[\w-]*(?:key|token|signature|credential|secret|policy|password)[\w-]*)=)[^&\s"']+/gi, `$1${HIDDEN}`)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, HIDDEN);
}

/** A copy that is safe to show: secrets hidden, files named rather than printed, and nothing endless. */
export function cleanValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return cleanText(value.length > 4000 ? `${value.slice(0, 4000)}…` : value);
  if (value === null || typeof value !== "object") return typeof value === "function" ? "(function)" : value;
  if (value instanceof Error) return cleanText(`${value.name}: ${value.message}`);
  if (typeof Blob !== "undefined" && value instanceof Blob) return `(${value.type || "file"}, ${Math.round(value.size / 1024)} KB)`;
  if (depth > 5) return "…";
  if (Array.isArray(value)) return value.slice(0, 60).map((v) => cleanValue(v, depth + 1)).concat(value.length > 60 ? [`… ${value.length - 60} more`] : []);
  if (value instanceof Set || value instanceof Map) return cleanValue([...value], depth + 1);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_NAME.test(k) ? HIDDEN : cleanValue(v, depth + 1)]));
}

/** Writes one log, if its topic is on. */
export function devLog(topic: LogTopic, message: string, ...details: unknown[]): void {
  if (!logging(topic)) return;
  const label = LOG_TOPICS.find((t) => t.id === topic)?.label ?? topic;
  const safe = details.filter((d) => d !== undefined).map((d) => cleanValue(d));
  const said = cleanText(message);
  console.info(`[${label}]`, said, ...safe);
  const text = [said, ...safe.map((d) => (typeof d === "string" ? d : JSON.stringify(d)))].join(" ");
  lines = [...recentLogs(), { at: Date.now(), topic, text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text }].slice(-MAX_LINES);
  saveSoon();
  tell();
}

/** Runs a job and logs how long it took and how it ended. The result, or the error, is passed on unchanged. */
export async function timed<T>(topic: LogTopic, name: string, run: () => Promise<T>, describe?: (value: T) => string): Promise<T> {
  const from = Date.now();
  try {
    const value = await run();
    const res = value as { ok?: boolean; error?: string } | null | undefined;
    const failed = !!res && typeof res === "object" && res.ok === false;
    devLog(topic, `${name}: ${failed ? `failed, ${res.error}` : describe ? describe(value) : "done"} (${Date.now() - from} ms)`);
    return value;
  } catch (err) {
    devLog(topic, `${name}: failed (${Date.now() - from} ms)`, err);
    throw err;
  }
}
