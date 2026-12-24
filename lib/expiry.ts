// Deterministic: raw printed/typed/spoken expiry text → a calendar date + status.
// The AI only copies the characters; every interpretation happens here.
import { DateStr, daysBetween, endOfMonth, isValidDay, istDate, makeDate } from "./ist";
import { normalise } from "./text";

export type ExpiryStatus = "ok" | "soon" | "expired" | "unknown";
export const SOON_DAYS = 30;

export interface ParsedDate {
  date: DateStr | null; // normalised expiry (end of month when only month/year known)
  year: number | null;
  month: number | null;
  day: number | null; // null = month precision
  ambiguous: boolean; // two plausible readings → must ask a human
  confidence: number; // parser's own confidence 0..1
  reason?: string; // why date is null / flagged
  alternatives?: { year: number; month: number }[];
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
  // Hindi (nukta already stripped by normalise)
  जनवरी: 1, फरवरी: 2, मार्च: 3, अप्रैल: 4, अप्रेल: 4, मई: 5, जून: 6, जुलाई: 7, अगस्त: 8,
  सितंबर: 9, सितम्बर: 9, अक्टूबर: 10, अक्तूबर: 10, नवंबर: 11, नवम्बर: 11, दिसंबर: 12, दिसम्बर: 12,
};
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

// Labels printed before the date. Removed before matching.
const LABELS = /\b(exp(iry|ires|\.)?(\s*date)?|use\s*(before|by)|best\s*before|bb)\b\.?:?|समाप्ति|एक्सपायरी/g;

function yearRange(today: DateStr) {
  const cy = Number(today.slice(0, 4));
  return { min: cy - 5, max: cy + 10 };
}

const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

function result(year: number, month: number, day: number | null, confidence: number, extra: Partial<ParsedDate> = {}): ParsedDate {
  const date = day ? makeDate(year, month, day) : endOfMonth(year, month);
  return { date, year, month, day, ambiguous: false, confidence, ...extra };
}

const fail = (reason: string): ParsedDate => ({
  date: null, year: null, month: null, day: null, ambiguous: false, confidence: 0, reason,
});

/**
 * Parse an expiry date as printed on Indian medicine packs.
 * Month-only dates resolve to the LAST day of the month (03/2027 → 2027-03-31).
 */
export function parseExpiry(raw: string | null | undefined, today: DateStr = istDate()): ParsedDate {
  if (!raw || !raw.trim()) return fail("empty");
  const { min, max } = yearRange(today);
  const inRange = (y: number) => y >= min && y <= max;
  const s = normalise(raw).replace(LABELS, " ").replace(/\s+/g, " ").trim();

  // 0) ISO YYYY-MM-DD
  let m = s.match(/(?<!\d)(20\d{2})\s*[./\-]\s*(\d{1,2})\s*[./\-]\s*(\d{1,2})(?!\d)/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (isValidDay(y, mo, d) && inRange(y)) return result(y, mo, d, 0.9);
  }

  // 1) DD/MM/YYYY or DD/MM/YY (Indian order)
  m = s.match(/(?<!\d)(\d{1,2})\s*[./\-]\s*(\d{1,2})\s*[./\-]\s*(\d{4}|\d{2})(?!\d)/);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), fullYear(Number(m[3]))];
    if (!isValidDay(y, mo, d)) return fail("invalid_day_month");
    if (!inRange(y)) return fail("year_out_of_range");
    return result(y, mo, d, 0.95);
  }

  // 2) Month name + year: "MAR 2027", "MAR-27", "MAR27", "MAR'27", "मार्च 2027"; also optional leading day "15 MAR 2027"
  m = s.match(new RegExp(`(?:(\\d{1,2})\\s*[./\\- ]?\\s*)?(${MONTH_ALT})\\.?\\s*[./\\-' ,]?\\s*(\\d{4}|\\d{2})(?!\\d)`));
  if (m) {
    const mo = MONTHS[m[2]];
    const y = fullYear(Number(m[3]));
    if (!inRange(y)) return fail("year_out_of_range");
    const d = m[1] ? Number(m[1]) : null;
    if (d && isValidDay(y, mo, d)) return result(y, mo, d, 0.95);
    return result(y, mo, null, 0.95);
  }

  // 3) YYYY-MM (ISO-ish)
  m = s.match(/(?<!\d)(20\d{2})\s*[./\-]\s*(\d{1,2})(?!\d)/);
  if (m) {
    const [y, mo] = [Number(m[1]), Number(m[2])];
    if (mo >= 1 && mo <= 12 && inRange(y)) return result(y, mo, null, 0.85);
  }

  // 4) MM/YYYY
  m = s.match(/(?<!\d)(\d{1,2})\s*[./\- ]\s*(\d{4})(?!\d)/);
  if (m) {
    const [mo, y] = [Number(m[1]), Number(m[2])];
    if (mo < 1 || mo > 12) return fail("invalid_month");
    if (!inRange(y)) return fail("year_out_of_range");
    return result(y, mo, null, 0.95);
  }

  // 5) Two 2-digit numbers: MM/YY is the Indian convention, but YY/MM is possible.
  m = s.match(/(?<!\d)(\d{1,2})\s*[./\- ]\s*(\d{2})(?!\d)/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const readings: { year: number; month: number }[] = [];
    if (a >= 1 && a <= 12 && inRange(2000 + b)) readings.push({ year: 2000 + b, month: a }); // MM/YY
    if (b >= 1 && b <= 12 && inRange(2000 + a) && a !== b) readings.push({ year: 2000 + a, month: b }); // YY/MM
    if (readings.length === 0) return fail("no_plausible_reading");
    const first = readings[0];
    if (readings.length > 1)
      return result(first.year, first.month, null, 0.5, { ambiguous: true, alternatives: readings, reason: "mm_yy_or_yy_mm" });
    return result(first.year, first.month, null, 0.9);
  }

  // 6) MMYY / MMYYYY glued digits (e.g. "0327", "032027") — common on embossed foil
  m = s.match(/(?<!\d)(\d{2})(\d{2}|\d{4})(?!\d)/);
  if (m) {
    const [mo, y] = [Number(m[1]), fullYear(Number(m[2]))];
    if (mo >= 1 && mo <= 12 && inRange(y)) return result(y, mo, null, 0.6, { ambiguous: true, reason: "glued_digits" });
  }

  return fail("unrecognised");
}

