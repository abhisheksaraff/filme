// components/CrashLogger.tsx
// For developer mode: notes errors nothing else caught, with the page they happened on, and saves the last logs when the page closes.
"use client";

import { useEffect } from "react";
import { devLog, flushLogs } from "@/lib/devLog";

export default function CrashLogger() {
  useEffect(() => {
    const page = () => window.location.pathname;
    const onError = (e: ErrorEvent) => devLog("crashes", `error on ${page()}`, e.error ?? e.message, `${e.filename}:${e.lineno}`);
    const onRejection = (e: PromiseRejectionEvent) => devLog("crashes", `something failed on ${page()}`, e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("pagehide", flushLogs);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("pagehide", flushLogs);
    };
  }, []);
  return null;
}
