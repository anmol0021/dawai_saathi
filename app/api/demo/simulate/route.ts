import { z } from "zod";
import { handle, requireDemoKey } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";
import { ensureDemoFamily } from "@/lib/seed";
import { ensureSchedule, getFamily } from "@/lib/doses";
import { istDate, istToInstant } from "@/lib/ist";
import { runTick } from "@/lib/tick";
import { runDaily } from "@/lib/daily";

export const maxDuration = 60;

const Body = z.object({
  key: z.string(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), // jump to today HH:MM (IST)
  advance_minutes: z.number().int().min(1).max(24 * 60).optional(),
  fast_mode: z.boolean().optional(),
  real_time: z.boolean().optional(), // go back to the real clock
  weekly: z.boolean().optional(), // send the Sunday weekly summary now
});

/** Demo controls: run the same scheduler logic on a virtual clock for the demo family only. */
export const POST = handle(async (req: Request) => {
  const b = await jsonBody(req, Body);
  requireDemoKey(req, b.key);
  const familyId = await ensureDemoFamily();
  const family = await getFamily(familyId);
  const patch: Record<string, unknown> = {};
  if (b.fast_mode !== undefined) patch.fast_mode = b.fast_mode;

  if (b.real_time) patch.virtual_now = null;
  else if (b.time) {
    const today = istDate();
    const at = istToInstant(today, b.time);
    patch.virtual_now = new Date(at.getTime() + 5_000).toISOString();
    await ensureSchedule(familyId, today, 1);
    // Make the slot at this time fresh again so the demo is repeatable
    await db()
      .from("dose_events")
      .update({ status: "pending", notified_at: null, snooze_until: null, responded_at: null, response_source: null, caregiver_alerted_at: null })
      .eq("family_id", familyId)
      .eq("scheduled_at", at.toISOString());
    await db().from("alerts").delete().eq("family_id", familyId).in("dedupe_key", [`missed:${at.toISOString()}`, `nottaken:${at.toISOString()}`]);
  } else if (b.advance_minutes) {
    const base = family.virtual_now ? new Date(family.virtual_now) : new Date();
    patch.virtual_now = new Date(base.getTime() + b.advance_minutes * 60_000).toISOString();
  }
  if (Object.keys(patch).length) await db().from("families").update(patch).eq("id", familyId);
  if (b.weekly) {
    await db().from("alerts").delete().eq("family_id", familyId).eq("kind", "weekly_summary");
    const r = await runDaily({ familyId, forceWeekly: true });
    return Response.json({ virtual_now: family.virtual_now, fast_mode: family.fast_mode, report: { reminders: 0, missed: 0, alerts: r.alerts } });
  }
  const report = (b.time || b.advance_minutes) && !b.real_time ? await runTick({ familyId }) : null;
  const after = await getFamily(familyId);
  return Response.json({ virtual_now: after.virtual_now, fast_mode: after.fast_mode, report });
});