/** Parse "24 months", "2 years", "36 M" → months. */
export function parseShelfLifeMonths(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = normalise(raw);
  let m = s.match(/(\d{1,3})\s*(months?|mths?|m\b|महीने)/);
  if (m) return Number(m[1]);
  m = s.match(/(\d{1,2})\s*(years?|yrs?|y\b|साल|वर्ष)/);
  if (m) return Number(m[1]) * 12;
  return null;
}

/**
 * MFG + shelf life → expiry. Convention used on Indian packs: a product made in
 * April 2025 with 24 months shelf life is labelled "EXP 03/2027" (end of March 2027).
 */
export function expiryFromMfg(mfgRaw: string | null | undefined, shelfLifeRaw: string | null | undefined, today: DateStr = istDate()): ParsedDate {
  const mfg = parseExpiry(mfgRaw, today);
  const months = parseShelfLifeMonths(shelfLifeRaw);
  if (!mfg.date || mfg.year === null || mfg.month === null) return fail("mfg_unreadable");
  if (!months) return fail("shelf_life_unreadable");
  const idx = mfg.year * 12 + (mfg.month - 1) + months - 1;
  const y = Math.floor(idx / 12);
  const mo = (idx % 12) + 1;
  return result(y, mo, null, Math.min(mfg.confidence, 0.85), { reason: "computed_from_mfg" });
}

/** Sanity check: expiry must be after manufacture. */
export function isAfterMfg(expiry: DateStr | null, mfg: DateStr | null): boolean {
  if (!expiry || !mfg) return true;
  return expiry > mfg;
}

/** Status for a strip. Expiry day itself is still valid ("valid through today"). */
export function expiryStatus(expiry: DateStr | null | undefined, today: DateStr = istDate()): { status: ExpiryStatus; days_left: number | null } {
  if (!expiry) return { status: "unknown", days_left: null };
  const left = daysBetween(today, expiry);
  if (left < 0) return { status: "expired", days_left: left };
  if (left <= SOON_DAYS) return { status: "soon", days_left: left };
  return { status: "ok", days_left: left };
}

// ---- Spoken dates (Option B voice), tried locally before any AI ----
const HINDI_NUMBERS: Record<string, number> = {
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
  ग्यारह: 11, बारह: 12, बीस: 20, इक्कीस: 21, बाईस: 22, तेईस: 23, चौबीस: 24, पच्चीस: 25,
  छब्बीस: 26, सत्ताईस: 27, अट्ठाईस: 28, अठाईस: 28, उनतीस: 29, तीस: 30, इकतीस: 31, बत्तीस: 32,
  तैंतीस: 33, चौंतीस: 34, पैंतीस: 35, छत्तीस: 36,
  // romanised Hindi
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, bees: 20, ikkis: 21, baees: 22, baais: 22, teis: 23, chaubis: 24, pachchis: 25,
  pachis: 25, chhabbis: 26, sattais: 27, sattaais: 27, satais: 27, atthais: 28, athais: 28, untees: 29,
  tees: 30, ikattis: 31, battis: 32,
  // English words
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, twenty: 20, thirty: 30, zero: 0, oh: 0,
};

/** Best-effort local parse of a spoken date transcript. Returns null date if unsure. */
export function parseSpokenDate(transcript: string, today: DateStr = istDate()): ParsedDate {
  let s = normalise(transcript)
    .replace(/(दो|do|two)\s*(हजार|hazaar|hazar|thousand)\s*/g, "20 ") // "दो हज़ार सत्ताईस" → "20 27" → "2027"
    .replace(/twenty\s+(twenty|thirty)/g, "20 $1");
  // English compound "twenty seven" → 27
  s = s.replace(/\b(twenty|thirty)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/g, (_, t, u) =>
    String(HINDI_NUMBERS[t] + HINDI_NUMBERS[u]));
  // Map number words to digits
  s = s
    .split(" ")
    .map((w) => (w in HINDI_NUMBERS ? String(HINDI_NUMBERS[w]) : w))
    .join(" ")
    .replace(/\b20 (\d{2})\b/g, "20$1") // "20 27" → "2027"
    .replace(/\b0 (\d)\b/g, "0$1"); // "zero three" → "03"
  const r = parseExpiry(s, today);
  // Spoken input always needs confirmation; lower the confidence a little.
  return r.date ? { ...r, confidence: Math.min(r.confidence, 0.8) } : r;
}
