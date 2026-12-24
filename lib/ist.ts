// All date maths for the product happens in India Standard Time (UTC+05:30, no DST).
// We represent calendar days as 'YYYY-MM-DD' strings to avoid timezone bugs.

const IST_OFFSET_MIN = 330;

export type DateStr = string; // 'YYYY-MM-DD'

const pad = (n: number) => String(n).padStart(2, "0");

/** Calendar date in IST for a given instant. */
export function istDate(now: Date = new Date()): DateStr {
  const t = new Date(now.getTime() + IST_OFFSET_MIN * 60_000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 'HH:MM' in IST for a given instant. */
export function istTime(now: Date = new Date()): string {
  const t = new Date(now.getTime() + IST_OFFSET_MIN * 60_000);
  return `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/** Convert an IST calendar date + 'HH:MM' to a real instant (Date). */
export function istToInstant(date: DateStr, hhmm: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - IST_OFFSET_MIN * 60_000);
}

export function addDays(date: DateStr, n: number): DateStr {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: DateStr, b: DateStr): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Last calendar day of a month (month is 1-12). */
export function endOfMonth(year: number, month: number): DateStr {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(last)}`;
}

export function isValidDay(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function makeDate(year: number, month: number, day: number): DateStr {
  return `${year}-${pad(month)}-${pad(day)}`;
}
