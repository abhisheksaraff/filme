// lib/adapters/supabase/client.ts
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loggedFetch } from "./loggedFetch";

let client: SupabaseClient | null = null;

/**
 * Returns the one shared Supabase client.
 * SECURITY: only the public (publishable) key belongs here; Row Level Security does the protecting.
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase is not configured. Copy .env.example to .env.local and fill it in.");
  }
  client = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: { fetch: loggedFetch },
  });
  return client;
}
