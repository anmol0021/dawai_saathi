// Deterministic: turns what the doctor wrote (as transcribed by the AI) into
// reminder slots. The AI never decides slots — this table does.
import { normalise } from "./text";

export type Slot = "morning" | "afternoon" | "evening" | "night";
export type FoodRelation = "before" | "after" | "with" | "any";

export const SLOT_ORDER: Slot[] = ["morning", "afternoon", "evening", "night"];

export interface DoseInput {
  dose_pattern_raw?: string | null;
  food_relation_raw?: string | null;
  duration_raw?: string | null;
  quantity_per_dose?: string | null;
}

export interface DoseResult {
  slots: Slot[];
  as_needed: boolean;
  food_relation: FoodRelation;
  duration_days: number | null; // null = ongoing / not written
  quantity: string | null; // e.g. "1", "1/2", "5 ml"
  needs_confirmation: boolean;
  reasons: string[]; // machine-readable reasons for the confirmation badge
}

const QTY = "(\\d+(?:\\.\\d+)?(?:\\/\\d+)?)";
const SEP = "\\s*[-+x×*]\\s*";
const NUMERIC_4 = new RegExp(`(?<![\\d/])${QTY}${SEP}${QTY}${SEP}${QTY}${SEP}${QTY}(?![\\d/])`);
const NUMERIC_3 = new RegExp(`(?<![\\d/])${QTY}${SEP}${QTY}${SEP}${QTY}(?![\\d/])`);

const qtyValue = (q: string) => {
  if (q.includes("/")) {
    const [a, b] = q.split("/").map(Number);
    return b ? a / b : 0;
  }
  return Number(q);
};

// Each rule: regex over the normalised text (Latin uses word boundaries; Hindi uses plain includes).
type Rule = { re: RegExp; slots?: Slot[]; asNeeded?: boolean };
const FREQUENCY_RULES: Rule[] = [
  { re: /\b(sos|prn)\b|as needed|as required|when required|if needed|जरूरत|आवश्यकता/, asNeeded: true },
  { re: /\b(qid|qds)\b|four times|4 times|चार बार/, slots: ["morning", "afternoon", "evening", "night"] },
  { re: /\b(tds|tid)\b|thrice|three times|3 times|तीन बार/, slots: ["morning", "afternoon", "night"] },
  { re: /\b(bd|bid)\b|twice|two times|2 times|दो बार/, slots: ["morning", "night"] },
  { re: /\b(hs|qhs)\b|bed ?time|at night|सोते समय|सोने से पहले|रात को/, slots: ["night"] },
  { re: /\b(od|qd|qam|om)\b|once (a )?daily|once a day|daily once|in the morning|एक बार|सुबह|रोज|\bdaily\b/, slots: ["morning"] },
];

const FOOD_RULES: { re: RegExp; value: FoodRelation }[] = [
  { re: /\b(ac)\b|before (food|meals?|breakfast|lunch|dinner)|empty stomach|खाने से पहले|भोजन से पहले|खाली पेट/, value: "before" },
  { re: /\b(pc)\b|after (food|meals?|breakfast|lunch|dinner)|खाने के बाद|भोजन के बाद/, value: "after" },
  { re: /with (food|meals?|milk)|खाने के साथ|भोजन के साथ/, value: "with" },
];

/** Parse "x 5 days", "1 week", "1/52", "5 दिन" → days. null if absent/ongoing. */
export function parseDurationDays(raw?: string | null): number | null {
  if (!raw) return null;
  const s = normalise(raw);
  if (/continue|ongoing|life ?long|long term|regular|लगातार|हमेशा/.test(s)) return null;
  let m = s.match(/(\d+)\s*\/\s*(7|52|12)\b/); // clinical shorthand: 5/7 days, 2/52 weeks, 1/12 months
  if (m) return Number(m[1]) * ({ "7": 1, "52": 7, "12": 30 } as Record<string, number>)[m[2]];
  m = s.match(/(\d+)\s*(days?|d\b|दिन)/);
  if (m) return Number(m[1]);
  m = s.match(/(\d+)\s*(weeks?|wks?|w\b|हफ्ते|हफ्ता|सप्ताह)/);
  if (m) return Number(m[1]) * 7;
  m = s.match(/(\d+)\s*(months?|mths?|महीने|महीना|माह)/);
  if (m) return Number(m[1]) * 30;
  if (/\b(a|one) week\b|एक हफ्ता|एक सप्ताह/.test(s)) return 7;
  if (/\b(a|one) month\b|एक महीना/.test(s)) return 30;
  return null;
}

export function parseFoodRelation(...texts: (string | null | undefined)[]): FoodRelation {
  const s = normalise(texts.filter(Boolean).join(" "));
  for (const r of FOOD_RULES) if (r.re.test(s)) return r.value;
  return "any";
}

/** True if a string is a dosing pattern ("1-0-1", "BD", "SOS"…), not an amount ("1", "1/2", "5 ml"). */
export function looksLikePattern(x: string | null | undefined): boolean {
  if (!x) return false;
  const s = normalise(x);
  return NUMERIC_3.test(s) || FREQUENCY_RULES.some((r) => r.re.test(s));
}

export function parseDosePattern(input: DoseInput): DoseResult {
  const reasons: string[] = [];
  // The AI sometimes puts the pattern into the quantity field (or both): repair that deterministically.
  const qtyIsPattern = looksLikePattern(input.quantity_per_dose);
  const patternText = input.dose_pattern_raw || (qtyIsPattern ? input.quantity_per_dose : null);
  const raw = normalise(patternText ?? "");
  let slots: Slot[] = [];
  let asNeeded = false;
  let quantity = input.quantity_per_dose && !qtyIsPattern ? normalise(input.quantity_per_dose) : null;

  const m4 = raw.match(NUMERIC_4);
  const m3 = m4 ? null : raw.match(NUMERIC_3);
  if (m4 || m3) {
    const parts = (m4 ?? m3)!.slice(1, m4 ? 5 : 4);
    const slotNames: Slot[] = m4 ? ["morning", "afternoon", "evening", "night"] : ["morning", "afternoon", "night"];
    const nonZero = parts.map((p, i) => ({ p, slot: slotNames[i] })).filter((x) => qtyValue(x.p) > 0);
    slots = nonZero.map((x) => x.slot);
    const distinct = [...new Set(nonZero.map((x) => x.p))];
    if (!quantity && distinct.length === 1) quantity = distinct[0];
    if (distinct.length > 1) reasons.push("different_quantity_per_slot");
    if (slots.length === 0) reasons.push("all_zero_pattern");
  } else if (raw) {
    const rule = FREQUENCY_RULES.find((r) => r.re.test(raw));
    if (rule?.asNeeded) asNeeded = true;
    else if (rule?.slots) {
      slots = rule.slots;
      if (rule.slots.length === 1 && rule.slots[0] === "morning") reasons.push("once_daily_default_morning");
    }
  }

  if (!asNeeded && slots.length === 0) reasons.push(raw ? "pattern_unrecognised" : "pattern_missing");

  const duration_days = parseDurationDays(input.duration_raw);
  if (!asNeeded && duration_days === null) reasons.push("duration_missing");

  return {
    slots: SLOT_ORDER.filter((s) => slots.includes(s)),
    as_needed: asNeeded,
    food_relation: parseFoodRelation(input.food_relation_raw, patternText),
    duration_days,
    quantity,
    // duration_missing alone is informational (default = ongoing); the rest need a human.
    needs_confirmation: reasons.some((r) => r !== "duration_missing"),
    reasons,
  };
}
