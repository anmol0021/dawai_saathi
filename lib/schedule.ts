// Deterministic: confirmed medicines × slot times × days → dose events.
import { addDays, DateStr, istToInstant } from "./ist";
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
        out.push({
          medicine_id: med.id,
          slot,
          scheduled_at: istToInstant(day, slotTime(slot, times)).toISOString(),
        });
      }
    }
  }
  return out.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
}
