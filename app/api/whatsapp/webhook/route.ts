import { after } from "next/server";
import { verifySignature } from "@/lib/whatsapp";
import { processWebhook } from "@/lib/waBot";

export const maxDuration = 60;

/** Meta webhook verification handshake. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN)
    return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return new Response("forbidden", { status: 403 });
}

/** Incoming messages + delivery statuses. Verify signature, answer 200 at once, work in the background. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"))) return new Response("bad signature", { status: 401 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  after(() => processWebhook(body));
  return new Response("ok", { status: 200 });
}
