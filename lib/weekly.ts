import "server-only";
import { db } from "./supabase";
import { addDays, istDate, istTime, type DateStr } from "./ist";
import { slotName, type Lang } from "./i18n";
import type { DoseRow } from "./doses";

export type CellStatus = "taken" | "missed" | "partial" | "pending";

export interface WeeklySummary {
  from: DateStr;
  to: DateStr;
  days: { date: DateStr; weekday: number; slots: { slot: string; time: string; status: CellStatus }[] }[];
  taken: number;
  total: number; // finished slot-doses only (pending/future excluded)
  missed: { date: DateStr; weekday: number; slot: string }[];
}

/** Last 7 IST days (including today) counted per slot instance: "8:00 on Tuesday" is one dose. */
export async function weeklySummary(familyId: string, now: Date): Promise<WeeklySummary> {
  const to = istDate(now);
  const from = addDays(to, -6);
  const { data } = await db()
    .from("dose_events")
    .select("scheduled_at, slot, status")
    .eq("family_id", familyId)
    .gte("scheduled_at", new Date(`${from}T00:00:00+05:30`).toISOString())
    .lte("scheduled_at", new Date(`${to}T23:59:59+05:30`).toISOString())
    .order("scheduled_at");
  const groups = new Map<string, { slot: string; statuses: string[] }>();
  for (const d of (data ?? []) as Pick<DoseRow, "scheduled_at" | "slot" | "status">[]) {
    const g = groups.get(d.scheduled_at) ?? { slot: d.slot, statuses: [] };
    g.statuses.push(d.status);
    groups.set(d.scheduled_at, g);
  }
  const days: WeeklySummary["days"] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(from, i);
    days.push({ date, weekday: new Date(`${date}T12:00:00+05:30`).getUTCDay(), slots: [] });
  }
  let taken = 0;
  let total = 0;
  const missed: WeeklySummary["missed"] = [];
  for (const [at, g] of groups) {
    const inst = new Date(at);
    const date = istDate(inst);
    const day = days.find((d) => d.date === date);
    if (!day) continue;
    let status: CellStatus;
    if (g.statuses.every((s) => s === "taken")) status = "taken";
    else if (g.statuses.some((s) => s === "pending" || s === "snoozed")) status = "pending";
    else if (g.statuses.some((s) => s === "taken")) status = "partial";
    else status = "missed";
    day.slots.push({ slot: g.slot, time: istTime(inst), status });
    if (status === "pending") continue;
    total++;
    if (status === "taken") taken++;
    else missed.push({ date, weekday: day.weekday, slot: g.slot });
  }
  return { from, to, days, taken, total, missed };
}

const WEEKDAYS: Record<Lang, string[]> = {
  hi: ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
};
export const weekdayName = (lang: Lang, d: number) => WEEKDAYS[lang][d];

/** Template sentence, e.g. "इस हफ्ते पापा जी ने 19/21 खुराक लीं। 2 छूटीं: मंगल रात, शुक्र सुबह।" */
export function weeklyText(lang: Lang, parentName: string, w: WeeklySummary): string {
  if (w.total === 0) return lang === "hi" ? "इस हफ्ते अभी कोई खुराक दर्ज नहीं।" : "No doses recorded this week yet.";
  const list = w.missed
    .slice(0, 6)
    .map((m) => `${weekdayName(lang, m.weekday)} ${slotName(lang, m.slot).toLowerCase()}`)
    .join(", ");
  const more = w.missed.length > 6 ? (lang === "hi" ? " …" : " …") : "";
  if (lang === "hi")
    return `इस हफ्ते ${parentName} जी ने ${w.taken}/${w.total} खुराक लीं।` + (w.missed.length ? ` ${w.missed.length} छूटीं: ${list}${more}।` : " कोई खुराक नहीं छूटी 👏");
  return `This week ${parentName} took ${w.taken}/${w.total} doses.` + (w.missed.length ? ` ${w.missed.length} missed: ${list}${more}.` : " None missed 👏");
}
