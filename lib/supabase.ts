import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/** Accepts the project URL with or without a copied "/rest/v1/" suffix. */
export const supabaseUrl = () => process.env.SUPABASE_URL?.trim().replace(/\/(rest\/v1\/?)?$/, "").replace(/\/+$/, "");

/** Server-only Supabase client using the secret (service-role) key. Never import in client components. */
export function db(): SupabaseClient {
  if (client) return client;
  const url = supabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export const BUCKET = "photos";

/** Short-lived signed URL for a private photo. */
export async function signedUrl(path: string | null | undefined, seconds = 60 * 60): Promise<string | null> {
  if (!path) return null;
  const { data } = await db().storage.from(BUCKET).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

export async function signedUrls(paths: string[], seconds = 60 * 60): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data } = await db().storage.from(BUCKET).createSignedUrls(unique, seconds);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

export async function uploadPhoto(path: string, bytes: ArrayBuffer | Buffer, contentType = "image/jpeg") {
  const { error } = await db().storage.from(BUCKET).upload(path, bytes, { contentType, upsert: true });
  if (error) throw new Error(`upload failed: ${error.message}`);
  return path;
}
