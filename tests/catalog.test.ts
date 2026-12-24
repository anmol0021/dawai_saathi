import { describe, expect, it } from "vitest";
import { matchMedicine } from "@/lib/catalog";

describe("matchMedicine", () => {
  it.each([
    ["Glycomet 500", "Metformin"],
    ["Tab. Glycomet 500 mg", "Metformin"],
    ["Glycornet 500", "Metformin"], // AI typo
    ["Amlong 5", "Amlodipine"],
    ["Atorva 10", "Atorvastatin"],
    ["Dolo 650", "Paracetamol"],
    ["Telma 40", "Telmisartan"],
    ["Tab. Telvas-H", "Telmisartan + Hydrochlorothiazide"],
    ["Tab. Deriphyllin M", "Etofylline + Theophylline"],
    ["Pan 40", "Pantoprazole"],
    ["Ecosprin 75", "Aspirin"],
    ["Thyronorm 50", "Levothyroxine"],
    ["Metformin", "Metformin"],
  ])("%s → %s", (name, generic) => {
    expect(matchMedicine(name)?.item.generic).toBe(generic);
  });

  it.each(["Tab. Uroxomy", "Tab. Acecee", "Chymo", "Tab. Vencalm CR", "Simyl MCT", "xyz"])(
    "unknown %s → no match (never a confident wrong generic)",
    (name) => {
      expect(matchMedicine(name)).toBeNull();
    },
  );
});
