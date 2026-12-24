import "server-only";
import * as webpush from "web-push";
import { db } from "./supabase";

let configured = false;
function setup(): boolean {
  if (configured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:team@example.com", pub, priv);
  configured = true;
  return true;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  lang?: string;
  speak?: string; // sentence the app may read aloud when opened
}

/** Send to every subscription of the given members. Removes dead subscriptions. Never throws. */
export async function sendPush(memberIds: string[], payload: PushPayload): Promise<{ sent: number; failed: number }> {
  if (!setup() || memberIds.length === 0) return { sent: 0, failed: 0 };
  const { data: subs } = await db().from("push_subscriptions").select("*").in("member_id", memberIds);
  let sent = 0;
  let failed = 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), { TTL: 3600, urgency: "high" });
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db().from("push_subscriptions").delete().eq("id", s.id);
        else console.error("push failed", code, (e as Error).message);
      }
    }),
  );
  return { sent, failed };
}

export async function hasPush(memberId: string): Promise<boolean> {
  const { count } = await db().from("push_subscriptions").select("id", { count: "exact", head: true }).eq("member_id", memberId);
  return (count ?? 0) > 0;
}
