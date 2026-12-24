import { handle, HttpError, requireMember } from "@/lib/auth";
import { imageFiles, rid } from "@/lib/api";
import { aiQuotaOk, callGemini, imagePart } from "@/lib/gemini";
import { PRESCRIPTION_PROMPT } from "@/lib/prompts";
import { PrescriptionResult } from "@/lib/schemas";
import { db, signedUrl, uploadPhoto } from "@/lib/supabase";
import { processPrescription } from "@/lib/prescription";

export const maxDuration = 60;

/** Caregiver uploads a prescription photo → AI transcribes → code post-processes → draft for confirmation. */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req, "caregiver");
  const [img] = await imageFiles(await req.formData(), ["image"]);
  if (!img) throw new HttpError(400, "image_required");

  const path = `${me.family_id}/rx/${Date.now()}-${rid()}.jpg`;
  await uploadPhoto(path, img.bytes, img.type);
  const { data: rx, error } = await db().from("prescriptions").insert({ family_id: me.family_id, image_path: path }).select("id").single();
  if (error) throw new Error(error.message);
  const image_url = await signedUrl(path);

  if (!(await aiQuotaOk(me.family_id))) return Response.json({ prescription_id: rx.id, image_url, ok: false, error: "rate_limited", lines: [] });

  const ai = await callGemini({
    kind: "prescription",
    schema: PrescriptionResult,
    prompt: PRESCRIPTION_PROMPT,
    parts: [imagePart(img.bytes, img.type)],
    familyId: me.family_id,
    confidenceOf: (d) => (d.medicines.length ? Math.min(...d.medicines.map((m) => m.confidence)) : null),
  });
  if (!ai.ok || !ai.data) return Response.json({ prescription_id: rx.id, image_url, ok: false, error: ai.error, lines: [] });

  await db().from("prescriptions").update({ ai_output: ai.data }).eq("id", rx.id);
  if (!ai.data.readable || ai.data.medicines.length === 0)
    return Response.json({ prescription_id: rx.id, image_url, ok: false, error: "unreadable", reason: ai.data.reason, lines: [] });

  return Response.json({ prescription_id: rx.id, image_url, ok: true, latency_ms: ai.latency_ms, lines: processPrescription(ai.data) });
});
