// Deterministic post-processing of a chemist bill read by the AI.
// Pharmacy bills in India usually print batch + expiry per item, which rescues cut strips.
import { expiryStatus, parseExpiry, type ExpiryStatus } from "./expiry";
import { matchMedicine } from "./catalog";
import type { BillResult } from "./schemas";

export const BILL_CONFIDENCE_MIN = 0.8;

export interface BillLine {
  name: string;
  generic: string | null;
  name_hi: string | null;
  batch: string | null;
  expiry_raw: string | null;
  expiry: { date: string; year: number; month: number; day: number | null } | null;
  status: ExpiryStatus;
  days_left: number | null;
  needs_check: boolean; // low confidence / ambiguous / unreadable date
  confidence: number;
}

export function processBill(ai: BillResult, today: string): BillLine[] {
  return ai.items.map((it) => {
    const p = it.expiry_raw ? parseExpiry(it.expiry_raw, today) : null;
    const expiry = p?.date && p.year && p.month ? { date: p.date, year: p.year, month: p.month, day: p.day } : null;
    const st = expiryStatus(expiry?.date ?? null, today);
    const m = matchMedicine(it.name);
    return {
      name: it.name,
      generic: m?.item.generic ?? null,
      name_hi: m?.item.name_hi ?? null,
      batch: it.batch,
      expiry_raw: it.expiry_raw,
      expiry,
      status: st.status,
      days_left: st.days_left,
      needs_check: !expiry || Boolean(p?.ambiguous) || it.confidence < BILL_CONFIDENCE_MIN,
      confidence: it.confidence,
    };
  });
}

/** Batch numbers as printed vary in spacing/case ("GX 24117", "gx24117"). */
export const normBatch = (b: string | null | undefined) => (b ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
