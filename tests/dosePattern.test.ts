import { describe, expect, it } from "vitest";
import { parseDosePattern, parseDurationDays, parseFoodRelation } from "@/lib/dosePattern";

const p = (dose_pattern_raw: string | null, extra: object = {}) => parseDosePattern({ dose_pattern_raw, ...extra });

describe("numeric patterns", () => {
  it.each([
    ["1-0-1", ["morning", "night"]],
    ["1–0–1", ["morning", "night"]],
    ["1+0+1", ["morning", "night"]],
    ["1 - 1 - 1", ["morning", "afternoon", "night"]],
    ["1-0-0", ["morning"]],
    ["0-0-1", ["night"]],
    ["0-1-0", ["afternoon"]],
    ["१-०-१", ["morning", "night"]],
    ["1-1-1-1", ["morning", "afternoon", "evening", "night"]],
    ["1x0x1", ["morning", "night"]],
  ])("%s → %j", (raw, slots) => {
    const r = p(raw, { duration_raw: "5 days" });
    expect(r.slots).toEqual(slots);
    expect(r.as_needed).toBe(false);
    expect(r.needs_confirmation).toBe(false);
  });

  it("half tablets keep quantity", () => {
    const r = p("½-0-½");
    expect(r.slots).toEqual(["morning", "night"]);
    expect(r.quantity).toBe("1/2");
  });

  it("different quantities per slot need confirmation", () => {
    const r = p("1-0-1/2");
    expect(r.slots).toEqual(["morning", "night"]);
    expect(r.needs_confirmation).toBe(true);
    expect(r.reasons).toContain("different_quantity_per_slot");
  });

  it("does not treat a date as a pattern", () => {
    expect(p("12/03/2027").slots).toEqual([]);
  });
});

describe("abbreviations and words", () => {
  it.each([
    ["OD", ["morning"]],
    ["once daily", ["morning"]],
    ["दिन में एक बार", ["morning"]],
    ["BD", ["morning", "night"]],
    ["BID", ["morning", "night"]],
    ["twice daily", ["morning", "night"]],
    ["दिन में दो बार", ["morning", "night"]],
    ["TDS", ["morning", "afternoon", "night"]],
    ["tid", ["morning", "afternoon", "night"]],
    ["thrice daily", ["morning", "afternoon", "night"]],
    ["QID", ["morning", "afternoon", "evening", "night"]],
    ["HS", ["night"]],
    ["at bedtime", ["night"]],
    ["सोते समय", ["night"]],
  ])("%s → %j", (raw, slots) => {
    expect(p(raw).slots).toEqual(slots);
  });

  it("OD defaults to morning but asks caregiver", () => {
    expect(p("OD").reasons).toContain("once_daily_default_morning");
    expect(p("OD").needs_confirmation).toBe(true);
  });

  it.each(["SOS", "PRN", "as needed", "ज़रूरत पड़ने पर", "जरूरत पड़ने पर"])("%s → as needed, no reminders", (raw) => {
    const r = p(raw);
    expect(r.as_needed).toBe(true);
    expect(r.slots).toEqual([]);
    expect(r.needs_confirmation).toBe(false);
  });

  it("unrecognised pattern → needs confirmation, no slots", () => {
    const r = p("take as directed");
    expect(r.slots).toEqual([]);
    expect(r.needs_confirmation).toBe(true);
    expect(r.reasons).toContain("pattern_unrecognised");
  });

  it("missing pattern → needs confirmation", () => {
    expect(p(null).reasons).toContain("pattern_missing");
  });

  it("words inside other words do not match (e.g. 'bold' is not BD)", () => {
    expect(p("bold").slots).toEqual([]);
  });
});

describe("food relation", () => {
  it.each([
    ["AC", "before"],
    ["before food", "before"],
    ["खाने से पहले", "before"],
    ["empty stomach", "before"],
    ["PC", "after"],
    ["after meals", "after"],
    ["खाने के बाद", "after"],
    ["with food", "with"],
    [null, "any"],
  ])("%s → %s", (raw, expected) => {
    expect(parseFoodRelation(raw)).toBe(expected);
  });

  it("reads food relation from the pattern text too", () => {
    expect(p("1-0-1 PC").food_relation).toBe("after");
  });
});

describe("duration", () => {
  it.each([
    ["x 5 days", 5],
    ["5 days", 5],
    ["5 दिन", 5],
    ["for 1 week", 7],
    ["2 weeks", 14],
    ["1/52", 7],
    ["5/7", 5],
    ["1 month", 30],
    ["1/12", 30],
    ["continue", null],
    [null, null],
  ])("%s → %s", (raw, days) => {
    expect(parseDurationDays(raw)).toBe(days);
  });

  it("missing duration is flagged but does not alone force confirmation", () => {
    const r = p("1-0-1");
    expect(r.reasons).toContain("duration_missing");
    expect(r.needs_confirmation).toBe(false);
  });
});

describe("AI put the pattern in the wrong field", () => {
  it("pattern only in quantity_per_dose is still understood", () => {
    const r = parseDosePattern({ dose_pattern_raw: null, quantity_per_dose: "1-0-1", duration_raw: "x 30 days" });
    expect(r.slots).toEqual(["morning", "night"]);
    expect(r.quantity).toBe("1"); // derived from the pattern, not the raw "1-0-1"
    expect(r.needs_confirmation).toBe(false);
  });
  it("pattern in both fields: quantity is not '1-0-1'", () => {
    expect(parseDosePattern({ dose_pattern_raw: "1-0-1", quantity_per_dose: "1-0-1" }).quantity).toBe("1");
  });
  it("a real amount stays an amount", () => {
    expect(parseDosePattern({ dose_pattern_raw: "BD", quantity_per_dose: "5 ml" }).quantity).toBe("5 ml");
  });
});
