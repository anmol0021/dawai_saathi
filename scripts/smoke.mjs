// End-to-end smoke test against a running server. Usage: node scripts/smoke.mjs http://localhost:3000
import { readFileSync } from "node:fs";
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
const BASE = process.argv[2] || "http://localhost:3000";
const KEY = process.env.DEMO_KEY;
const j = async (path, { token, json, form, method } = {}) => {
  const t = Date.now();
  const res = await fetch(BASE + path, {
    method: method || (json || form ? "POST" : "GET"),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(json ? { "Content-Type": "application/json" } : {}) },
    body: json ? JSON.stringify(json) : form,
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ms: Date.now() - t, body };
};
const img = (p, name = "image") => {
  const fd = new FormData();
  fd.append(name, new Blob([readFileSync(p)], { type: "image/jpeg" }), "x.jpg");
  return fd;
};
const log = (label, r, pick) => console.log(`${r.status === 200 ? "✓" : "✗"} ${label} [${r.status}, ${r.ms} ms]`, pick ? JSON.stringify(pick(r.body)) : "");

const C = (await j("/api/demo/login", { json: { role: "caregiver", key: KEY } })).body.token;
const P = (await j("/api/demo/login", { json: { role: "parent", key: KEY } })).body.token;
console.log("logged in:", Boolean(C), Boolean(P));
await j("/api/demo/reset", { json: { key: KEY } });

let r = await j("/api/prescription/parse", { token: C, form: img("test-assets/synthetic/rx_printed.jpg") });
log("prescription parse", r, (b) => ({ ok: b.ok, err: b.error, latency: b.latency_ms, lines: b.lines?.map((l) => `${l.display_name} | ${l.slots.join("+") || (l.as_needed ? "SOS" : "-")} | ${l.food_relation} | ${l.duration_days ?? "ongoing"}d | conf ${l.ai_confidence} | ${l.needs_confirmation ? "CHECK:" + l.reasons.join("/") : "ok"}`) }));

for (const f of ["strip_clear", "strip_cut", "strip_expired"]) {
  const fd = img(`test-assets/synthetic/${f}.jpg`);
  fd.append("lang", "hi");
  r = await j("/api/strip/read", { token: C, form: fd });
  log(`strip ${f}`, r, (b) => ({ raw: b.ai?.expiry_raw, conf: b.ai?.expiry_confidence, date: b.parsed?.date, status: b.status, fallback: b.fallback_reason, speech: b.speech, ai_err: b.ai_error, latency: b.latency_ms }));
}

for (const t of ["haan le li bhai", "abhi nahi baad mein", "kal shayad le lunga, abhi chai pi raha hoon"]) {
  r = await j("/api/voice/understand", { token: P, json: { kind: "dose_intent", transcript: t } });
  log(`voice "${t}"`, r, (b) => b);
}
r = await j("/api/voice/understand", { token: C, json: { kind: "date", transcript: "मार्च सत्ताईस" } });
log("spoken date", r, (b) => b);

r = await j("/api/demo/simulate", { json: { key: KEY, time: "08:00" } });
log("simulate 08:00", r, (b) => b);
r = await j("/api/today", { token: P });
log("parent today", r, (b) => ({ due: b.due_scheduled_at, speech: b.due_speech, banners: b.banners?.map((x) => `${x.name}:${x.status}`), slots: b.slots?.map((s) => `${s.time} ${s.status} [${s.meds.map((m) => m.name + (m.strip ? ":" + m.strip.status : "")).join(", ")}]`) }));
const dueId = r.body.slots?.find((s) => s.status === "due")?.meds[0].dose_id;
if (dueId) {
  r = await j(`/api/dose/${dueId}/respond`, { token: P, json: { status: "taken", source: "voice" } });
  log("respond taken", r, (b) => b);
}
r = await j("/api/demo/simulate", { json: { key: KEY, time: "21:00" } });
log("simulate 21:00", r, (b) => b.report);
r = await j("/api/demo/simulate", { json: { key: KEY, advance_minutes: 31 } });
log("+31 min", r, (b) => b.report);
r = await j("/api/caregiver/dashboard", { token: C });
log("dashboard", r, (b) => ({ adherence: b.adherence, alerts: b.alerts?.map((a) => a.kind), slots: b.slots?.map((s) => `${s.time} ${s.status}`) }));
r = await j("/api/box", { token: C });
log("box", r, (b) => b.medicines?.map((m) => `${m.display_name}: ${m.strips.map((s) => s.status).join(",")}`));

r = await j("/api/family", { json: { caregiver_name: "Test", parent_name: "Papa", parent_language: "hi" } });
log("create family", r, (b) => ({ code: b.code }));
if (r.body.code) {
  const jr = await j("/api/family/join", { json: { code: r.body.code, role: "parent", language: "hi" } });
  log("parent join", jr, (b) => ({ role: b.member?.role }));
  // clean up the throwaway family (service key from .env.local)
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(process.env.SUPABASE_URL.replace(/\/(rest\/v1\/?)?$/, ""), process.env.SUPABASE_SERVICE_ROLE_KEY);
  await sb.from("families").delete().eq("code", r.body.code);
}
await j("/api/demo/reset", { json: { key: KEY } });
