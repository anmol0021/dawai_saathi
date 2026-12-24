// Simulates signed Meta webhooks against a LOCAL server started with WHATSAPP_APP_SECRET=sim-secret on port 3124.
// Lets us test the WhatsApp bot logic without a Meta business account. Cleans up after itself.
import { createHmac } from "node:crypto";
import { config } from "dotenv"; config({ path: ".env.local", quiet: true });
import { createClient } from "@supabase/supabase-js";
const BASE = "http://localhost:3124", SECRET = "sim-secret", PHONE = "919999900001";
const sb = createClient(process.env.SUPABASE_URL.replace(/\/(rest\/v1\/?)?$/, ""), process.env.SUPABASE_SERVICE_ROLE_KEY);
let n = 0;
async function send(message, sign = true) {
  const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: PHONE, id: `wamid.sim.${Date.now()}.${n++}`, timestamp: "0", ...message }] } }] }] });
  const sig = "sha256=" + createHmac("sha256", sign ? SECRET : "wrong").update(body).digest("hex");
  const r = await fetch(BASE + "/api/whatsapp/webhook", { method: "POST", headers: { "x-hub-signature-256": sig, "content-type": "application/json" }, body });
  await new Promise((res) => setTimeout(res, 2500)); // after() work
  return r.status;
}
const KEY = process.env.DEMO_KEY;
await fetch(BASE + "/api/demo/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: KEY }) });
console.log("verify GET:", await (await fetch(`${BASE}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${process.env.WHATSAPP_VERIFY_TOKEN}&hub.challenge=42`)).text());
console.log("bad signature →", await send({ type: "text", text: { body: "hi" } }, false));
const { data: fam } = await sb.from("families").select("id").eq("code", "246810").single();
const { data: parent } = await sb.from("members").select("id, whatsapp_number").eq("family_id", fam.id).eq("role", "parent").single();
const prevNumber = parent.whatsapp_number;
console.log("JOIN →", await send({ type: "text", text: { body: `JOIN 246810 ${parent.id.slice(0, 6)}` } }));
const { data: p2 } = await sb.from("members").select("whatsapp_number,last_inbound_at").eq("id", parent.id).single();
console.log("  parent linked:", p2.whatsapp_number, "window open:", Boolean(p2.last_inbound_at));
await fetch(BASE + "/api/demo/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: KEY, time: "08:00" }) });
console.log("text 'haan le li' →", await send({ type: "text", text: { body: "haan le li" } }));
const { data: doses } = await sb.from("dose_events").select("status, response_source, scheduled_at").eq("family_id", fam.id).eq("status", "taken");
console.log("  doses taken via WhatsApp:", doses.map((d) => d.response_source));
await fetch(BASE + "/api/demo/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: KEY, time: "21:00" }) });
const { data: night } = await sb.from("dose_events").select("id").eq("family_id", fam.id).eq("status", "pending").not("notified_at", "is", null).limit(1);
console.log("button 'later' →", await send({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: `later:${night[0].id}`, title: "बाद में" } } }));
const { data: sn } = await sb.from("dose_events").select("snooze_until").eq("id", night[0].id).single();
console.log("  snoozed until:", sn.snooze_until);
const dupId = `wamid.sim.dup`;
const dupBody = { type: "text", text: { body: "le li" } };
const { count: before } = await sb.from("wa_messages").select("id", { count: "exact", head: true }).eq("wa_message_id", dupId);
for (let i = 0; i < 2; i++) {
  const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: PHONE, id: dupId, timestamp: "0", ...dupBody }] } }] }] });
  await fetch(BASE + "/api/whatsapp/webhook", { method: "POST", headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", SECRET).update(body).digest("hex") }, body });
}
await new Promise((r) => setTimeout(r, 2500));
const { count: after } = await sb.from("wa_messages").select("id", { count: "exact", head: true }).eq("wa_message_id", dupId);
console.log("Meta retry dedupe: rows", before, "→", after);
const { data: inbound } = await sb.from("wa_messages").select("type").eq("member_id", parent.id).eq("direction", "in");
console.log("inbound logged:", inbound.length);
// restore
await sb.from("members").update({ whatsapp_number: prevNumber, last_inbound_at: null }).eq("id", parent.id);
await sb.from("wa_messages").delete().like("wa_message_id", "wamid.sim%");
await fetch(BASE + "/api/demo/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: KEY }) });
console.log("cleaned up");
