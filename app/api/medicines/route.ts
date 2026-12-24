import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";
import { ensureSchedule, familyNow, getFamily } from "@/lib/doses";
import { courseEndDate } from "@/lib/schedule";
import { istDate } from "@/lib/ist";
import { FORMS } from "@/lib/schemas";

const Med = z.object({
  display_name: z.string().trim().min(1).max(80),
  name_as_written: z.string().max(120).nullable().optional(),
  generic_name: z.string().max(120).nullable().optional(),
  strength: z.string().max(40).nullable().optional(),
  form: z.enum(FORMS).default("tablet"),
  quantity_per_dose: z.string().max(20).nullable().optional(),
  slots: z.array(z.enum(["morning", "afternoon", "evening", "night"])).default([]),
  food_relation: z.enum(["before", "after", "with", "any"]).default("any"),
  as_needed: z.boolean().default(false),
  duration_days: z.number().int().min(1).max(3650).nullable().optional(),
  ai_confidence: z.number().nullable().optional(),
  bbox: z.array(z.number()).length(4).nullable().optional(),
});
const Body = z.object({
  prescription_id: z.string().uuid().nullable().optional(),
  medicines: z.array(Med).min(1).max(20),
});

/** Caregiver confirms medicines (from a prescription draft, or added manually) → schedule. */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req, "caregiver");
  const b = await jsonBody(req, Body);
  if (b.prescription_id) {
    const { data: rx } = await db().from("prescriptions").select("id").eq("id", b.prescription_id).eq("family_id", me.family_id).maybeSingle();
    if (!rx) throw new HttpError(404, "prescription_not_found");
  }
  for (const m of b.medicines)
    if (!m.as_needed && m.slots.length === 0) throw new HttpError(400, `slots_required: ${m.display_name}`);

  const family = await getFamily(me.family_id);
  const start = istDate(familyNow(family));
  const rows = b.medicines.map((m) => ({
    family_id: me.family_id,
    prescription_id: b.prescription_id ?? null,
    display_name: m.display_name,
    name_as_written: m.name_as_written ?? null,
    generic_name: m.generic_name ?? null,
    strength: m.strength ?? null,
    form: m.form,
    quantity_per_dose: m.quantity_per_dose ?? null,
    slots: m.as_needed ? [] : m.slots,
    food_relation: m.food_relation,
    as_needed: m.as_needed,
    start_date: start,
    end_date: courseEndDate(start, m.duration_days ?? null),
    source: b.prescription_id ? "prescription_ai" : "manual",
    ai_confidence: m.ai_confidence ?? null,
    confirmed_by_caregiver: true,
    bbox: m.bbox ?? null,
  }));
  const { data, error } = await db().from("medicines").insert(rows).select("*");
  if (error) throw new Error(error.message);
  if (b.prescription_id) await db().from("prescriptions").update({ status: "confirmed" }).eq("id", b.prescription_id);
  const scheduled = await ensureSchedule(me.family_id, start);
  return Response.json({ medicines: data, scheduled });
});
