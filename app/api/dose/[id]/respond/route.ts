import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { respondToSlot } from "@/lib/doses";
import { raiseAlert } from "@/lib/notify";
import { db } from "@/lib/supabase";
import { formatTime, slotName } from "@/lib/i18n";
import { istTime } from "@/lib/ist";

const Body = z.object({
  status: z.enum(["taken", "not_taken", "later"]),
  source: z.enum(["button", "voice", "caregiver"]).default("button"),
});

/** Mark the whole slot (all medicines due at that time) taken / not taken / later. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req);
  const { id } = await ctx.params;
  const b = await jsonBody(req, Body);
  const source = me.role === "caregiver" ? "caregiver" : b.source;
  const r = await respondToSlot({ doseId: id, familyId: me.family_id, status: b.status, source });
  if (!r.ok) throw new HttpError(404, "dose_not_found");

  // The parent said "नहीं ली": tell the caregivers now (the screen promises "आपके परिवार को बता देंगे")
  if (b.status === "not_taken" && me.role === "parent" && r.updated > 0) {
    const { data: dose } = await db().from("dose_events").select("scheduled_at, slot").eq("id", id).single();
    if (dose) {
      const time = istTime(new Date(dose.scheduled_at));
      await raiseAlert(me.family_id, "not_taken", `nottaken:${dose.scheduled_at}`, { slot: dose.slot, scheduled_at: dose.scheduled_at }, (lang) => ({
        text:
          lang === "hi"
            ? `⚠️ ${me.display_name} जी ने बताया: ${slotName(lang, dose.slot)} ${formatTime(lang, time)} की दवा नहीं ली।`
            : `⚠️ ${me.display_name} says they did not take the ${slotName(lang, dose.slot)} ${formatTime(lang, time)} medicine.`,
      }));
    }
  }
  return Response.json(r);
});
