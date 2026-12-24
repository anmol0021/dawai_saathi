import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";

const Body = z.object({ medicine_id: z.string().uuid().nullable() });

/** Link/unlink a strip to a scheduled medicine. */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req, "caregiver");
  const { id } = await ctx.params;
  const b = await jsonBody(req, Body);
  if (b.medicine_id) {
    const { data } = await db().from("medicines").select("id").eq("id", b.medicine_id).eq("family_id", me.family_id).maybeSingle();
    if (!data) throw new HttpError(404, "medicine_not_found");
  }
  const { error } = await db().from("stock_items").update({ medicine_id: b.medicine_id }).eq("id", id).eq("family_id", me.family_id);
  if (error) throw new Error(error.message);
  return Response.json({ ok: true });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req, "caregiver");
  const { id } = await ctx.params;
  await db().from("stock_items").delete().eq("id", id).eq("family_id", me.family_id);
  return Response.json({ ok: true });
});
