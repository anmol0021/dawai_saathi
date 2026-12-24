import { describe, expect, it } from "vitest";
import { courseEndDate, generateDoseEvents } from "@/lib/schedule";
import { istDate, istTime, istToInstant } from "@/lib/ist";

const med = (o: object = {}) => ({
  id: "m1",
  slots: ["morning", "night"] as ("morning" | "night")[],
  as_needed: false,
  start_date: "2026-12-24",
  end_date: null,
  ...o,
});

describe("IST helpers", () => {
  it("08:00 IST is 02:30 UTC", () => {
    expect(istToInstant("2026-12-24", "08:00").toISOString()).toBe("2026-12-24T02:30:00.000Z");
  });
  it("late-night UTC is next day in IST", () => {
    const t = new Date("2026-12-24T20:00:00Z"); // 01:30 IST on 25th
    expect(istDate(t)).toBe("2026-12-25");
    expect(istTime(t)).toBe("01:30");
  });
});

describe("generateDoseEvents", () => {
  it("3 days × 2 slots = 6 events, sorted", () => {
    const ev = generateDoseEvents([med()], null, "2026-12-24");
    expect(ev).toHaveLength(6);
    expect(ev[0]).toEqual({ medicine_id: "m1", slot: "morning", scheduled_at: "2026-12-24T02:30:00.000Z" });
    expect(ev[1].scheduled_at).toBe("2026-12-24T15:30:00.000Z"); // 21:00 IST
  });

  it("uses custom slot times", () => {
    const ev = generateDoseEvents([med({ slots: ["morning"] })], { morning: "07:15" }, "2026-12-24", 1);
    expect(ev[0].scheduled_at).toBe("2026-12-24T01:45:00.000Z");
  });

  it("SOS medicines get no reminders", () => {
    expect(generateDoseEvents([med({ as_needed: true })], null, "2026-12-24")).toEqual([]);
  });

  it("stops at end_date (inclusive)", () => {
    const ev = generateDoseEvents([med({ end_date: "2026-12-25" })], null, "2026-12-24");
    expect(ev).toHaveLength(4);
  });

  it("does not schedule before start_date", () => {
    const ev = generateDoseEvents([med({ start_date: "2026-12-26" })], null, "2026-12-24");
    expect(ev).toHaveLength(2);
  });

  it("is deterministic (same input → same output) so upserts are idempotent", () => {
    expect(generateDoseEvents([med()], null, "2026-12-24")).toEqual(generateDoseEvents([med()], null, "2026-12-24"));
  });
});

describe("courseEndDate", () => {
  it("5-day course from 24th ends on 28th", () => expect(courseEndDate("2026-12-24", 5)).toBe("2026-12-28"));
  it("null duration = ongoing", () => expect(courseEndDate("2026-12-24", null)).toBeNull());
});
