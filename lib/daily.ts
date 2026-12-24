import "server-only";
import { db } from "./supabase";
import { ensureSchedule, familyNow, type Family, type MedicineRow, type StockRow } from "./doses";
import { expiryStatus } from "./expiry";
import { istDate } from "./ist";
import { raiseAlert, medLabel } from "./notify";
import { t } from "./i18n";
import { matchMedicine } from "./catalog";
import { weeklySummary, weeklyText } from "./weekly";
import { parentOf } from "./doses";

/** Daily job: extend schedules, expiry warnings, "no valid strip" alerts. Safe to run repeatedly. */
export async function runDaily(opts: { familyId?: string; forceWeekly?: boolean } = {}) {
  let q = db().from("families").select("*");
  if (opts.familyId) q = q.eq("id", opts.familyId);
  const { data: families } = await q;
  const report = { families: 0, scheduled: 0, alerts: 0 };
  for (const f of (families ?? []) as Family[]) {
    report.families++;
    const today = istDate(familyNow(f));
    report.scheduled += await ensureSchedule(f.id, today);
    const alerts = await scanFamilyExpiry(f.id, today);
    report.alerts += alerts;
    // S5: Sunday weekly summary for caregivers (the daily cron runs ~07:00 IST)
    const weekday = new Date(`${today}T12:00:00+05:30`).getUTCDay();
    if (weekday === 0 || opts.forceWeekly) {
      const w = await weeklySummary(f.id, familyNow(f));
      const parent = await parentOf(f.id);
      if (w.total > 0 && (await raiseAlert(f.id, "weekly_summary", `weekly:${today}`, { hi: weeklyText("hi", parent?.display_name ?? "", w), en: weeklyText("en", parent?.display_name ?? "", w), taken: w.taken, total: w.total }, (lang) => ({ text: weeklyText(lang, parent?.display_name ?? "", w) }))))
        report.alerts++;
    }
  }
  return report;
}

export async function scanFamilyExpiry(familyId: string, today: string): Promise<number> {
  const [{ data: strips }, { data: meds }] = await Promise.all([
    db().from("stock_items").select("*").eq("family_id", familyId),
    db().from("medicines").select("*").eq("family_id", familyId).eq("active", true),
  ]);
  const medById = new Map(((meds ?? []) as MedicineRow[]).map((m) => [m.id, m]));
  const nameOf = (s: StockRow) => {
    const m = s.medicine_id ? medById.get(s.medicine_id) : null;
    return { name: m?.display_name ?? s.name_read ?? "?", name_hi: matchMedicine(m?.generic_name ?? m?.display_name ?? s.name_read)?.item.name_hi ?? null };
  };
  let n = 0;
  for (const s of (strips ?? []) as StockRow[]) {
    const { status, days_left } = expiryStatus(s.expiry_date, today);
    const med = nameOf(s);
    if (status === "soon") {
      if (
        await raiseAlert(familyId, "expiry_soon", `soon:${s.id}`, { stock_id: s.id, days_left, name: med.name }, (lang) => ({
          text: t(lang, "expiry_soon_alert", { med: medLabel(lang, med), days: days_left ?? 0 }),
          template: { name: "expiry_alert", params: [medLabel(lang, med), lang === "hi" ? `${days_left} दिन में एक्सपायर होगी` : `expires in ${days_left} days`] },
        }))
      )
        n++;
    } else if (status === "expired") {
      if (
        await raiseAlert(familyId, "expired", `expired:${s.id}`, { stock_id: s.id, name: med.name }, (lang) => ({
          text: t(lang, "expired_alert", { med: medLabel(lang, med) }),
          template: { name: "expiry_alert", params: [medLabel(lang, med), lang === "hi" ? "एक्सपायर हो चुकी है" : "has expired"] },
        }))
      )
        n++;
    }
  }
  // Scheduled medicines whose strips are all expired/unknown (only if at least one strip was added)
  for (const m of medById.values()) {
    if (m.as_needed) continue;
    const own = ((strips ?? []) as StockRow[]).filter((s) => s.medicine_id === m.id);
    if (own.length === 0) continue;
    const allBad = own.every((s) => ["expired", "unknown"].includes(expiryStatus(s.expiry_date, today).status));
    if (!allBad) continue;
    const med = { name: m.display_name, name_hi: matchMedicine(m.generic_name ?? m.display_name)?.item.name_hi ?? null };
    if (
      await raiseAlert(familyId, "no_valid_strip", `nostrip:${m.id}:${own.length}`, { medicine_id: m.id, name: m.display_name }, (lang) => ({
        text: t(lang, "no_valid_strip_alert", { med: medLabel(lang, med) }),
      }))
    )
      n++;
  }
  return n;
}
