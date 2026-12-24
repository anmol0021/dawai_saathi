import { describe, expect, it } from "vitest";
import { expiryFromMfg, expiryStatus, parseExpiry, parseShelfLifeMonths, parseSpokenDate } from "@/lib/expiry";

const TODAY = "2026-12-24";
const d = (raw: string) => parseExpiry(raw, TODAY);

describe("parseExpiry formats", () => {
  it.each([
    ["EXP 03/2027", "2027-03-31"],
    ["EXP. 03/2027", "2027-03-31"],
    ["Exp Date: 03-2027", "2027-03-31"],
    ["03/27", "2027-03-31"],
    ["EXP 02/28", "2028-02-29"], // leap year end of month
    ["MAR 2027", "2027-03-31"],
    ["Use before MAR 27", "2027-03-31"],
    ["Mar-27", "2027-03-31"],
    ["MAR27", "2027-03-31"],
    ["MAR'27", "2027-03-31"],
    ["march 2027", "2027-03-31"],
    ["31/03/2027", "2027-03-31"],
    ["15/03/27", "2027-03-15"],
    ["15 MAR 2027", "2027-03-15"],
    ["2027-03", "2027-03-31"],
    ["2027-03-15", "2027-03-15"],
    ["मार्च 2027", "2027-03-31"],
    ["EXP ०३/२०२७", "2027-03-31"],
    ["Best before 11.2027", "2027-11-30"],
    ["EXP.06.27", "2027-06-30"],
  ])("%s → %s", (raw, expected) => {
    const r = d(raw);
    expect(r.date).toBe(expected);
    expect(r.ambiguous).toBe(false);
  });

  it("month-only dates resolve to end of month with day=null", () => {
    const r = d("03/2027");
    expect(r.day).toBeNull();
    expect(r.month).toBe(3);
    expect(r.year).toBe(2027);
  });

  it.each([
    ["", "empty"],
    ["EXP", "unrecognised"],
    ["13/2027", "invalid_month"],
    ["03/2045", "year_out_of_range"],
    ["31/02/2027", "invalid_day_month"],
    ["11/12", "no_plausible_reading"], // Nov 2012 or 2011 Dec: both outside sanity range
  ])("rejects %s (%s)", (raw, reason) => {
    const r = d(raw);
    expect(r.date).toBeNull();
    expect(r.reason).toBe(reason);
  });

  it("flags glued digits as ambiguous", () => {
    const r = d("0327");
    expect(r.date).toBe("2027-03-31");
    expect(r.ambiguous).toBe(true);
  });

  it("flags MM/YY vs YY/MM when both are plausible", () => {
    // With today in 2033, 12/31 could be Dec 2031 or 2012-31 (invalid) — use a pair inside range both ways
    const r = parseExpiry("10/11", "2015-06-01"); // Oct 2011 or Nov 2010 — both in [2010, 2025]
    expect(r.ambiguous).toBe(true);
    expect(r.alternatives).toHaveLength(2);
  });
});

describe("MFG + shelf life", () => {
  it("MFG 04/2025 + 24 months → end of March 2027", () => {
    expect(expiryFromMfg("MFG 04/2025", "Best before 24 months from manufacture", TODAY).date).toBe("2027-03-31");
  });
  it("2 years works the same", () => {
    expect(expiryFromMfg("MFD JAN 2025", "use within 2 years", TODAY).date).toBe("2026-12-31");
  });
  it("fails clearly when shelf life is unreadable", () => {
    expect(expiryFromMfg("MFG 04/2025", "best quality", TODAY).reason).toBe("shelf_life_unreadable");
  });
  it.each([
    ["24 months", 24],
    ["36 M", 36],
    ["3 years", 36],
    ["nothing", null],
  ])("shelf life %s → %s", (raw, months) => {
    expect(parseShelfLifeMonths(raw)).toBe(months);
  });
});

describe("expiryStatus", () => {
  it.each([
    ["2026-12-23", "expired", -1],
    ["2026-12-24", "soon", 0], // expiry day is still valid ("आज आखिरी दिन")
    ["2027-01-05", "soon", 12],
    ["2027-01-23", "soon", 30],
    ["2027-01-24", "ok", 31],
  ])("%s → %s", (date, status, left) => {
    expect(expiryStatus(date, TODAY)).toEqual({ status, days_left: left });
  });
  it("null date is unknown, never ok", () => {
    expect(expiryStatus(null, TODAY).status).toBe("unknown");
  });
});

describe("parseSpokenDate", () => {
  it.each([
    ["march 2027", "2027-03-31"],
    ["मार्च सत्ताईस", "2027-03-31"],
    ["मार्च दो हज़ार सत्ताईस", "2027-03-31"],
    ["march twenty seven", "2027-03-31"],
    ["zero three twenty seven", "2027-03-31"],
    ["teen sattaais", "2027-03-31"],
    ["03 2027", "2027-03-31"],
  ])("%s → %s", (raw, expected) => {
    const r = parseSpokenDate(raw, TODAY);
    expect(r.date).toBe(expected);
    expect(r.confidence).toBeLessThanOrEqual(0.8);
  });
  it("gives up honestly on nonsense", () => {
    expect(parseSpokenDate("pata nahi", TODAY).date).toBeNull();
  });
});
