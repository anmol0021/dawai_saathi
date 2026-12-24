import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./supabase";

// No passwords: each device holds a random token in localStorage; we store only its sha256.

export interface Member {
  id: string;
  family_id: string;
  role: "parent" | "caregiver";
  display_name: string;
  language: string;
  whatsapp_number: string | null;
  last_inbound_at: string | null;
  slot_times: Record<string, string>;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function issueDeviceToken(memberId: string): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  const { error } = await db().from("devices").insert({ token_hash: sha256(token), member_id: memberId });
  if (error) throw new Error(error.message);
  return token;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Resolve the calling member from `Authorization: Bearer <token>`. */
export async function requireMember(req: Request, role?: "parent" | "caregiver"): Promise<Member> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "not_logged_in");
  const { data } = await db()
    .from("devices")
    .select("member:members(*)")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  const member = (data?.member ?? null) as unknown as Member | null;
  if (!member) throw new HttpError(401, "not_logged_in");
  if (role && member.role !== role) throw new HttpError(403, "wrong_role");
  return member;
}

export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function requireDemoKey(req: Request, bodyKey?: string | null) {
  const url = new URL(req.url);
  const key = bodyKey ?? req.headers.get("x-demo-key") ?? url.searchParams.get("key");
  if (!safeEqual(key, process.env.DEMO_KEY)) throw new HttpError(403, "bad_demo_key");
}

export function requireCronSecret(req: Request) {
  // trim: a stray space pasted into a cron dashboard shouldn't break reminders
  const header = req.headers.get("x-cron-secret")?.trim();
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "").trim();
  // also accepted as ?secret=… because some cron dashboards make custom headers fiddly
  const query = new URL(req.url).searchParams.get("secret")?.trim();
  const secret = process.env.CRON_SECRET?.trim();
  if (![header, bearer, query].some((v) => safeEqual(v, secret))) throw new HttpError(401, "bad_cron_secret");
}

/** Wrap a route handler: converts HttpError to JSON, hides internals for other errors. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "server_error" }, { status: 500 });
    }
  };
}
