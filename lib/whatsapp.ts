import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./supabase";

// Meta WhatsApp Cloud API (free test number). Every function is best-effort and never throws:
// WhatsApp failing must never block Web Push or the app.

const WINDOW_MS = 24 * 3600_000;

export const waConfigured = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
const base = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || "v23.0"}`;
const toWa = (e164: string) => e164.replace(/[^\d]/g, ""); // API wants digits only

export function inWindow(lastInboundAt: string | null | undefined, now = new Date()): boolean {
  return Boolean(lastInboundAt) && now.getTime() - new Date(lastInboundAt!).getTime() < WINDOW_MS;
}

export function verifySignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface SendCtx {
  memberId?: string | null;
  doseEventId?: string | null;
}

async function send(to: string, body: Record<string, unknown>, ctx: SendCtx = {}): Promise<string | null> {
  if (!waConfigured()) return null;
  try {
    const res = await fetch(`${base()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: toWa(to), ...body }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = await res.json().catch(() => ({}));
    const id: string | null = json?.messages?.[0]?.id ?? null;
    await db().from("wa_messages").insert({
      member_id: ctx.memberId ?? null,
      direction: "out",
      wa_message_id: id,
      type: String(body.type),
      dose_event_id: ctx.doseEventId ?? null,
      payload: res.ok ? body : { request: body, error: json?.error ?? json },
      status: res.ok ? "sent" : "failed",
    });
    if (!res.ok) console.error("whatsapp send failed", res.status, JSON.stringify(json?.error ?? json).slice(0, 300));
    return id;
  } catch (e) {
    console.error("whatsapp send error", (e as Error).message);
    return null;
  }
}

export const sendText = (to: string, text: string, ctx?: SendCtx) =>
  send(to, { type: "text", text: { body: text.slice(0, 4096), preview_url: true } }, ctx);

export const sendImage = (to: string, link: string, caption: string, ctx?: SendCtx) =>
  send(to, { type: "image", image: { link, caption: caption.slice(0, 1024) } }, ctx);

export const sendAudio = (to: string, link: string, ctx?: SendCtx) => send(to, { type: "audio", audio: { link } }, ctx);

/** Up to 3 reply buttons; titles max 20 chars; ids are returned to us when tapped. */
export const sendButtons = (to: string, body: string, buttons: { id: string; title: string }[], ctx?: SendCtx) =>
  send(
    to,
    {
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: body.slice(0, 1024) },
        action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) },
      },
    },
    ctx,
  );

/** Approved template (needed outside the 24 h window). Quick-reply payloads let us map taps back to doses. */
export const sendTemplate = (
  to: string,
  name: string,
  lang: string,
  params: string[],
  quickReplyPayloads: string[] = [],
  ctx?: SendCtx,
) =>
  send(
    to,
    {
      type: "template",
      template: {
        name,
        language: { code: lang },
        components: [
          { type: "body", parameters: params.map((p) => ({ type: "text", text: p })) },
          ...quickReplyPayloads.map((payload, i) => ({
            type: "button",
            sub_type: "quick_reply",
            index: String(i),
            parameters: [{ type: "payload", payload }],
          })),
        ],
      },
    },
    ctx,
  );

/** Download incoming media (voice notes, photos). */
export async function downloadMedia(mediaId: string): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!waConfigured()) return null;
  try {
    const auth = { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };
    const meta = await fetch(`${base()}/${mediaId}`, { headers: auth }).then((r) => r.json());
    if (!meta?.url) return null;
    const res = await fetch(meta.url, { headers: auth });
    if (!res.ok) return null;
    return { bytes: Buffer.from(await res.arrayBuffer()), mime: meta.mime_type ?? res.headers.get("content-type") ?? "application/octet-stream" };
  } catch {
    return null;
  }
}

export const waMeLink = (text: string) => {
  const n = (process.env.WHATSAPP_BOT_NUMBER ?? "").replace(/[^\d]/g, "");
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
};
