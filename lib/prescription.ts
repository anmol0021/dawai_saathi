import "server-only";
import { parseDosePattern } from "./dosePattern";
import { matchMedicine } from "./catalog";
import type { MedicineLine, PrescriptionResult } from "./schemas";

export const LINE_CONFIDENCE_MIN = 0.75;

export interface ProcessedLine {
  name_as_written: string;
  display_name: string;
  generic_name: string | null;
  name_hi: string | null;
  strength: string | null;
  form: string;
  quantity_per_dose: string | null;
  slots: string[];
  as_needed: boolean;
  food_relation: string;
  duration_days: number | null;
  ai_confidence: number;
  bbox: number[] | null;
  needs_confirmation: boolean;
  reasons: string[];
  /** found in the real-brand list (≈180k Indian brands) */
  verified?: { display: string; composition: string | null; active: boolean; partial: boolean } | null;
  /** not found: AI re-read the handwriting and picked this real candidate (needs a human tap) */
  suggestion?: { display: string; composition: string | null; confidence: number } | null;
  /** not found: real brands spelled similarly (for the human to pick from) */
  candidates?: { display: string; composition: string | null }[];
  raw: Pick<MedicineLine, "dose_pattern_raw" | "food_relation_raw" | "duration_raw">;
}

/** Deterministic post-processing of what the AI transcribed. */
export function processPrescription(ai: PrescriptionResult): ProcessedLine[] {
  return ai.medicines.map((l) => {
    const dose = parseDosePattern(l);
    const match = matchMedicine(l.name_as_written);
    const reasons = [...dose.reasons];
    if (l.confidence < LINE_CONFIDENCE_MIN) reasons.push("low_confidence");
    if (!match) reasons.push("name_unverified");
    if (l.crossed_out) reasons.push("crossed_out");
    const form = l.form ?? (match?.item.form as string | undefined) ?? "tablet";
    return {
      name_as_written: l.name_as_written,
      display_name: l.name_as_written.replace(/^\s*(tab|cap|syp|syr|inj)\.?\s+/i, "").trim(),
      generic_name: match?.item.generic ?? null,
      name_hi: match?.item.name_hi ?? null,
      strength: l.strength,
      form,
      quantity_per_dose: dose.quantity ?? l.quantity_per_dose,
      slots: dose.slots,
      as_needed: dose.as_needed,
      food_relation: dose.food_relation,
      duration_days: dose.duration_days,
      ai_confidence: l.confidence,
      bbox: l.box_2d,
      needs_confirmation: dose.needs_confirmation || reasons.some((r) => ["low_confidence", "name_unverified", "crossed_out"].includes(r)),
      reasons,
      raw: { dose_pattern_raw: l.dose_pattern_raw, food_relation_raw: l.food_relation_raw, duration_raw: l.duration_raw },
    };
  });
}
