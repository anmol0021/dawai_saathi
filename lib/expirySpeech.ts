// The sentence we speak/show for an expiry result. Pure (used on server and phone).
import type { ExpiryStatus } from "./expiry";
import { expiryUntilText, t, type Lang } from "./i18n";

export function riskStatusSpeech(lang: Lang, status: ExpiryStatus, daysLeft: number | null, date: string | null, monthPrecision: boolean): string {
  if (status === "expired") return t(lang, "check_result_expired");
  if (status === "soon") return daysLeft === 0 ? t(lang, "check_result_last_day") : t(lang, "check_result_soon", { days: daysLeft ?? 0 });
  if (status === "ok" && date) return t(lang, "check_result_ok", { until: expiryUntilText(lang, date, monthPrecision) });
  return t(lang, "check_result_unknown");
}
