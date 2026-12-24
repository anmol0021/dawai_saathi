/* Dawai Saathi service worker (hand-written, no build step).
 * - App shell: network-first for pages, cache fallback when offline
 * - Static assets: cache-first (hashed file names never change)
 * - /api/today and /api/box: network-first, last good copy when offline
 * - Web Push: show the reminder, open the dose screen on tap
 * - Background Sync: flush queued dose responses / strip entries from IndexedDB
 */
const VERSION = "ds-v1";
const SHELL = `${VERSION}-shell`;
const STATIC = `${VERSION}-static`;
const DATA = `${VERSION}-data`;
const PRECACHE = ["/", "/parent", "/caregiver", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(SHELL).then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(u)))).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(req, { ignoreSearch: false })) || (fallbackUrl && (await cache.match(fallbackUrl)));
    if (hit) return hit;
    return new Response(JSON.stringify({ error: "offline" }), { status: 503, headers: { "Content-Type": "application/json" } });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/demo/")) {
    e.respondWith(cacheFirst(req));
  } else if (url.pathname === "/api/today" || url.pathname === "/api/box" || url.pathname === "/api/me") {
    e.respondWith(networkFirst(req, DATA));
  } else if (req.mode === "navigate") {
    const fallback = url.pathname.startsWith("/parent") ? "/parent" : url.pathname.startsWith("/caregiver") ? "/caregiver" : "/";
    e.respondWith(networkFirst(req, SHELL, fallback));
  }
});

// ---- Web Push ----
self.addEventListener("push", (e) => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    data = { title: "दवाई साथी", body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(data.title || "दवाई साथी", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      requireInteraction: true,
      vibrate: [300, 150, 300, 150, 300],
      lang: data.lang || "hi",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || "/", self.location.origin);
  target.searchParams.set("speak", "1");
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("navigate" in c) return c.navigate(target.href).then((w) => w && w.focus());
      }
      return self.clients.openWindow(target.href);
    }),
  );
});

// ---- Offline outbox (same IndexedDB as lib/client/outbox.ts) ----
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("dawai-saathi", 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function req(store, mode, fn) {
  return idb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }),
  );
}
async function flushOutbox() {
  const token = await req("kv", "readonly", (s) => s.get("token"));
  if (!token) return;
  const items = await req("outbox", "readonly", (s) => s.getAll());
  for (const item of items) {
    const res = await fetch(item.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(item.body),
    });
    if (res.ok || (res.status >= 400 && res.status < 500)) await req("outbox", "readwrite", (s) => s.delete(item.id));
  }
}
self.addEventListener("sync", (e) => {
  if (e.tag === "outbox") e.waitUntil(flushOutbox());
});
self.addEventListener("message", (e) => {
  if (e.data === "flush") e.waitUntil(flushOutbox().catch(() => {}));
});
