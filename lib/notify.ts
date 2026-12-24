import "server-only";
import { asLang, foodText, formatTime, Lang, qtyText, slotName, t } from "./i18n";
import { sendPush } from "./push";
import { inWindow, sendButtons, sendImage, sendTemplate, sendText } from "./whatsapp";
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

const WA_TEMPLATE_LANG: Record<Lang, string> = { hi: "hi", en: "en" };

/** Parent reminder for one slot via Web Push + WhatsApp, independently. */
export async function sendReminder(parent: Member, slot: SlotView, meds: MedView[]) {
  const lang = asLang(parent.language);
  const lines = reminderLines(lang, slot, meds);
  const firstId = meds[0].dose_id;
  const pushP = sendPush([parent.id], {
    title: t(lang, "reminder_title"),
    body: lines.join("\n"),
    url: `/parent/dose/${firstId}`,
    tag: `dose-${slot.scheduled_at}`,
    lang,
    speak: reminderSpeech(lang, parent.display_name, slot, meds),
  });

  const waP = (async () => {
    if (!parent.whatsapp_number) return "no_number";
    const ctx = { memberId: parent.id, doseEventId: firstId };
    if (inWindow(parent.last_inbound_at)) {
      for (const m of meds.slice(0, 3)) {
        if (m.strip_photo) await sendImage(parent.whatsapp_number, m.strip_photo, reminderLines(lang, slot, [m])[0], ctx);
      }
      const expiredWarn = meds.some((m) => m.strip?.status === "expired") ? `\n\n🔴 ${t(lang, "expired_on_dose")}` : "";
      await sendButtons(
        parent.whatsapp_number,
        `${t(lang, "reminder_title")}\n${lines.join("\n")}${expiredWarn}`,
        [
          { id: `taken:${firstId}`, title: lang === "hi" ? "ले ली ✓" : "Taken ✓" },
          { id: `later:${firstId}`, title: lang === "hi" ? "बाद में" : "Later" },
          { id: `not:${firstId}`, title: t(lang, "not_taken") },
        ],
        ctx,
      );
      return "free_form";
    }
    const id = await sendTemplate(
      parent.whatsapp_number,
      `dose_reminder_${lang}`,
      WA_TEMPLATE_LANG[lang],
      [parent.display_name, `${slotName(lang, slot.slot)} ${formatTime(lang, slot.time)}`, meds.map((m) => medLabel(lang, m)).join(", ")],
      [`taken:${firstId}`, `later:${firstId}`, `not:${firstId}`],
      ctx,
    );
    return id ? "template" : "template_failed";
  })();

  const [push, wa] = await Promise.allSettled([pushP, waP]);
  return { push: push.status === "fulfilled" ? push.value : null, wa: wa.status === "fulfilled" ? wa.value : "error" };
}

/** Tell every caregiver in the family, by Web Push and WhatsApp. */
export async function alertCaregivers(
  familyId: string,
  build: (lang: Lang) => { text: string; template?: { name: string; params: string[] } },
  url = "/caregiver",
) {
  const caregivers = (await familyMembers(familyId)).filter((m) => m.role === "caregiver");
  await Promise.allSettled(
    caregivers.map(async (c) => {
      const lang = asLang(c.language);
      const msg = build(lang);
      await sendPush([c.id], { title: t(lang, "app_name"), body: msg.text, url, lang });
      if (!c.whatsapp_number) return;
      if (inWindow(c.last_inbound_at)) await sendText(c.whatsapp_number, msg.text, { memberId: c.id });
      else if (msg.template)
        await sendTemplate(c.whatsapp_number, `${msg.template.name}_${lang}`, WA_TEMPLATE_LANG[lang], msg.template.params, [], { memberId: c.id });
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
      template: { name: "missed_dose_alert", params: [parentName, `${slotName(lang, slot.slot)} ${time}`, medsText] },
    };
  };
}
