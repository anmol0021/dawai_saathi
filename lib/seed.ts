import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { db, uploadPhoto } from "./supabase";
import { addDays, endOfMonth, istDate, istToInstant } from "./ist";
import type { Slot } from "./dosePattern";
import { ensureSchedule } from "./doses";
import { DEFAULT_SLOT_TIMES } from "./schedule";

export const DEMO_CODE = "246810";

const omitKey = <T extends { key: string }>(o: T): Omit<T, "key"> => {
  const copy: Partial<T> = { ...o };
  delete copy.key;
  return copy as Omit<T, "key">;
};

// All demo data is SYNTHETIC. Strip photos come from public/demo/*.jpg if the team added them.
const DEMO_MEDS = [
  { key: "metformin", display_name: "Metformin 500", generic_name: "Metformin", strength: "500 mg", form: "tablet", quantity_per_dose: "1", slots: ["morning", "night"], food_relation: "after", as_needed: false, name_as_written: "Tab Glycomet 500 1-0-1 PC" },
  { key: "amlodipine", display_name: "Amlodipine 5", generic_name: "Amlodipine", strength: "5 mg", form: "tablet", quantity_per_dose: "1", slots: ["morning"], food_relation: "any", as_needed: false, name_as_written: "Tab Amlong 5 1-0-0" },
  { key: "atorvastatin", display_name: "Atorvastatin 10", generic_name: "Atorvastatin", strength: "10 mg", form: "tablet", quantity_per_dose: "1", slots: ["night"], food_relation: "any", as_needed: false, name_as_written: "Tab Atorva 10 HS" },
  { key: "paracetamol", display_name: "Paracetamol 650", generic_name: "Paracetamol", strength: "650 mg", form: "tablet", quantity_per_dose: "1", slots: [], food_relation: "after", as_needed: true, name_as_written: "Tab Dolo 650 SOS" },
] as const;

async function demoPhoto(key: string): Promise<Buffer | null> {
  const p = path.join(process.cwd(), "public", "demo", `${key}.jpg`);
  if (existsSync(p)) return readFileSync(p);
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base}/demo/${key}.jpg`, { signal: AbortSignal.timeout(5000) });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export async function ensureDemoFamily(): Promise<string> {
  let { data: fam } = await db().from("families").select("id").eq("code", DEMO_CODE).maybeSingle();
  if (!fam) {
    const { data, error } = await db().from("families").insert({ code: DEMO_CODE, is_demo: true }).select("id").single();
    if (error) throw new Error(error.message);
    fam = data;
  }
  const { count } = await db().from("members").select("id", { count: "exact", head: true }).eq("family_id", fam!.id);
  if (!count) {
    const { error: e2 } = await db().from("members").insert([
      { family_id: fam!.id, role: "parent", display_name: "रामेश्वर", language: "hi", slot_times: DEFAULT_SLOT_TIMES, whatsapp_number: process.env.DEMO_PARENT_WA || null },
      { family_id: fam!.id, role: "caregiver", display_name: "Amit", language: "en", slot_times: DEFAULT_SLOT_TIMES, whatsapp_number: process.env.DEMO_CAREGIVER_WA || null },
    ]);
    if (e2) throw new Error(e2.message);
    await resetDemoFamily(fam!.id);
  }
  return fam!.id;
}

/** Restore demo medicines, strips and schedule. Members, their devices and WhatsApp links are kept. */
export async function resetDemoFamily(familyId: string) {
  await db().from("families").update({ virtual_now: null, fast_mode: false }).eq("id", familyId);
  await db().from("alerts").delete().eq("family_id", familyId);
  await db().from("stock_items").delete().eq("family_id", familyId);
  await db().from("medicines").delete().eq("family_id", familyId); // cascades dose_events
  await db().from("prescriptions").delete().eq("family_id", familyId);

  const today = istDate();
  const { data: meds, error } = await db()
    .from("medicines")
    .insert(DEMO_MEDS.map((d) => ({ ...omitKey(d), slots: [...d.slots], family_id: familyId, start_date: today, source: "manual", confirmed_by_caregiver: true })))
    .select("id, generic_name");
  if (error) throw new Error(error.message);
  const id = (g: string) => meds!.find((m) => m.generic_name === g)!.id;

  const [y, mo] = today.split("-").map(Number);
  const plusMonths = (n: number) => {
    const idx = y * 12 + (mo - 1) + n;
    return endOfMonth(Math.floor(idx / 12), (idx % 12) + 1);
  };
  const strips = [
    { key: "metformin", medicine_id: id("Metformin"), name_read: "Glycomet 500", expiry_date: plusMonths(8), raw: "EXP. " + plusMonths(8).slice(5, 7) + "/" + plusMonths(8).slice(0, 4) },
    { key: "amlodipine", medicine_id: id("Amlodipine"), name_read: "Amlong 5", expiry_date: addDays(today, 12), raw: null },
    { key: "atorvastatin", medicine_id: id("Atorvastatin"), name_read: "Atorva 10", expiry_date: plusMonths(-1), raw: "EXP " + plusMonths(-1).slice(5, 7) + "/" + plusMonths(-1).slice(2, 4) },
  ];
  for (const s of strips) {
    const photo = await demoPhoto(s.key);
    let image_paths: string[] = [];
    if (photo) image_paths = [await uploadPhoto(`${familyId}/demo/${s.key}.jpg`, photo)];
    await db().from("stock_items").insert({
      family_id: familyId,
      medicine_id: s.medicine_id,
      name_read: s.name_read,
      expiry_date: s.expiry_date,
      expiry_raw_text: s.raw ?? s.expiry_date,
      expiry_source: "manual_picker",
      expiry_confidence: 1,
      image_paths,
      thumb_path: image_paths[0] ?? null,
      confirmed_by_caregiver: true,
    });
  }
  await ensureSchedule(familyId, today);

  // Synthetic past week so the weekly summary has something to show: mostly taken,
  // with two missed slots (3 days ago night, 5 days ago morning).
  const { data: sched } = await db().from("medicines").select("id, slots").eq("family_id", familyId).eq("as_needed", false);
  const past: Record<string, unknown>[] = [];
  for (let back = 6; back >= 1; back--) {
    const day = addDays(today, -back);
    for (const m of sched ?? []) {
      for (const slot of m.slots as Slot[]) {
        const missed = (back === 3 && slot === "night") || (back === 5 && slot === "morning");
        const at = istToInstant(day, DEFAULT_SLOT_TIMES[slot]).toISOString();
        past.push({
          family_id: familyId,
          medicine_id: m.id,
          slot,
          scheduled_at: at,
          status: missed ? "missed" : "taken",
          notified_at: at,
          responded_at: missed ? null : new Date(new Date(at).getTime() + 6 * 60_000).toISOString(),
          response_source: missed ? null : back % 2 ? "voice" : "button",
          caregiver_alerted_at: missed ? at : null,
        });
      }
    }
  }
  if (past.length) await db().from("dose_events").upsert(past, { onConflict: "medicine_id,scheduled_at", ignoreDuplicates: true });
}
