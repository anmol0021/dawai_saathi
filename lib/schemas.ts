// zod schemas for every AI response. The same schema is sent to Gemini as the
// JSON response schema AND used to validate what comes back.
import { z } from "zod";

const conf = z.number().min(0).max(1);
const box = z.array(z.number()).length(4).nullable(); // [ymin, xmin, ymax, xmax] 0-1000
const nstr = z.string().nullable();

export const FORMS = ["tablet", "capsule", "syrup", "drops", "inhaler", "injection", "cream", "other"] as const;

export const MedicineLine = z.object({
  name_as_written: z.string(),
  strength: nstr,
  form: z.enum(FORMS).nullable(),
  quantity_per_dose: nstr,
  dose_pattern_raw: nstr,
  food_relation_raw: nstr,
  duration_raw: nstr,
  crossed_out: z.boolean(),
  confidence: conf,
  box_2d: box,
});
export type MedicineLine = z.infer<typeof MedicineLine>;

export const PrescriptionResult = z.object({
  readable: z.boolean(),
  reason: nstr,
  medicines: z.array(MedicineLine),
});
export type PrescriptionResult = z.infer<typeof PrescriptionResult>;

export const StripResult = z.object({
  readable: z.boolean(),
  multiple_items: z.boolean(),
  name_read: nstr,
  strength: nstr,
  form: z.enum(FORMS).nullable(),
  batch: nstr,
  expiry_raw: nstr,
  mfg_raw: nstr,
  shelf_life_raw: nstr,
  expiry_confidence: conf,
  name_confidence: conf,
  expiry_box_2d: box,
  date_area_cut_off: z.boolean(),
});
export type StripResult = z.infer<typeof StripResult>;

export const VoiceIntent = z.object({
  transcript: z.string(),
  intent: z.enum(["taken", "later", "not_taken", "unclear"]),
  confidence: conf,
});
export type VoiceIntent = z.infer<typeof VoiceIntent>;

export const SpokenDate = z.object({
  transcript: z.string(),
  month: z.number().int().min(1).max(12).nullable(),
  year: z.number().int().min(2000).max(2100).nullable(),
  day: z.number().int().min(1).max(31).nullable(),
  confidence: conf,
});
export type SpokenDate = z.infer<typeof SpokenDate>;

export const BillItem = z.object({
  name: z.string(),
  batch: nstr,
  expiry_raw: nstr,
  quantity: nstr,
  confidence: conf,
  box_2d: box,
});
export const BillResult = z.object({
  // what the photo actually shows, so a wrong upload gets a helpful pointer instead of a dead end
  document_type: z.enum(["pharmacy_bill", "prescription", "medicine_pack", "other"]),
  items: z.array(BillItem),
});
export type BillResult = z.infer<typeof BillResult>;

// Second look: for each unverified line, pick ONE real candidate brand (or null) by re-reading the handwriting.
export const NameRecheck = z.object({
  answers: z.array(z.object({ line: z.number().int(), choice: nstr, confidence: conf })),
});
export type NameRecheck = z.infer<typeof NameRecheck>;
