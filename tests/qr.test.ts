import { describe, expect, it } from "vitest";
import { parseQrPayload } from "@/lib/qr";

const T = "2026-12-24";
const q = (s: string) => parseQrPayload(s, T);

describe("GS1", () => {
  it("bracketed with full date", () => {
    const r = q("(01)08901234567890(17)270331(10)AB1234");
    expect(r.format).toBe("gs1");
    expect(r.expiry?.date).toBe("2027-03-31");
    expect(r.batch).toBe("AB1234");
  });
  it("day 00 means end of month", () => {
    expect(q("(01)08901234567890(17)270200(10)X1").expiry?.date).toBe("2027-02-28");
  });
  it("raw element string with GS separators and ]d2 prefix", () => {
    const r = q("]d20108901234567890172703311" + "0BATCH77\u001d21SERIAL1");
    expect(r.expiry?.date).toBe("2027-03-31");
    expect(r.batch).toBe("BATCH77");
  });
  it("batch first then expiry", () => {
    const r = q("010890123456789010LOT9\u001d17280115");
    expect(r.batch).toBe("LOT9");
    expect(r.expiry?.date).toBe("2028-01-15");
  });
  it("implausible year is rejected, not guessed", () => {
    expect(q("(01)08901234567890(17)990331").expiry).toBeNull();
  });
});

describe("URL", () => {
  it("reads exp and batch params", () => {
    const r = q("https://verify.example.com/p?gtin=8901234567890&batch=GX24117&exp=03/2027");
    expect(r.format).toBe("url");
    expect(r.expiry?.date).toBe("2027-03-31");
    expect(r.batch).toBe("GX24117");
  });
  it("URL without known params gives nothing", () => {
    const r = q("https://brand.example.com/product/123");
    expect(r.expiry).toBeNull();
    expect(r.batch).toBeNull();
  });
});

describe("text", () => {
  it("EXP label in free text", () => {
    const r = q("Glycomet 500 | B.No. GX24117 | MFG 04/2025 | EXP 03/2027");
    expect(r.expiry?.date).toBe("2027-03-31");
    expect(r.batch).toBe("GX24117");
  });
  it("unknown payload → nothing", () => {
    expect(q("hello world")).toEqual({ expiry: null, batch: null, format: "unknown" });
  });
});
