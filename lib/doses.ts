import "server-only";
import { db, signedUrls } from "./supabase";
import { generateDoseEvents, SchedulableMedicine, SCHEDULE_DAYS, slotTime } from "./schedule";
import { istDate, istTime } from "./ist";
import { expiryStatus, ExpiryStatus } from "./expiry";
import type { Member } from "./auth";
import type { Slot } from "./dosePattern";
import { matchMedicine } from "./catalog";

export interface Family {
  id: string;
  code: string;
  is_demo: boolean;
  virtual_now: string | null;
  fast_mode: boolean;
}

export interface MedicineRow {
  id: string;
  family_id: string;
  display_name: string;
  name_as_written: string | null;
  generic_name: string | null;
  strength: string | null;
  form: string;
  quantity_per_dose: string | null;
  slots: Slot[];
  food_relation: string;
  as_needed: boolean;
  start_date: string;
  end_date: string | null;
  source: string;
  prescription_id: string | null;
  bbox: number[] | null;
  active: boolean;
}

export interface StockRow {
  id: string;
  family_id: string;
  medicine_id: string | null;
  image_paths: string[];
  thumb_path: string | null;
  name_read: string | null;
  expiry_date: string | null;
  expiry_raw_text: string | null;
  expiry_source: string | null;
  expiry_confidence: number | null;
  expiry_bbox: number[] | null;
  created_at: string;
}

export interface DoseRow {
  id: string;
  family_id: string;
  medicine_id: string;
  slot: Slot;
  scheduled_at: string;
  snooze_until: string | null;
  status: "pending" | "taken" | "missed" | "not_taken" | "snoozed";
  notified_at: string | null;
  responded_at: string | null;
  response_source: string | null;
}

/** The family's clock: demo families can run on a virtual time. */
export const familyNow = (f: Pick<Family, "virtual_now">) => (f.virtual_now ? new Date(f.virtual_now) : new Date());

export const missedWindowMs = (f: Pick<Family, "fast_mode">) =>
  (f.fast_mode ? 1 : Number(process.env.MISSED_WINDOW_MINUTES ?? 30)) * 60_000;

export async function getFamily(id: string): Promise<Family> {
  const { data, error } = await db().from("families").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as Family;
}

export async function familyMembers(familyId: string): Promise<Member[]> {
  const { data } = await db().from("members").select("*").eq("family_id", familyId).order("created_at");
  return (data ?? []) as Member[];
}

export async function parentOf(familyId: string): Promise<Member | null> {
  return (await familyMembers(familyId)).find((m) => m.role === "parent") ?? null;
}

