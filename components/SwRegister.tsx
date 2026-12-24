"use client";
import { useEffect } from "react";
import { flushOutbox } from "@/lib/client/outbox";
import { session } from "@/lib/client/session";

/** Registers the service worker and flushes the offline outbox whenever we come back online. */
export function SwRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    document.documentElement.lang = session.lang;
    const flush = () => {
      flushOutbox(session.token)
        .then((n) => n && window.dispatchEvent(new CustomEvent("outbox-flushed", { detail: n })))
        .catch(() => {});
    };
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);
  return null;
}
