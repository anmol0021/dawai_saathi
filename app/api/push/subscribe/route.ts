import { z } from "zod";
import { handle, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";

const Body = z.object({
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({ p256dh: z.string(), auth: z.string() }),
  }),
});

export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  const { subscription } = await jsonBody(req, Body);
  const { error } = await db()
    .from("push_subscriptions")
    .upsert({ member_id: me.id, endpoint: subscription.endpoint, keys: subscription.keys }, { onConflict: "endpoint" });
  if (error) throw new Error(error.message);
  return Response.json({ ok: true });
});
