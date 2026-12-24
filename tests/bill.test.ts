import { describe, expect, it } from "vitest";
import { normBatch, processBill } from "@/lib/bill";

const T = "2026-12-24";
const item = (o: object) => ({ name: "GLYCOMET 500 TAB", batch: "GX24117", expiry_raw: "03/27", quantity: "15", confidence: 0.95, box_2d: null, ...o });

describe("processBill", () => {
  it("parses bill expiry formats and matches the generic", () => {
    const [a, b, c] = processBill(
      { document_type: "pharmacy_bill" as const, items: [item({}), item({ name: "AMLONG 5", expiry_raw: "11/26" }), item({ name: "ATORVA 10", expiry_raw: "MAR-27" })] },
      T,
    );
    expect(a).toMatchObject({ generic: "Metformin", status: "ok", needs_check: false });
    expect(a.expiry?.date).toBe("2027-03-31");
    expect(b.status).toBe("expired");
    expect(c.expiry?.date).toBe("2027-03-31");
  });
  it("flags unreadable dates and low confidence for a human check", () => {
    const [a, b] = processBill({ document_type: "pharmacy_bill" as const, items: [item({ expiry_raw: null }), item({ confidence: 0.5 })] }, T);
    expect(a.needs_check).toBe(true);
    expect(a.status).toBe("unknown");
    expect(b.needs_check).toBe(true);
  });
});

describe("normBatch", () => {
  it("ignores spaces, dots and case", () => {
    expect(normBatch("gx 24117")).toBe(normBatch("GX-24117"));
    expect(normBatch(null)).toBe("");
  });
});
