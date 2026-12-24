// Picks the pre-written, sourced warning for a strip. Never AI-generated.
import risk from "@/data/riskTable.json";
import type { ExpiryStatus } from "./expiry";

export type Lang = "hi" | "en";

export interface RiskMessage {
  text: string;
  source_title: string | null;
  source_url: string | null;
  ask_professional: string;
}

interface Category {
  id: string;
  match_generic_classes: string[];
  match_forms: string[];
  expired: Record<Lang, string>;
  source_title: string;
  source_url: string;
}

const pick = (o: Record<string, string>, lang: Lang) => o[lang] ?? o.en;

export function riskMessage(opts: {
  status: ExpiryStatus;
  daysLeft: number | null;
  form?: string | null;
  medClass?: string | null;
  lang: Lang;
}): RiskMessage | null {
  const { status, daysLeft, lang } = opts;
  const ask = pick(risk.always_append, lang);
  if (status === "ok") return null;
  if (status === "unknown") return { text: pick(risk.default_unknown, lang), source_title: null, source_url: null, ask_professional: ask };
  if (status === "soon") {
    const t = daysLeft === 0 ? pick(risk.last_day, lang) : pick(risk.soon, lang).replace("{days}", String(daysLeft));
    return { text: t, source_title: null, source_url: null, ask_professional: ask };
  }
  // expired: only categories whose source has been filled in are eligible
  const cats = (risk.categories as Category[]).filter((c) => c.source_url);
  const cat =
    cats.find((c) => opts.medClass && c.match_generic_classes.includes(opts.medClass)) ??
    cats.find((c) => c.match_forms.includes(opts.form ?? "tablet"));
  if (!cat) return { text: pick(risk.default_unknown, lang), source_title: null, source_url: null, ask_professional: ask };
  return { text: pick(cat.expired, lang), source_title: cat.source_title, source_url: cat.source_url, ask_professional: ask };
}
