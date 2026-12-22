// supabase/functions/public-stats/index.ts
// The latest yearly averages from the American Time Use Survey, for the fun facts in stories. The US Bureau of Labor Statistics
// gives them out freely and needs no key; the app asks about once a year.
import { enforceLimit, requireUser } from "../_shared/auth.ts";
import { HttpError, serve } from "../_shared/http.ts";

const DAILY_LIMIT = 20;
const TIMEOUT_MS = 15_000;
/** Average hours a day, everyone aged 15 and over. */
const SERIES = {
  tv: "TUU10101AA01014236",
  sleep: "TUU10101AA01000247",
  eating: "TUU10101AA01013237",
  leisure: "TUU10101AA01013585",
} as const;

interface Reply {
  status?: string;
  Results?: { series?: { seriesID?: string; data?: { year?: string; period?: string; value?: string }[] }[] };
}

serve(async (req) => {
  const { userId } = await requireUser(req);
  await enforceLimit(userId, "public-stats", DAILY_LIMIT);

  let reply: Reply | null = null;
  try {
    const res = await fetch("https://api.bls.gov/publicAPI/v1/timeseries/data/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seriesid: Object.values(SERIES) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) reply = (await res.json()) as Reply;
  } catch {
    // Answered below.
  }
  if (reply?.status !== "REQUEST_SUCCEEDED") throw new HttpError(502, "The statistics service is not answering right now.");

  // Each series by year; a year counts only when all four are there, so the numbers always belong together.
  const byYear = new Map<number, Partial<Record<keyof typeof SERIES, number>>>();
  for (const [name, id] of Object.entries(SERIES) as [keyof typeof SERIES, string][]) {
    for (const row of reply.Results?.series?.find((s) => s.seriesID === id)?.data ?? []) {
      const year = Number(row.year);
      const hours = Number(row.value);
      if (row.period !== "A01" || !Number.isInteger(year) || !(hours > 0.2 && hours < 16)) continue;
      byYear.set(year, { ...byYear.get(year), [name]: hours });
    }
  }
  const year = [...byYear].filter(([, v]) => Object.keys(v).length === 4).map(([y]) => y).sort((a, b) => b - a)[0];
  if (!year) throw new HttpError(502, "The statistics service sent no full year.");
  return { year, ...byYear.get(year) };
});
