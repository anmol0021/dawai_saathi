import "server-only";
import { db, uploadPhoto } from "./supabase";
import type { Member } from "./auth";
import { asLang, Lang, t } from "./i18n";
import { downloadMedia, sendButtons, sendText } from "./whatsapp";
import { matchIntent } from "./intent";
import { understandDoseReply } from "./voice";
import { familyNow, getFamily, latestOpenDose, respondToSlot } from "./doses";
import { aiQuotaOk, callGemini, imagePart } from "./gemini";
import { PRESCRIPTION_PROMPT, STRIP_PROMPT } from "./prompts";
import { PrescriptionResult, StripResult } from "./schemas";
import { decideStrip } from "./strip";
import { istDate } from "./ist";
import { alertCaregivers } from "./notify";
import { rid } from "./api";

/* eslint-disable @typescript-eslint/no-explicit-any */
type WaMessage = any;

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "";

export async function processWebhook(body: any) {
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value ?? {};
      for (const st of value.statuses ?? []) {
        await db().from("wa_messages").update({ status: st.status }).eq("wa_message_id", st.id);
      }
      for (const msg of value.messages ?? []) {
        try {
          await handleMessage(msg);
        } catch (e) {
          console.error("wa handle error", (e as Error).message);
        }
      }
    }
  }
}

async function handleMessage(msg: WaMessage) {
  const from = `+${msg.from}`;
  const { data: member } = await db().from("members").select("*").eq("whatsapp_number", from).maybeSingle();

  // De-duplicate Meta retries: the inbound row's wa_message_id is unique
  const { data: inserted } = await db()
    .from("wa_messages")
    .upsert({ member_id: member?.id ?? null, direction: "in", wa_message_id: msg.id, type: msg.type, payload: msg }, { onConflict: "wa_message_id", ignoreDuplicates: true })
    .select("id");
  if (!inserted || inserted.length === 0) return;
  const inboundId = inserted[0].id as number;

  const text: string = msg.text?.body ?? "";
  const join = text.trim().match(/^join\s+(\d{6})(?:\s+([a-f0-9]{6}))?\s*$/i);
  if (join) return handleJoin(from, join[1], join[2]);

  if (!member) {
    await sendText(from, t("hi", "wa_unknown", { url: appUrl() }));
    return;
  }
  const me = member as Member;
  const lang = asLang(me.language);
  await db().from("members").update({ last_inbound_at: new Date().toISOString() }).eq("id", me.id);

  const reply = (s: string) => sendText(from, s, { memberId: me.id });

  // Button taps: interactive reply (free-form) or template quick reply
  const buttonId: string | undefined = msg.interactive?.button_reply?.id ?? msg.button?.payload;
  if (buttonId) return handleButton(me, lang, buttonId, reply);

  if (msg.type === "text") {
    if (/^(help|madad|मदद|menu|hi|hello|namaste|नमस्ते)\b/i.test(text.trim())) return reply(t(lang, "wa_help"));
    return handleDoseReply(me, lang, { transcript: text }, "whatsapp_text", reply);
  }
  if (msg.type === "audio") {
    const media = await downloadMedia(msg.audio.id);
    if (!media || media.bytes.length > 1_000_000) return reply(t(lang, "not_understood"));
    return handleDoseReply(me, lang, { audio: { bytes: media.bytes, mime: media.mime } }, "whatsapp_voice", reply);
  }
  if (msg.type === "image") {
    const caption: string = msg.image?.caption ?? "";
    const media = await downloadMedia(msg.image.id);
    if (!media) return reply(t(lang, "photo_unclear"));
    if (!(await aiQuotaOk(me.family_id))) return reply(t(lang, "ai_busy"));
    if (me.role === "caregiver" && /parcha|parchi|पर्चा|पर्ची|prescription|rx/i.test(caption)) return handlePrescription(me, lang, media.bytes, media.mime, reply);
    return handleStripCheck(me, lang, media.bytes, media.mime, inboundId, from, reply);
  }
  return reply(t(lang, "wa_help"));
}

async function handleJoin(from: string, code: string, shortId?: string) {
  const { data: fam } = await db().from("families").select("id").eq("code", code).maybeSingle();
  if (!fam) return sendText(from, t("hi", "wa_join_bad"));
  const { data: members } = await db().from("members").select("*").eq("family_id", fam.id).order("created_at");
  const list = (members ?? []) as Member[];
  const target =
    (shortId && list.find((m) => m.id.startsWith(shortId.toLowerCase()))) ||
    list.find((m) => m.role === "parent" && !m.whatsapp_number) ||
    list.find((m) => !m.whatsapp_number);
  if (!target) return sendText(from, t("hi", "wa_join_bad"));
  await db().from("members").update({ whatsapp_number: null }).eq("whatsapp_number", from); // a number belongs to one member
  await db().from("members").update({ whatsapp_number: from, last_inbound_at: new Date().toISOString() }).eq("id", target.id);
  const lang = asLang(target.language);
  return sendText(from, t(lang, "wa_welcome", { name: target.display_name }), { memberId: target.id });
}

async function applyDose(me: Member, lang: Lang, doseId: string, status: "taken" | "not_taken" | "later", source: string, reply: (s: string) => unknown) {
  const r = await respondToSlot({ doseId, familyId: me.family_id, status, source });
  if (!r.ok) return reply(t(lang, "wa_no_pending"));
  if (r.updated === 0 && r.already) {
    const label = { taken: t(lang, "taken"), not_taken: t(lang, "not_taken"), missed: lang === "hi" ? "छूट गई" : "missed" }[r.already as "taken"] ?? r.already;
    return reply(t(lang, "wa_already", { status: label }));
  }
  if (status === "taken") return reply(t(lang, "recorded_thanks"));
  if (status === "later") return reply(t(lang, "wa_snoozed"));
  await alertCaregivers(me.family_id, (l) => ({ text: `⚠️ ${me.display_name}: ${t(l, "not_taken")}` }));
  return reply(t(lang, "wa_not_taken_ack"));
}

