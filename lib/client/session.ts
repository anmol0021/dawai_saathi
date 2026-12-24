"use client";
// Device session: a random token in localStorage (no passwords). Plus a fetch wrapper.
import { outboxAdd } from "./outbox";

const TOKEN = "ds_token";
const ROLE = "ds_role";
const LANG = "ds_lang";
const KEY = "ds_demo_key";

export const session = {
  get token() {
    return typeof window === "undefined" ? null : localStorage.getItem(TOKEN);
  },
  get role() {
    return typeof window === "undefined" ? null : (localStorage.getItem(ROLE) as "parent" | "caregiver" | null);
  },
  get lang(): "hi" | "en" {
    return typeof window !== "undefined" && localStorage.getItem(LANG) === "en" ? "en" : "hi";
  },
  get demoKey() {
    return typeof window === "undefined" ? null : localStorage.getItem(KEY);
  },
  set(token: string, role: string, lang?: string) {
    localStorage.setItem(TOKEN, token);
    localStorage.setItem(ROLE, role);
    if (lang) localStorage.setItem(LANG, lang);
    // the service worker needs the token to flush the offline outbox
    void import("./outbox").then((m) => m.kvSet("token", token));
  },
  setLang(lang: string) {
    localStorage.setItem(LANG, lang);
    document.documentElement.lang = lang;
  },
  setDemoKey(k: string) {
    localStorage.setItem(KEY, k);
  },
  clear() {
    localStorage.removeItem(TOKEN);
    localStorage.removeItem(ROLE);
  },
};

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (session.token) headers.set("Authorization", `Bearer ${session.token}`);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  const res = await fetch(path, { ...init, headers, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `http_${res.status}`);
  return data as T;
}

/** POST JSON; if the network is down, queue it in IndexedDB and report `queued`. */
export async function postOrQueue(path: string, json: unknown): Promise<{ queued: boolean; data?: unknown }> {
  try {
    if (typeof navigator !== "undefined" && !navigator.onLine) throw new TypeError("offline");
    return { queued: false, data: await api(path, { method: "POST", json }) };
  } catch (e) {
    if (e instanceof ApiError) throw e; // server answered: not a network problem
    await outboxAdd({ url: path, body: json });
    try {
      const reg = await navigator.serviceWorker?.ready;
      // Background Sync where supported (Android Chrome); otherwise we flush on 'online'
      await (reg as unknown as { sync?: { register(tag: string): Promise<void> } })?.sync?.register("outbox");
    } catch {
      /* ignore */
    }
    return { queued: true };
  }
}

/** Log this phone out: server forgets the device token + push subscription, browser unsubscribes. */
export async function logout(): Promise<void> {
  let endpoint: string | null = null;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    endpoint = sub?.endpoint ?? null;
    if (session.token) await api("/api/logout", { method: "POST", json: { endpoint } }).catch(() => {});
    await sub?.unsubscribe();
  } catch {
    /* offline: still log out locally */
  }
  session.clear();
  try {
    const { kvSet } = await import("./outbox");
    await kvSet("token", null);
  } catch {
    /* ignore */
  }
}
