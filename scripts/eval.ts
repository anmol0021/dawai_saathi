// AI accuracy eval over the synthetic test set.
// Usage: npm run eval            (needs GEMINI_API_KEY in .env.local)
// test-assets/expected.json format:
// {
//   "strips": [ { "file": "strip1.jpg", "expiry": "2027-03-31" | null, "note": "embossed foil" } ],
//   "prescriptions": [ { "file": "rx1.jpg", "medicines": [ { "name": "Glycomet", "slots": ["morning","night"] } ] } ]
// }
// "expiry": null means the correct behaviour is to FALL BACK to manual (e.g. cut strip).
import { config } from "dotenv";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

config({ path: ".env.local" });

type StripCase = { file: string; expiry: string | null; note?: string };
type RxCase = { file: string; medicines: { name: string; slots: string[] }[] };

async function main() {
  const { callGemini, imagePart } = await import("../lib/gemini");
  const { STRIP_PROMPT, PRESCRIPTION_PROMPT } = await import("../lib/prompts");
  const { StripResult, PrescriptionResult } = await import("../lib/schemas");
  const { decideStrip } = await import("../lib/strip");
  const { processPrescription } = await import("../lib/prescription");
  const { istDate } = await import("../lib/ist");

  const dir = "test-assets";
  const expectedPath = path.join(dir, "expected.json");
  if (!existsSync(expectedPath)) throw new Error("test-assets/expected.json not found");
  const expected = JSON.parse(readFileSync(expectedPath, "utf8")) as { strips?: StripCase[]; prescriptions?: RxCase[] };
  const mime = (f: string) => (f.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
  const today = istDate();

  // ---- strips ----
  const strips = expected.strips ?? [];
  let correct = 0, correctFallback = 0, wrongDate = 0, missedFallback = 0;
  const lat: number[] = [];
  console.log(`\nSTRIPS (${strips.length})`);
  for (const c of strips) {
    const bytes = readFileSync(path.join(dir, c.file));
    const ai = await callGemini({ kind: "strip", schema: StripResult, prompt: STRIP_PROMPT, parts: [imagePart(bytes, mime(c.file))] });
    lat.push(ai.latency_ms);
    const d = decideStrip(ai, "en", today);
    const got = d.fallback_required ? null : d.parsed?.date ?? null;
    let verdict: string;
    if (c.expiry === null) {
      if (got === null) {
        correctFallback++;
        verdict = "✓ fell back (expected)";
      } else {
        wrongDate++;
        verdict = `✗ gave ${got}, expected fallback`;
      }
    } else if (got === c.expiry) {
      correct++;
      verdict = "✓ correct";
    } else if (got === null) {
      missedFallback++;
      verdict = `~ fell back (safe), suggestion ${d.parsed?.date ?? "-"}`;
    } else {
      wrongDate++;
      verdict = `✗ WRONG ${got} vs ${c.expiry}`;
    }
    console.log(`  ${c.file.padEnd(22)} raw=${JSON.stringify(d.ai?.expiry_raw ?? null).padEnd(22)} conf=${(d.ai?.expiry_confidence ?? 0).toFixed(2)} ${ai.latency_ms} ms  ${verdict}${c.note ? `  (${c.note})` : ""}`);
  }
  if (strips.length) {
    const withDate = strips.filter((s) => s.expiry !== null).length;
    console.log(`  → expiry read correctly: ${correct}/${withDate}; safe fallbacks: ${missedFallback}; expected fallbacks honoured: ${correctFallback}/${strips.length - withDate}; WRONG dates shown: ${wrongDate}`);
    console.log(`  → avg latency ${Math.round(lat.reduce((a, b) => a + b, 0) / lat.length)} ms`);
  }

  // ---- prescriptions ----
  const rxs = expected.prescriptions ?? [];
  let medTotal = 0, nameOk = 0, slotsOk = 0, flagged = 0;
  const rxLat: number[] = [];
  console.log(`\nPRESCRIPTIONS (${rxs.length})`);
  for (const c of rxs) {
    const bytes = readFileSync(path.join(dir, c.file));
    const ai = await callGemini({ kind: "prescription", schema: PrescriptionResult, prompt: PRESCRIPTION_PROMPT, parts: [imagePart(bytes, mime(c.file))] });
    rxLat.push(ai.latency_ms);
    const lines = ai.data ? processPrescription(ai.data) : [];
    console.log(`  ${c.file} (${ai.latency_ms} ms) → ${lines.length} lines${ai.ok ? "" : ` [${ai.error}]`}`);
    for (const exp of c.medicines) {
      medTotal++;
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const line = lines.find((l) => norm(l.name_as_written).includes(norm(exp.name)) || norm(exp.name).includes(norm(l.display_name)));
      const nm = Boolean(line);
      const sl = Boolean(line && JSON.stringify([...line.slots].sort()) === JSON.stringify([...exp.slots].sort()));
      if (nm) nameOk++;
      if (sl) slotsOk++;
      if (line?.needs_confirmation) flagged++;
      console.log(`    ${exp.name.padEnd(16)} name ${nm ? "✓" : "✗"}  slots ${sl ? "✓" : "✗"} ${line ? `(${line.slots.join(",") || "-"}${line.needs_confirmation ? ", flagged: " + line.reasons.join("/") : ""})` : ""}`);
    }
  }
  if (rxs.length) {
    console.log(`  → names ${nameOk}/${medTotal}, slots ${slotsOk}/${medTotal}, flagged for human check ${flagged}`);
    console.log(`  → avg latency ${Math.round(rxLat.reduce((a, b) => a + b, 0) / rxLat.length)} ms`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