async function handleButton(me: Member, lang: Lang, id: string, reply: (s: string) => unknown) {
  const [action, ref] = id.split(":");
  if (action === "taken" || action === "later" || action === "not") {
    if (me.role !== "parent") return reply(t(lang, "wa_help"));
    return applyDose(me, lang, ref, action === "not" ? "not_taken" : action, "whatsapp_button", reply);
  }
  if (action === "add") {
    const { data: row } = await db().from("wa_messages").select("payload, member_id").eq("id", Number(ref)).maybeSingle();
    const pending = row?.payload?.pending_stock;
    if (!pending || row?.member_id !== me.id) return reply(t(lang, "wa_help"));
    const { error } = await db().from("stock_items").insert({ ...pending, family_id: me.family_id, confirmed_by_caregiver: true });
    if (!error) await db().from("wa_messages").update({ payload: { ...row!.payload, pending_stock: null } }).eq("id", Number(ref));
    return reply(error ? t(lang, "ai_busy") : t(lang, "wa_added"));
  }
  if (action === "noadd") return reply("👍");
  return reply(t(lang, "wa_help"));
}

async function handleDoseReply(
  me: Member,
  lang: Lang,
  input: { transcript?: string; audio?: { bytes: Buffer; mime: string } },
  source: "whatsapp_text" | "whatsapp_voice",
  reply: (s: string) => unknown,
) {
  if (me.role !== "parent") return reply(t(lang, "wa_help"));
  const local = input.transcript ? matchIntent(input.transcript) : null;
  const open = await latestOpenDose(me.family_id);
  if (!open) return reply(local ? t(lang, "wa_no_pending") : t(lang, "wa_help"));
  const r = local
    ? { intent: local }
    : await understandDoseReply({ transcript: input.transcript, audio: (await aiQuotaOk(me.family_id)) ? input.audio : null, familyId: me.family_id });
  if (r.intent === "unclear") return reply(t(lang, "not_understood"));
  return applyDose(me, lang, open.id, r.intent, source, reply);
}

async function handleStripCheck(me: Member, lang: Lang, bytes: Buffer, mime: string, inboundId: number, from: string, reply: (s: string) => unknown) {
  const today = istDate(familyNow(await getFamily(me.family_id)));
  const ai = await callGemini({ kind: "strip", schema: StripResult, prompt: STRIP_PROMPT, parts: [imagePart(bytes, mime)], familyId: me.family_id, confidenceOf: (d) => d.expiry_confidence });
  const d = decideStrip(ai, lang, today);
  if (d.fallback_required) {
    const manual = t(lang, "wa_manual_link", { url: `${appUrl()}/caregiver/strip` });
    return reply(`${d.message}\n\n${me.role === "caregiver" ? manual : t(lang, "check_result_unknown")}`);
  }
  const icon = d.status === "expired" ? "🔴" : d.status === "soon" ? "🟡" : "🟢";
  const lines = [`${icon} ${d.speech}`, d.message];
  if (d.risk) {
    lines.push("", d.risk.text);
    if (d.risk.source_url) lines.push(`${t(lang, "source")}: ${d.risk.source_title} — ${d.risk.source_url}`);
    lines.push(d.risk.ask_professional);
  }
  await reply(lines.join("\n"));

  if (me.role === "caregiver" && d.parsed?.date) {
    const path = await uploadPhoto(`${me.family_id}/strip/wa-${Date.now()}-${rid()}.jpg`, bytes, mime);
    const pending_stock = {
      name_read: d.ai?.name_read ?? null,
      batch: d.ai?.batch ?? null,
      image_paths: [path],
      thumb_path: path,
      expiry_date: d.parsed.date,
      expiry_raw_text: d.ai?.expiry_raw ?? null,
      expiry_source: "photo_ai",
      expiry_confidence: d.ai?.expiry_confidence ?? null,
      expiry_bbox: d.ai?.expiry_box_2d ?? null,
    };
    const { data: row } = await db().from("wa_messages").select("payload").eq("id", inboundId).single();
    await db().from("wa_messages").update({ payload: { ...row!.payload, pending_stock } }).eq("id", inboundId);
    await sendButtons(from, t(lang, "wa_add_to_box"), [
      { id: `add:${inboundId}`, title: t(lang, "yes") },
      { id: `noadd:${inboundId}`, title: t(lang, "no") },
    ], { memberId: me.id });
  }
}

async function handlePrescription(me: Member, lang: Lang, bytes: Buffer, mime: string, reply: (s: string) => unknown) {
  const path = await uploadPhoto(`${me.family_id}/rx/wa-${Date.now()}-${rid()}.jpg`, bytes, mime);
  const ai = await callGemini({ kind: "prescription", schema: PrescriptionResult, prompt: PRESCRIPTION_PROMPT, parts: [imagePart(bytes, mime)], familyId: me.family_id });
  if (!ai.ok || !ai.data?.readable || ai.data.medicines.length === 0) return reply(t(lang, ai.ok ? "photo_unclear" : "ai_busy"));
  const { data: rx } = await db().from("prescriptions").insert({ family_id: me.family_id, image_path: path, ai_output: ai.data }).select("id").single();
  return reply(t(lang, "wa_prescription_link", { url: `${appUrl()}/caregiver/prescription?draft=${rx!.id}` }));
}
