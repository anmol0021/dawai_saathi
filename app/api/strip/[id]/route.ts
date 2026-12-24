import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";
import { endOfMonth, isValidDay, istDate, makeDate } from "@/lib/ist";
import { scanFamilyExpiry } from "@/lib/daily";
import { familyNow, getFamily } from "@/lib/doses";

const Body = z.object({
  medicine_id: z.string().uuid().nullable().optional(),
  // add a date later (e.g. a cut strip once the chemist tells you)
  expiry: z.object({ year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31).nullable().optional() }).optional(),
  expiry_source: z.enum(["manual_picker", "manual_typed", "manual_voice"]).optional(),
  expiry_raw_text: z.string().max(120).optional(),
});

/** Link/unlink a strip to a scheduled medicine. */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req, "caregiver");
  const { id } = await ctx.params;
  const b = await jsonBody(req, Body);
  if (b.medicine_id) {
    const { data } = await db().from("medicines").select("id").eq("id", b.medicine_id).eq("family_id", me.family_id).maybeSingle();
    if (!data) throw new HttpError(404, "medicine_not_found");
  }
  const patch: Record<string, unknown> = {};
  if (b.medicine_id !== undefined) patch.medicine_id = b.medicine_id;
  if (b.expiry) {
    const { year, month, day } = b.expiry;
    if (day && !isValidDay(year, month, day)) throw new HttpError(400, "invalid_date");
    patch.expiry_date = day ? makeDate(year, month, day) : endOfMonth(year, month);
    patch.expiry_source = b.expiry_source ?? "manual_picker";
    patch.expiry_raw_text = b.expiry_raw_text ?? null;
    patch.expiry_confidence = 1;
    patch.confirmed_by_caregiver = true;
  }
  const { error } = await db().from("stock_items").update(patch).eq("id", id).eq("family_id", me.family_id);
  if (error) throw new Error(error.message);
  if (b.expiry) await scanFamilyExpiry(me.family_id, istDate(familyNow(await getFamily(me.family_id))));
  return Response.json({ ok: true });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req, "caregiver");
  const { id } = await ctx.params;
  await db().from("stock_items").delete().eq("id", id).eq("family_id", me.family_id);
  return Response.json({ ok: true });
});
