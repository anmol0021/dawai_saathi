import { describe, expect, it } from "vitest";
import { matchIntent } from "@/lib/intent";

describe("matchIntent", () => {
  it.each([
    ["ले ली", "taken"],
    ["haan le li bhai", "taken"],
    ["Le li hai", "taken"],
    ["खा ली", "taken"],
    ["हो गया", "taken"],
    ["done", "taken"],
    ["Taken!", "taken"],
    ["बाद में", "later"],
    ["thodi der mein", "later"],
    ["अभी नहीं", "later"],
    ["abhi nahi, baad mein", "later"],
    ["नहीं ली", "not_taken"],
    ["nahi li", "not_taken"],
    ["maine nahi liya", "not_taken"],
    ["no", "not_taken"],
  ])("%s → %s", (input, intent) => {
    expect(matchIntent(input)).toBe(intent);
  });

  it.each(["", "kya hai ye", "मौसम कैसा है", "hello"])("unknown %j → null (never assume taken)", (input) => {
    expect(matchIntent(input)).toBeNull();
  });

  it("does not match 'ha' inside other words", () => {
    expect(matchIntent("what")).toBeNull();
  });
});