/** Create/extend dose events for [fromDate, fromDate+days). Idempotent (unique medicine_id+scheduled_at). */
export async function ensureSchedule(familyId: string, fromDate?: string, days = SCHEDULE_DAYS) {
  const family = await getFamily(familyId);
  const start = fromDate ?? istDate(familyNow(family));
  const [{ data: meds }, parent] = await Promise.all([
    db().from("medicines").select("*").eq("family_id", familyId).eq("active", true),
    parentOf(familyId),
  ]);
  const drafts = generateDoseEvents((meds ?? []) as SchedulableMedicine[], parent?.slot_times, start, days);
  if (drafts.length === 0) return 0;
  const rows = drafts.map((d) => ({ ...d, family_id: familyId }));
  const { error } = await db().from("dose_events").upsert(rows, { onConflict: "medicine_id,scheduled_at", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return rows.length;
}

/** After slot times or medicines change: drop future pending events, regenerate. */
export async function regenerateFuture(familyId: string) {
  const family = await getFamily(familyId);
  const now = familyNow(family).toISOString();
  await db().from("dose_events").delete().eq("family_id", familyId).eq("status", "pending").is("notified_at", null).gt("scheduled_at", now);
  await ensureSchedule(familyId);
}

/** Best strip for a medicine: earliest-expiring strip that is not expired (S4); else most recent. */
export function bestStrip(strips: StockRow[], today: string): StockRow | null {
  if (strips.length === 0) return null;
  const valid = strips
    .filter((s) => s.expiry_date && expiryStatus(s.expiry_date, today).status !== "expired")
    .sort((a, b) => a.expiry_date!.localeCompare(b.expiry_date!));
  if (valid.length) return valid[0];
  return [...strips].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}

export function medClass(m: Pick<MedicineRow, "generic_name" | "display_name">): string | null {
  return matchMedicine(m.generic_name ?? m.display_name)?.item.class ?? null;
}

export interface MedView {
  dose_id: string;
  medicine_id: string;
  name: string;
  name_hi: string | null;
  strength: string | null;
  form: string;
  quantity: string | null;
  food_relation: string;
  status: DoseRow["status"];
  strip_photo: string | null;
  strip: { id: string; expiry_date: string | null; status: ExpiryStatus; days_left: number | null } | null;
  all_strips_bad: boolean; // all known strips expired/unknown, or none
  source: string;
  prescription_id: string | null;
}

export interface SlotView {
  slot: Slot;
  time: string; // HH:MM IST
  scheduled_at: string;
  status: "upcoming" | "due" | "taken" | "missed" | "not_taken" | "partial";
  meds: MedView[];
}

/** Today's doses for a family grouped by slot, with strip photos and expiry status. */
export async function todayView(familyId: string) {
  const family = await getFamily(familyId);
  const now = familyNow(family);
  const today = istDate(now);
  await ensureSchedule(familyId, today, 1);
  const dayStart = new Date(`${today}T00:00:00+05:30`).toISOString();
  const dayEnd = new Date(`${today}T23:59:59+05:30`).toISOString();
  const [{ data: events }, { data: meds }, { data: strips }] = await Promise.all([
    db().from("dose_events").select("*").eq("family_id", familyId).gte("scheduled_at", dayStart).lte("scheduled_at", dayEnd).order("scheduled_at"),
    db().from("medicines").select("*").eq("family_id", familyId),
    db().from("stock_items").select("*").eq("family_id", familyId),
  ]);
  const medById = new Map((meds ?? []).map((m) => [m.id, m as MedicineRow]));
  const stripsByMed = new Map<string, StockRow[]>();
  for (const s of (strips ?? []) as StockRow[]) {
    if (!s.medicine_id) continue;
    stripsByMed.set(s.medicine_id, [...(stripsByMed.get(s.medicine_id) ?? []), s]);
  }
  const photoPaths: string[] = [];
  const chosen = new Map<string, StockRow | null>();
  for (const m of medById.values()) {
    const b = bestStrip(stripsByMed.get(m.id) ?? [], today);
    chosen.set(m.id, b);
    const p = b?.thumb_path ?? b?.image_paths?.[0];
    if (p) photoPaths.push(p);
  }
  const urls = await signedUrls(photoPaths);

  const slots = new Map<string, SlotView>();
  for (const e of (events ?? []) as DoseRow[]) {
    const m = medById.get(e.medicine_id);
    if (!m) continue;
    const key = e.scheduled_at;
    if (!slots.has(key)) {
      slots.set(key, { slot: e.slot, time: istTime(new Date(e.scheduled_at)), scheduled_at: e.scheduled_at, status: "upcoming", meds: [] });
    }
    const strip = chosen.get(m.id) ?? null;
    const ownStrips = stripsByMed.get(m.id) ?? [];
    const st = strip ? expiryStatus(strip.expiry_date, today) : null;
    slots.get(key)!.meds.push({
      dose_id: e.id,
      medicine_id: m.id,
      name: m.display_name,
      name_hi: matchMedicine(m.generic_name ?? m.display_name)?.item.name_hi ?? null,
      strength: m.strength,
      form: m.form,
      quantity: m.quantity_per_dose,
      food_relation: m.food_relation,
      status: e.status,
      strip_photo: strip ? urls[strip.thumb_path ?? strip.image_paths?.[0]] ?? null : null,
      strip: strip ? { id: strip.id, expiry_date: strip.expiry_date, status: st!.status, days_left: st!.days_left } : null,
      all_strips_bad: ownStrips.length === 0 || ownStrips.every((s) => ["expired", "unknown"].includes(expiryStatus(s.expiry_date, today).status)),
      source: m.source,
      prescription_id: m.prescription_id,
    });
  }
  for (const s of slots.values()) {
    const st = s.meds.map((m) => m.status);
    const due = new Date(s.scheduled_at) <= now;
    if (st.every((x) => x === "taken")) s.status = "taken";
    else if (st.some((x) => x === "taken")) s.status = "partial";
    else if (st.every((x) => x === "missed")) s.status = "missed";
    else if (st.every((x) => x === "not_taken")) s.status = "not_taken";
    else s.status = due ? "due" : "upcoming";
  }
  return { family, now: now.toISOString(), today, slots: [...slots.values()] };
}

/** Apply a response to every pending dose in the same slot (same family + scheduled_at). */
export async function respondToSlot(opts: {
  doseId: string;
  familyId: string;
  status: "taken" | "not_taken" | "later";
  source: string;
}): Promise<{ ok: boolean; already?: string; updated: number }> {
  const { data: dose } = await db().from("dose_events").select("*").eq("id", opts.doseId).eq("family_id", opts.familyId).maybeSingle();
  if (!dose) return { ok: false, updated: 0 };
  const family = await getFamily(opts.familyId);
  const now = familyNow(family);
  const { data: group } = await db()
    .from("dose_events")
    .select("*")
    .eq("family_id", opts.familyId)
    .eq("scheduled_at", dose.scheduled_at);
  const open = (group ?? []).filter((d) => d.status === "pending" || d.status === "snoozed" || (opts.status === "taken" && d.status === "missed"));
  if (open.length === 0) return { ok: true, already: dose.status, updated: 0 };
  const ids = open.map((d) => d.id);
  const patch =
    opts.status === "later"
      ? { status: "pending", snooze_until: new Date(now.getTime() + 15 * 60_000).toISOString(), notified_at: null, wa_notified_at: null }
      : { status: opts.status, responded_at: new Date().toISOString(), response_source: opts.source };
  const { error } = await db().from("dose_events").update(patch).in("id", ids);
  if (error) throw new Error(error.message);
  return { ok: true, updated: ids.length };
}

/** For WhatsApp text/voice replies: the most recent notified dose that is still open. */
export async function latestOpenDose(familyId: string): Promise<DoseRow | null> {
  const { data } = await db()
    .from("dose_events")
    .select("*")
    .eq("family_id", familyId)
    .in("status", ["pending", "missed"])
    .not("notified_at", "is", null)
    .order("scheduled_at", { ascending: false })
    .limit(1);
  return ((data ?? [])[0] as DoseRow) ?? null;
}

export { slotTime };
