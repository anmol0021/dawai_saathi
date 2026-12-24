import "server-only";
import { asLang, foodText, formatTime, Lang, qtyText, slotName, t } from "./i18n";
import { sendPush } from "./push";
import { db } from "./supabase";
import { familyMembers, type MedView, type SlotView } from "./doses";
import type { Member } from "./auth";
import { istTime } from "./ist";

export function medLabel(lang: Lang, m: { name: string; name_hi?: string | null; strength?: string | null }): string {
  const base = lang === "hi" && m.name_hi ? m.name_hi : m.name;
  const strength = m.strength && !m.name.includes(m.strength.replace(/\s*mg/i, "")) ? ` ${m.strength}` : "";
  return `${base}${strength}`.trim();
}

export function reminderLines(lang: Lang, slot: Pick<SlotView, "slot" | "time">, meds: MedView[]): string[] {
  return meds.map((m) =>
    t(lang, "reminder_line", {
      slot: slotName(lang, slot.slot),
      time: formatTime(lang, slot.time),
      name: medLabel(lang, m),
      qty: qtyText(lang, m.quantity, m.form),
      food: foodText(lang, m.food_relation),
    }),
  );
}

export function reminderSpeech(lang: Lang, parentName: string, slot: Pick<SlotView, "slot">, meds: MedView[]): string {
  const medsText = meds
    .map((m) => t(lang, "med_tts", { name: medLabel(lang, m), qty: qtyText(lang, m.quantity, m.form), food: foodText(lang, m.food_relation) }))
    .join("। ");
  return t(lang, "reminder_tts", { name: parentName, slot: slotName(lang, slot.slot), meds: medsText });
}

/** Parent reminder for one slot via Web Push (the app reads it aloud when opened). */
export async function sendReminder(parent: Member, slot: SlotView, meds: MedView[]) {
  const lang = asLang(parent.language);
  const lines = reminderLines(lang, slot, meds);
  return sendPush([parent.id], {
    title: t(lang, "reminder_title"),
    body: lines.join("\n"),
    url: `/parent/dose/${meds[0].dose_id}`,
    tag: `dose-${slot.scheduled_at}`,
    lang,
    speak: reminderSpeech(lang, parent.display_name, slot, meds),
  });
}

/** Tell every caregiver in the family by Web Push (and it shows on their dashboard). */
export async function alertCaregivers(familyId: string, build: (lang: Lang) => { text: string }, url = "/caregiver") {
  const caregivers = (await familyMembers(familyId)).filter((m) => m.role === "caregiver");
  await Promise.allSettled(
    caregivers.map((c) => {
      const lang = asLang(c.language);
      return sendPush([c.id], { title: t(lang, "app_name"), body: build(lang).text, url, lang });
    }),
  );
}

/** Record an alert once (dedupe) and notify caregivers. Returns false if it was already sent. */
export async function raiseAlert(
  familyId: string,
  kind: string,
  dedupeKey: string,
  payload: Record<string, unknown>,
  build: Parameters<typeof alertCaregivers>[1],
): Promise<boolean> {
  const { data, error } = await db()
    .from("alerts")
    .upsert({ family_id: familyId, kind, dedupe_key: dedupeKey, payload }, { onConflict: "family_id,dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (error || !data || data.length === 0) return false;
  await alertCaregivers(familyId, build);
  return true;
}

export function missedAlertBuilder(parentName: string, slot: { slot: string; scheduled_at: string }, meds: { name: string; name_hi?: string | null; strength?: string | null }[]) {
  return (lang: Lang) => {
    const time = formatTime(lang, istTime(new Date(slot.scheduled_at)));
    const medsText = meds.map((m) => medLabel(lang, m)).join(", ");
    return {
      text: t(lang, "missed_alert", { parent: parentName, slot: slotName(lang, slot.slot), time, meds: medsText }),
    };
  };
}
