import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";
import { regenerateFuture } from "@/lib/doses";

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Body = z.object({
  member_id: z.string().uuid().optional(), // caregiver may edit the parent's settings
  language: z.enum(["hi", "en"]).optional(),
  display_name: z.string().trim().min(1).max(40).optional(),
  slot_times: z.object({ morning: HHMM, afternoon: HHMM, evening: HHMM, night: HHMM }).partial().optional(),
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireMember(req);
  const b = await jsonBody(req, Body);
  const targetId = b.member_id ?? me.id;
  if (targetId !== me.id && me.role !== "caregiver") throw new HttpError(403, "caregiver_only");
  const { data: target } = await db().from("members").select("*").eq("id", targetId).eq("family_id", me.family_id).maybeSingle();
  if (!target) throw new HttpError(404, "member_not_found");

  const patch: Record<string, unknown> = {};
  if (b.language) patch.language = b.language;
  if (b.display_name) patch.display_name = b.display_name;
  if (b.slot_times) patch.slot_times = { ...target.slot_times, ...b.slot_times };
  const { data, error } = await db().from("members").update(patch).eq("id", targetId).select("*").single();
  if (error) throw new Error(error.message);
  if (b.slot_times) await regenerateFuture(me.family_id);
  return Response.json({ member: data });
});
