import { z } from "zod";
import { handle, requireMember, sha256 } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";

const Body = z.object({ endpoint: z.string().url().nullable().optional() });

/** Log this device out: forget its token and stop sending notifications to it. */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  const { endpoint } = await jsonBody(req, Body);
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "").trim();
  await db().from("devices").delete().eq("token_hash", sha256(token)).eq("member_id", me.id);
  if (endpoint) await db().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("member_id", me.id);
  return Response.json({ ok: true });
});
