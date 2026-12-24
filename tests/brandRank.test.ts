import { describe, expect, it } from "vitest";
import { ocrDistance, rankCandidates } from "@/lib/brandRank";

const c = (key: string, display = key, active = true) => ({ key, display, composition: null, active });

describe("ocrDistance", () => {
  it("identical = 0", () => expect(ocrDistance("glycomet", "glycomet")).toBe(0));
  it("'rn' read for 'm' is cheap", () => expect(ocrDistance("glycornet", "glycomet")).toBe(0.5));
  it("l/1 confusion is cheap", () => expect(ocrDistance("do1o", "dolo")).toBe(0.5));
  it("real differences cost 1 each", () => expect(ocrDistance("amlong", "amlogard")).toBeGreaterThanOrEqual(3));
});

describe("rankCandidates", () => {
  it("puts Glycomet above Glycor for 'glycornet' (trigram alone got this wrong)", () => {
    const r = rankCandidates("glycornet", [c("glycor", "GLYCOR"), c("glycomet", "Glycomet"), c("glycom", "Glyco-M")]);
    expect(r[0].display).toBe("Glycomet");
  });
  it("drops candidates that are too different", () => {
    expect(rankCandidates("uroxomy", [c("levothyroxine")])).toHaveLength(0);
  });
  it("prefers active brands on ties", () => {
    const r = rankCandidates("abcd", [c("abce", "Old", false), c("abcf", "New", true)]);
    expect(r[0].display).toBe("New");
  });
});
