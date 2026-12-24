import { z } from "zod";
import { handle, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";

const Body = z.object({
  origin: z.string().url().max(200).optional(), // e.g. https://dawai-saathi-eight.vercel.app
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({ p256dh: z.string(), auth: z.string() }),
  }),
});

export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  const { subscription, origin } = await jsonBody(req, Body);
  const site = origin ? new URL(origin).origin : new URL(req.url).origin;
  const { error } = await db()
    .from("push_subscriptions")
    .upsert({ member_id: me.id, endpoint: subscription.endpoint, keys: subscription.keys, origin: site }, { onConflict: "endpoint" });
  if (error) throw new Error(error.message);
  // A subscription made on an old web address (e.g. a previous deployment) still delivers to that
  // site's old service worker → duplicate notifications. Keep only this member's current-site ones.
  await db().from("push_subscriptions").delete().eq("member_id", me.id).or(`origin.is.null,origin.neq."${site}"`);
  return Response.json({ ok: true });
});
