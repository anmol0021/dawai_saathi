// Deterministic: confirmed medicines × slot times × days → dose events.
import { addDays, DateStr, istDate, istToInstant } from "./ist";
import type { Slot } from "./dosePattern";

export type SlotTimes = Partial<Record<Slot, string>>; // 'HH:MM' IST

export const DEFAULT_SLOT_TIMES: Record<Slot, string> = {
  morning: "08:00",
  afternoon: "14:00",
  evening: "18:00",
  night: "21:00",
};

export const SCHEDULE_DAYS = 3; // today + 2; the daily cron rolls this forward

export interface SchedulableMedicine {
  id: string;
  slots: Slot[];
  as_needed: boolean;
  start_date: DateStr;
  end_date: DateStr | null; // inclusive; null = ongoing
  /** first moment a dose may be scheduled (e.g. "from tonight"); null = whole start_date */
  start_at?: string | null;
}

/** When should a new medicine start? Chosen by the caregiver on the confirmation screen. */
export type StartChoice =
  | { mode: "next" } // from the next dose after now (default)
  | { mode: "tonight" } // today's night dose onwards
  | { mode: "tomorrow" } // tomorrow morning onwards
  | { mode: "date"; date: DateStr; slot: Slot | null }; // a chosen day, optionally from a chosen dose

/**
 * Turn a start choice into a start date (for the course length) and the first instant a dose may
 * fall on. "next" starts right now, so doses earlier today are never created (no false "missed"
 * alerts for a medicine that hadn't begun).
 */
export function resolveStart(choice: StartChoice | null | undefined, now: Date, times: SlotTimes | null | undefined): { start_date: DateStr; start_at: string } {
  const today = istDate(now);
  const c = choice ?? { mode: "next" };
  switch (c.mode) {
    case "tonight":
      return { start_date: today, start_at: istToInstant(today, slotTime("night", times)).toISOString() };
    case "tomorrow": {
      const d = addDays(today, 1);
      return { start_date: d, start_at: istToInstant(d, "00:00").toISOString() };
    }
    case "date":
      return { start_date: c.date, start_at: istToInstant(c.date, c.slot ? slotTime(c.slot, times) : "00:00").toISOString() };
    default:
      return { start_date: today, start_at: now.toISOString() };
  }
}

export interface DoseEventDraft {
  medicine_id: string;
  slot: Slot;
  scheduled_at: string; // ISO instant
}

/** End date (inclusive) for a course of N days: a 5-day course starting on the 1st ends on the 5th. */
export function courseEndDate(start: DateStr, durationDays: number | null): DateStr | null {
  if (!durationDays || durationDays < 1) return null;
  return addDays(start, durationDays - 1);
}

export function slotTime(slot: Slot, times: SlotTimes | null | undefined): string {
  return times?.[slot] || DEFAULT_SLOT_TIMES[slot];
}

/** Idempotent by design: the DB has unique(medicine_id, scheduled_at), so we upsert these. */
export function generateDoseEvents(
  medicines: SchedulableMedicine[],
  times: SlotTimes | null | undefined,
  fromDate: DateStr,
  days: number = SCHEDULE_DAYS,
): DoseEventDraft[] {
  const out: DoseEventDraft[] = [];
  for (const med of medicines) {
    if (med.as_needed || med.slots.length === 0) continue; // SOS: no reminders
    for (let i = 0; i < days; i++) {
      const day = addDays(fromDate, i);
      if (day < med.start_date) continue;
      if (med.end_date && day > med.end_date) break;
      for (const slot of med.slots) {
        const at = istToInstant(day, slotTime(slot, times));
        if (med.start_at && at.getTime() < new Date(med.start_at).getTime()) continue; // before the chosen start
        out.push({ medicine_id: med.id, slot, scheduled_at: at.toISOString() });
      }
    }
  }
  return out.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
}
