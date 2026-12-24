"use client";
import { api } from "./session";

const urlBase64ToUint8Array = (base64: string) => {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const pushPermission = (): NotificationPermission | "unsupported" => (pushSupported() ? Notification.permission : "unsupported");

const withTimeout = <T,>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

export type PushStatus = "granted" | "denied" | "default" | "unsupported" | "error";

/** Ask permission (must be called from a tap), subscribe, and save the subscription on the server. */
export async function enablePush(): Promise<{ status: PushStatus; detail?: string }> {
  if (!pushSupported()) return { status: "unsupported" };
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) return { status: "error", detail: "missing VAPID key" };
  let perm: NotificationPermission;
  try {
    perm = await Notification.requestPermission();
  } catch (e) {
    return { status: "error", detail: String((e as Error).message) };
  }
  if (perm === "denied") return { status: "denied" };
  if (perm !== "granted") return { status: "default" }; // dismissed the prompt; can ask again
  try {
    // make sure our service worker is registered, then wait (bounded) until it is active
    if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register("/sw.js");
    const reg = await withTimeout(navigator.serviceWorker.ready, 8000, "service worker");
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
    await api("/api/push/subscribe", { method: "POST", json: { subscription: sub.toJSON(), origin: location.origin } });
    return { status: "granted" };
  } catch (e) {
    console.error(e);
    return { status: "error", detail: String((e as Error).message).slice(0, 120) };
  }
}

/** Re-save an existing subscription silently (e.g. after login on a device that already allowed push). */
export async function resyncPush() {
  if (!pushSupported() || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await api("/api/push/subscribe", { method: "POST", json: { subscription: sub.toJSON(), origin: location.origin } });
    else await enablePush(); // permission already granted, so no prompt appears
  } catch {
    /* ignore */
  }
}
