import { handle, HttpError, requireMember } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { familyNow, getFamily } from "@/lib/doses";

/** Stop a medicine: deactivate and delete its future pending reminders. */
export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req, "caregiver");
  const { id } = await ctx.params;
  const { data: med } = await db().from("medicines").select("id").eq("id", id).eq("family_id", me.family_id).maybeSingle();
  if (!med) throw new HttpError(404, "not_found");
  const now = familyNow(await getFamily(me.family_id)).toISOString();
  await db().from("medicines").update({ active: false }).eq("id", id);
  await db().from("dose_events").delete().eq("medicine_id", id).eq("status", "pending").gt("scheduled_at", now);
  return Response.json({ ok: true });
});
