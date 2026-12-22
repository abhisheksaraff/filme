// app/profile/developer/page.tsx
// Developer mode: a main switch, a tick for each topic to log, and the latest logs, for reading them on a phone.
"use client";

import { useSyncExternalStore } from "react";
import PageHeader from "@/components/PageHeader";
import RoundButton from "@/components/RoundButton";
import { toast } from "@/components/Toast";
import Choice from "@/components/ui/Choice";
import { useRequireSession } from "@/hooks/useRequireSession";
import { clearLogs, devMode, LOG_TOPICS, modeOff, noLogs, recentLogs, setDevMode, watchLogs, type LogLine } from "@/lib/devLog";

const labelOf = (line: LogLine) => LOG_TOPICS.find((t) => t.id === line.topic)?.label ?? line.topic;
const timeOf = (line: LogLine) => new Date(line.at).toLocaleTimeString("en-CA", { hour12: false });

export default function DeveloperPage() {
  const ready = useRequireSession();
  const mode = useSyncExternalStore(watchLogs, devMode, modeOff);
  const logs = useSyncExternalStore(watchLogs, recentLogs, noLogs);

  async function copy() {
    try {
      await navigator.clipboard.writeText(logs.map((l) => `${new Date(l.at).toISOString()} [${labelOf(l)}] ${l.text}`).join("\n"));
      toast("Logs copied");
    } catch {
      toast("Could not copy the logs");
    }
  }

  if (!ready) return null;

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-md md:max-w-3xl lg:max-w-5xl flex-col gap-6 px-6 pb-4 pt-0">
      <PageHeader title="Developer mode" />
      <div className="flex flex-col gap-2">
        <Choice type="checkbox" checked={mode.on} onChange={(on) => setDevMode({ ...mode, on })}>Developer mode</Choice>
        <p className="text-sm text-neutral-500">Shows what the app is doing, for finding out why something went wrong. It is only for this device. Passwords and keys are never shown.</p>
      </div>

      <fieldset className="flex flex-col gap-4 md:grid md:grid-cols-2" disabled={!mode.on}>
        <legend className="mb-3 font-serif text-xl">What to show</legend>
        {LOG_TOPICS.map((topic) => (
          <Choice key={topic.id} type="checkbox" disabled={!mode.on} checked={mode.topics.includes(topic.id)}
            onChange={(on) => setDevMode({ ...mode, topics: on ? [...mode.topics, topic.id] : mode.topics.filter((id) => id !== topic.id) })}>
            <span className="block">{topic.label}</span>
            <span className="block text-xs text-neutral-500">{topic.note}</span>
          </Choice>
        ))}
      </fieldset>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-xl">Recent logs</h2>
          <span className="flex gap-2">
            <RoundButton icon="copy" label="Copy the logs" size="sm" disabled={logs.length === 0} onClick={copy} />
            <RoundButton icon="trash" label="Clear the logs" size="sm" disabled={logs.length === 0} onClick={clearLogs} />
          </span>
        </div>
        {logs.length === 0 ? (
          <p className="text-sm text-neutral-500">Nothing yet. Turn on what you want to see, use the app, then come back here.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {/* Newest first, as that is what you came to see. */}
            {[...logs].reverse().map((line, i) => (
              <li key={logs.length - i} className="flex flex-col gap-0.5 rounded-2xl bg-neutral-100 px-4 py-3 text-sm dark:bg-neutral-900">
                <span className="text-xs text-neutral-500">{timeOf(line)} · {labelOf(line)}</span>
                <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{line.text}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
