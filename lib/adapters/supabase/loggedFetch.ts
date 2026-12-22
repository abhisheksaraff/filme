// lib/adapters/supabase/loggedFetch.ts
// Every request to Supabase goes through here, so developer mode can show what was asked, how long it took and the real error
// behind a "Could not save". What was sent is never logged, and a sign-in shows only whether it worked.
import { devLog, logging, type LogTopic } from "@/lib/devLog";

const VERBS: Record<string, string> = { GET: "read", HEAD: "count", POST: "add", PATCH: "change", PUT: "save", DELETE: "delete" };

function describe(url: URL, method: string, prefer: string): { topic: LogTopic; name: string; filter: string } {
  const [service, , ...rest] = url.pathname.split("/").filter(Boolean);
  if (service === "auth") return { topic: "database", name: "sign-in check", filter: "" };
  if (service === "storage") return { topic: "pictures", name: `Supabase storage, ${VERBS[method] ?? method}`, filter: "" };
  if (service === "functions") return { topic: "database", name: `server function ${rest.join("/")}`, filter: "" };
  const filter = [...url.searchParams].filter(([k]) => k !== "select" && k !== "columns").map(([k, v]) => `${k}=${v}`).join(", ").slice(0, 300);
  if (rest[0] === "rpc") return { topic: "database", name: `run ${rest[1]}`, filter };
  return { topic: "database", name: `${/resolution=/.test(prefer) ? "save" : VERBS[method] ?? method} ${rest.join("/")}`, filter };
}

export const loggedFetch: typeof fetch = async (input, init) => {
  if (!logging("database") && !logging("pictures")) return fetch(input, init);
  const from = Date.now();
  const { topic, name, filter } = describe(new URL(input instanceof Request ? input.url : String(input)), init?.method ?? "GET", new Headers(init?.headers).get("prefer") ?? "");
  const what = filter ? `${name} (${filter})` : name;
  try {
    const res = await fetch(input, init);
    const took = `${Date.now() - from} ms`;
    if (res.ok) devLog(topic, `${what}: ok, ${took}`);
    // The answer is read from a copy, so whoever asked can still read it.
    else void res.clone().text().then((body) => {
      let detail: unknown = body.slice(0, 500);
      try {
        const { code, message, details, hint, error } = JSON.parse(body) as Record<string, unknown>;
        detail = Object.fromEntries(Object.entries({ code, message, details, hint, error }).filter(([, v]) => v));
      } catch {
        // Not JSON; the start of it is shown as it is.
      }
      devLog(topic, `${what}: failed with ${res.status}, ${took}`, detail);
    }).catch(() => undefined);
    return res;
  } catch (err) {
    devLog(topic, `${what}: no answer, ${Date.now() - from} ms`, err);
    throw err;
  }
};
