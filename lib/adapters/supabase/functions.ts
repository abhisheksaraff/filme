// lib/adapters/supabase/functions.ts
// The one place that calls Edge Functions, turning every failure into a readable message.
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from "@supabase/supabase-js";
import { fail, ok, type Result } from "@/lib/ports/result";
import { devLog, logging, type LogTopic } from "@/lib/devLog";
import { getSupabase } from "./client";

/** Which topic a server call belongs to; the AI's depends on what it is asked for. */
function topicOf(name: string, body: Record<string, unknown>): LogTopic | null {
  if (name === "tmdb" || name === "omdb" || name.startsWith("imdb")) return "movies";
  if (name === "geoapify") return "maps";
  if (name === "files") return "pictures";
  if (name === "ai") return body.task === "ask" ? "search" : body.task === "holidays" ? "theme" : body.task === "story" ? "storyAi" : "scan";
  return null;
}

/** The part of a request worth showing: what was looked up, not a whole ticket or story. */
const askedFor = (name: string, body: Record<string, unknown>): string =>
  name === "tmdb" ? `${body.path}${body.params && Object.keys(body.params).length > 0 ? ` ${JSON.stringify(body.params)}` : ""}`
    : name === "ai" ? String(body.task ?? "ticket")
    : name === "files" ? String(body.action)
    : JSON.stringify(body).slice(0, 200);

/** Calls an Edge Function with the signed-in user's token and returns its JSON reply. */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<Result<T>> {
  const topic = topicOf(name, body);
  const from = Date.now();
  const res = await call<T>(name, body);
  if (topic && logging(topic)) devLog(topic, `${name} ${askedFor(name, body)}: ${res.ok ? "ok" : `failed, ${res.error}`}, ${Date.now() - from} ms`);
  return res;
}

async function call<T>(name: string, body: Record<string, unknown>): Promise<Result<T>> {
  try {
    const { data, error } = await getSupabase().functions.invoke(name, { body });
    if (!error) return ok(data as T);

    if (error instanceof FunctionsHttpError) {
      const detail = await error.context.json().catch(() => null);
      if (detail && typeof detail.error === "string") return fail(detail.error);
      return fail(`The ${name} service answered with an error.`);
    }
    if (error instanceof FunctionsFetchError) return fail("Could not reach the server. Check your connection.");
    if (error instanceof FunctionsRelayError) return fail("The service is not available right now. Try again shortly.");
    return fail("Something went wrong calling the server.");
  } catch {
    return fail("Could not reach the server. Check your connection.");
  }
}
