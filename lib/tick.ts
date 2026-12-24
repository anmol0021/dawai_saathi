import "server-only";
import { db } from "./supabase";
import { familyNow, getFamily, missedWindowMs, parentOf, todayView, type DoseRow, type Family } from "./doses";
import { missedAlertBuilder, raiseAlert, sendReminder } from "./notify";

const REMIND_LOOKBACK_MS = 3 * 3600_000; // don't send reminders for doses older than 3 h
const ALERT_LOOKBACK_MS = 6 * 3600_000; // older misses are recorded silently (no alert spam)

const effectiveAt = (d: Pick<DoseRow, "scheduled_at" | "snooze_until">) => new Date(d.snooze_until ?? d.scheduled_at).getTime();

/**
 * One scheduler pass. Idempotent: every state change is a conditional update
 * ("claim"), so two overlapping calls never send the same reminder twice.
 * Real families run on real time; a demo family can be ticked with its virtual clock.
 */
export async function runTick(opts: { familyId?: string } = {}) {
  let families: Family[];
  if (opts.familyId) families = [await getFamily(opts.familyId)];
  else {
    const { data } = await db().from("families").select("*").is("virtual_now", null);
    families = (data ?? []) as Family[];
  }
  const report = { families: families.length, reminders: 0, missed: 0, alerts: 0 };

  for (const family of families) {
    const now = familyNow(family);
    const nowMs = now.getTime();

    // 1) Due reminders
    const { data: due } = await db()
      .from("dose_events")
      .select("*")
      .eq("family_id", family.id)
      .eq("status", "pending")
      .is("notified_at", null)
      .lte("scheduled_at", now.toISOString())
      .gte("scheduled_at", new Date(nowMs - REMIND_LOOKBACK_MS - 3600_000).toISOString());
    const dueIds = ((due ?? []) as DoseRow[]).filter((d) => effectiveAt(d) <= nowMs && nowMs - effectiveAt(d) <= REMIND_LOOKBACK_MS).map((d) => d.id);
    if (dueIds.length) {
      const { data: claimed } = await db()
        .from("dose_events")
        .update({ notified_at: new Date().toISOString() })
        .in("id", dueIds)
        .is("notified_at", null)
        .select("id, scheduled_at");
      if (claimed?.length) {
        const parent = await parentOf(family.id);
        const view = await todayView(family.id);
        const claimedIds = new Set(claimed.map((c) => c.id));
        for (const slot of view.slots) {
          const meds = slot.meds.filter((m) => claimedIds.has(m.dose_id));
          if (!meds.length || !parent) continue;
          const res = await sendReminder(parent, slot, meds);
          if (res.wa === "free_form" || res.wa === "template")
            await db().from("dose_events").update({ wa_notified_at: new Date().toISOString() }).in("id", meds.map((m) => m.dose_id));
          report.reminders++;
        }
      }
    }

    // 2) Missed doses
    const window = missedWindowMs(family);
    const { data: late } = await db()
      .from("dose_events")
      .select("*, medicine:medicines(display_name, generic_name, strength)")
      .eq("family_id", family.id)
      .eq("status", "pending")
      .lte("scheduled_at", new Date(nowMs - window).toISOString());
    const lateRows = ((late ?? []) as (DoseRow & { medicine: { display_name: string; generic_name: string | null; strength: string | null } })[]).filter(
      (d) => effectiveAt(d) + window <= nowMs,
    );
    if (lateRows.length) {
      const { data: claimed } = await db()
        .from("dose_events")
        .update({ status: "missed", caregiver_alerted_at: new Date().toISOString() })
        .in("id", lateRows.map((d) => d.id))
        .eq("status", "pending")
        .select("id");
      const claimedIds = new Set((claimed ?? []).map((c) => c.id));
      report.missed += claimedIds.size;
      const groups = new Map<string, typeof lateRows>();
      for (const d of lateRows) {
        if (!claimedIds.has(d.id) || nowMs - effectiveAt(d) > ALERT_LOOKBACK_MS) continue;
        groups.set(d.scheduled_at, [...(groups.get(d.scheduled_at) ?? []), d]);
      }
      if (groups.size) {
        const parent = await parentOf(family.id);
        const { matchMedicine } = await import("./catalog");
        for (const [scheduledAt, rows] of groups) {
          const meds = rows.map((r) => ({
            name: r.medicine.display_name,
            name_hi: matchMedicine(r.medicine.generic_name ?? r.medicine.display_name)?.item.name_hi ?? null,
            strength: r.medicine.strength,
          }));
          const sent = await raiseAlert(
            family.id,
            "missed_dose",
            `missed:${scheduledAt}`,
            { scheduled_at: scheduledAt, slot: rows[0].slot, medicines: meds.map((m) => m.name) },
            missedAlertBuilder(parent?.display_name ?? "", { slot: rows[0].slot, scheduled_at: scheduledAt }, meds),
          );
          if (sent) report.alerts++;
        }
      }
    }
  }
  return report;
}
