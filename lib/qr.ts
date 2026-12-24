// Deterministic: text decoded from a QR / 2D code on a medicine pack → expiry + batch.
// Handles GS1 element strings (with or without parentheses), URLs with query params,
// and free text containing an "EXP" label. Unknown formats → nothing (never a guess).
import { endOfMonth, isValidDay, makeDate, istDate, type DateStr } from "./ist";
import { parseExpiry } from "./expiry";

export interface QrInfo {
  expiry: { date: DateStr; year: number; month: number; day: number | null } | null;
  batch: string | null;
  format: "gs1" | "url" | "text" | "unknown";
}

const GS = "\u001d"; // GS1 field separator

/** GS1 date YYMMDD; DD = 00 means "end of month". */
function gs1Date(yymmdd: string, today: DateStr) {
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  const year = 2000 + yy;
  const cy = Number(today.slice(0, 4));
  if (mm < 1 || mm > 12 || year < cy - 5 || year > cy + 10) return null;
  if (dd === 0) return { date: endOfMonth(year, mm), year, month: mm, day: null };
  if (!isValidDay(year, mm, dd)) return null;
  return { date: makeDate(year, mm, dd), year, month: mm, day: dd };
}

function fromGs1(raw: string, today: DateStr): QrInfo | null {
  // Bracketed form: (01)08901234567890(17)270331(10)AB123
  if (/\(\d{2,4}\)/.test(raw)) {
    const exp = raw.match(/\(17\)(\d{6})/);
    const batch = raw.match(/\(10\)([^(\u001d]{1,20})/);
    if (!exp && !batch) return null;
    return { expiry: exp ? gs1Date(exp[1], today) : null, batch: batch?.[1].trim() ?? null, format: "gs1" };
  }
  // Raw element string: ]d2 / ]Q3 prefix optional, 01 + 14-digit GTIN first, fields split by GS
  const s = raw.replace(/^\][A-Za-z]\d/, "");
  if (!/^01\d{14}/.test(s)) return null;
  let rest = s.slice(16);
  let expiry: QrInfo["expiry"] = null;
  let batch: string | null = null;
  for (let guard = 0; rest.length && guard < 10; guard++) {
    if (rest.startsWith(GS)) rest = rest.slice(1);
    const ai = rest.slice(0, 2);
    if (ai === "17" || ai === "11" || ai === "15") {
      if (ai === "17") expiry = gs1Date(rest.slice(2, 8), today);
      rest = rest.slice(8);
    } else if (ai === "10" || ai === "21") {
      const end = rest.indexOf(GS);
      const val = end === -1 ? rest.slice(2) : rest.slice(2, end);
      if (ai === "10") batch = val.slice(0, 20);
      rest = end === -1 ? "" : rest.slice(end);
    } else break;
  }
  return { expiry, batch, format: "gs1" };
}

function fromUrl(raw: string, today: DateStr): QrInfo | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const p = url.searchParams;
  const get = (...keys: string[]) => {
    for (const [k, v] of p) if (keys.includes(k.toLowerCase().replace(/[^a-z]/g, ""))) return v;
    return null;
  };
  const expRaw = get("exp", "expiry", "expdate", "expirydate", "ed", "expiry_date", "useby");
  const batch = get("batch", "batchno", "bno", "lot", "lotno", "b");
  const parsed = expRaw ? parseExpiry(expRaw, today) : null;
  if (!parsed?.date && !batch) return { expiry: null, batch: null, format: "url" };
  return {
    expiry: parsed?.date && !parsed.ambiguous ? { date: parsed.date, year: parsed.year!, month: parsed.month!, day: parsed.day } : null,
    batch,
    format: "url",
  };
}

function fromText(raw: string, today: DateStr): QrInfo | null {
  const exp = raw.match(/(?:exp(?:iry)?\.?\s*(?:date)?|use\s*before|best\s*before)\s*[:\-]?\s*([^\n;|,]{3,20})/i);
  const batch = raw.match(/(?:b\.?\s*no\.?|batch(?:\s*no\.?)?|lot)\s*[:\-]?\s*([A-Z0-9\-\/]{2,20})/i);
  if (!exp && !batch) return null;
  const parsed = exp ? parseExpiry(exp[1], today) : null;
  return {
    expiry: parsed?.date && !parsed.ambiguous ? { date: parsed.date, year: parsed.year!, month: parsed.month!, day: parsed.day } : null,
    batch: batch?.[1] ?? null,
    format: "text",
  };
}

export function parseQrPayload(raw: string | null | undefined, today: DateStr = istDate()): QrInfo {
  if (!raw || !raw.trim()) return { expiry: null, batch: null, format: "unknown" };
  return fromGs1(raw, today) ?? fromUrl(raw, today) ?? fromText(raw, today) ?? { expiry: null, batch: null, format: "unknown" };
}
