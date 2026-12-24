import "server-only";
import { expiryFromMfg, expiryStatus, ExpiryStatus, isAfterMfg, parseExpiry, ParsedDate } from "./expiry";
import { matchMedicine } from "./catalog";
import { riskMessage, RiskMessage } from "./risk";
import { expiryUntilText, Key, Lang, t } from "./i18n";
import type { StripResult } from "./schemas";
import type { AiResult } from "./gemini";

export const EXPIRY_CONFIDENCE_MIN = 0.8;

export type FallbackReason =
  | "ai_unavailable"
  | "photo_unclear"
  | "multiple_items"
  | "date_cut"
  | "date_unclear"
  | "ambiguous"
  | "low_confidence"
  | "mfg_after_expiry";

const FALLBACK_MESSAGE: Record<FallbackReason, Key> = {
  ai_unavailable: "ai_busy",
  photo_unclear: "photo_unclear",
  multiple_items: "multiple_items",
  date_cut: "date_cut",
  date_unclear: "date_unclear",
  ambiguous: "date_unclear",
  low_confidence: "date_unclear",
  mfg_after_expiry: "date_unclear",
};

export interface StripDecision {
  ai: StripResult | null;
  parsed: ParsedDate | null; // best reading (may be a suggestion when fallback_required)
  computed_from_mfg: boolean;
  fallback_required: boolean;
  fallback_reason: FallbackReason | null;
  status: ExpiryStatus;
  days_left: number | null;
  match: { generic: string; name_hi: string; form: string; class: string } | null;
  message: string; // short explanation for the screen
  speech: string; // sentence to speak (check-a-strip)
  until_text: string | null;
  risk: RiskMessage | null;
}

/** Deterministic decision after the AI read a strip. The AI never decides validity. */
export function decideStrip(ai: AiResult<StripResult>, lang: Lang, today: string): StripDecision {
  const base = (reason: FallbackReason, parsed: ParsedDate | null = null, data: StripResult | null = ai.data, fromMfg = false): StripDecision => ({
    ai: data,
    parsed,
    computed_from_mfg: fromMfg,
    fallback_required: true,
    fallback_reason: reason,
    status: "unknown",
    days_left: null,
    match: matchOf(data),
    message: t(lang, FALLBACK_MESSAGE[reason]),
    speech: t(lang, "check_result_unknown"),
    until_text: null,
    risk: riskMessage({ status: "unknown", daysLeft: null, lang }),
  });

  if (!ai.ok || !ai.data) return base("ai_unavailable", null, null);
  const d = ai.data;
  if (!d.readable) return base("photo_unclear");
  if (d.multiple_items) return base("multiple_items");

  let parsed: ParsedDate | null = null;
  let fromMfg = false;
  if (d.expiry_raw) parsed = parseExpiry(d.expiry_raw, today);
  if ((!parsed || !parsed.date) && d.mfg_raw && d.shelf_life_raw) {
    parsed = expiryFromMfg(d.mfg_raw, d.shelf_life_raw, today);
    fromMfg = Boolean(parsed.date);
  }
  if (!parsed || !parsed.date) return base(d.date_area_cut_off ? "date_cut" : "date_unclear", parsed);
  if (parsed.ambiguous) return base("ambiguous", parsed);
  if (!fromMfg && d.expiry_confidence < EXPIRY_CONFIDENCE_MIN) return base("low_confidence", parsed);
  const mfg = d.mfg_raw ? parseExpiry(d.mfg_raw, today) : null;
  if (mfg?.date && !isAfterMfg(parsed.date, mfg.date)) return base("mfg_after_expiry", parsed);

  const { status, days_left } = expiryStatus(parsed.date, today);
  const match = matchOf(d);
  const until = expiryUntilText(lang, parsed.date, parsed.day === null);
  const speech =
    status === "expired"
      ? t(lang, "check_result_expired")
      : status === "soon"
        ? days_left === 0
          ? t(lang, "check_result_last_day")
          : t(lang, "check_result_soon", { days: days_left ?? 0 })
        : t(lang, "check_result_ok", { until });
  return {
    ai: d,
    parsed,
    computed_from_mfg: fromMfg,
    fallback_required: false,
    fallback_reason: null,
    status,
    days_left,
    match,
    message: `${t(lang, "we_read")}: ${d.expiry_raw ?? `${d.mfg_raw} + ${d.shelf_life_raw}`} → ${until}`,
    speech,
    until_text: until,
    risk: riskMessage({ status, daysLeft: days_left, form: d.form ?? match?.form, medClass: match?.class, lang }),
  };
}

function matchOf(d: StripResult | null) {
  const m = matchMedicine(d?.name_read);
  return m ? { generic: m.item.generic, name_hi: m.item.name_hi, form: m.item.form, class: m.item.class } : null;
}
