import { handle, HttpError, requireMember } from "@/lib/auth";
import { imageFiles } from "@/lib/api";
import { aiQuotaOk, callGemini, imagePart } from "@/lib/gemini";
import { BILL_PROMPT } from "@/lib/prompts";
import { BillResult } from "@/lib/schemas";
import { processBill } from "@/lib/bill";
import { familyNow, getFamily } from "@/lib/doses";
import { istDate } from "@/lib/ist";

export const maxDuration = 60;

/**
 * Chemist bill photo → per-item batch + expiry. Used when a cut strip doesn't show its date.
 * The bill photo is NOT stored (it can contain the customer's name/phone).
 */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  const [img] = await imageFiles(await req.formData(), ["image"]);
  if (!img) throw new HttpError(400, "image_required");
  if (!(await aiQuotaOk(me.family_id))) return Response.json({ ok: false, error: "rate_limited", items: [] });
  const ai = await callGemini({
    kind: "strip",
    schema: BillResult,
    prompt: BILL_PROMPT,
    parts: [imagePart(img.bytes, img.type)],
    familyId: me.family_id,
    confidenceOf: (d) => (d.items.length ? Math.min(...d.items.map((i) => i.confidence)) : null),
  });
  if (!ai.ok || !ai.data) return Response.json({ ok: false, error: ai.error, items: [] });
  if (ai.data.document_type !== "pharmacy_bill")
    return Response.json({ ok: false, error: "not_a_bill", document_type: ai.data.document_type, items: [] });
  const today = istDate(familyNow(await getFamily(me.family_id)));
  return Response.json({ ok: true, latency_ms: ai.latency_ms, items: processBill(ai.data, today) });
});
