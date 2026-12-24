import { handle, requireMember } from "@/lib/auth";
import { familyNow, getFamily, parentOf, todayView } from "@/lib/doses";
import { db } from "@/lib/supabase";
import { addDays, istDate } from "@/lib/ist";
import { hasPush } from "@/lib/push";
import { weeklySummary, weeklyText } from "@/lib/weekly";
import { asLang } from "@/lib/i18n";

/** Caregiver: today's timeline, alerts, 7-day adherence, whether the parent can be reached. */
export const GET = handle(async (req: Request) => {
  const me = await requireMember(req, "caregiver");
  const family = await getFamily(me.family_id);
  const now = familyNow(family);
  const today = istDate(now);
  const weekStart = new Date(`${addDays(today, -6)}T00:00:00+05:30`).toISOString();
  const [view, parent, { data: week }, { data: alerts }] = await Promise.all([
    todayView(me.family_id),
    parentOf(me.family_id),
    db().from("dose_events").select("status, scheduled_at, slot").eq("family_id", me.family_id).gte("scheduled_at", weekStart).lte("scheduled_at", now.toISOString()),
    db().from("alerts").select("*").eq("family_id", me.family_id).order("created_at", { ascending: false }).limit(20),
  ]);
  const past = (week ?? []).filter((d) => d.status !== "pending");
  const taken = past.filter((d) => d.status === "taken").length;
  const missed = (week ?? []).filter((d) => d.status === "missed" || d.status === "not_taken");

  let wa_last: { status: string; created_at: string } | null = null;
  if (parent) {
    const { data } = await db()
      .from("wa_messages")
      .select("status, created_at")
      .eq("member_id", parent.id)
      .eq("direction", "out")
      .order("created_at", { ascending: false })
      .limit(1);
    wa_last = data?.[0] ?? null;
  }
  const weekly = await weeklySummary(me.family_id, now);
  return Response.json({
    ...view,
    weekly: { ...weekly, text: weeklyText(asLang(me.language), parent?.display_name ?? "", weekly) },
    family: { is_demo: family.is_demo, virtual_now: family.virtual_now, fast_mode: family.fast_mode, code: family.is_demo ? null : family.code },
    parent: parent ? { id: parent.id, name: parent.display_name, language: parent.language, slot_times: parent.slot_times, whatsapp_linked: Boolean(parent.whatsapp_number), push_enabled: await hasPush(parent.id) } : null,
    adherence: { taken, total: past.length, percent: past.length ? Math.round((taken / past.length) * 100) : null, missed: missed.map((d) => ({ slot: d.slot, scheduled_at: d.scheduled_at })) },
    alerts: alerts ?? [],
    wa_last,
  });
});
