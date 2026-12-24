"use client";
// Tiny IndexedDB wrapper shared (same DB/stores) with public/sw.js:
//   outbox: queued POSTs {url, body}   kv: small values (token, cached data)

const DB = "dawai-saathi";
const VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }),
  );
}

export interface OutboxItem {
  id?: number;
  url: string;
  body: unknown;
  created_at?: number;
}

export const outboxAdd = (item: OutboxItem) => tx("outbox", "readwrite", (s) => s.add({ ...item, created_at: Date.now() }));
export const outboxAll = () => tx<OutboxItem[]>("outbox", "readonly", (s) => s.getAll() as IDBRequest<OutboxItem[]>);
export const outboxDelete = (id: number) => tx("outbox", "readwrite", (s) => s.delete(id));
export const kvSet = (k: string, v: unknown) => tx("kv", "readwrite", (s) => s.put(v, k));
export const kvGet = <T>(k: string) => tx<T>("kv", "readonly", (s) => s.get(k) as IDBRequest<T>);

/** Send queued items. Stops at the first network failure; drops items the server rejects (4xx). */
export async function flushOutbox(token: string | null): Promise<number> {
  if (!token) return 0;
  let sent = 0;
  for (const item of await outboxAll()) {
    try {
      const res = await fetch(item.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(item.body),
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        await outboxDelete(item.id!);
        if (res.ok) sent++;
      }
    } catch {
      break;
    }
  }
  return sent;
}

export const outboxCount = async () => (await outboxAll()).length;
