import { handle, HttpError, requireMember } from "@/lib/auth";
import { imageFiles, rid } from "@/lib/api";
import { aiQuotaOk, callGemini, imagePart } from "@/lib/gemini";
import { STRIP_PROMPT } from "@/lib/prompts";
import { StripResult } from "@/lib/schemas";
import { uploadPhoto } from "@/lib/supabase";
import { decideStrip } from "@/lib/strip";
import { asLang } from "@/lib/i18n";
import { familyNow, getFamily } from "@/lib/doses";
import { istDate } from "@/lib/ist";
import { normBatch } from "@/lib/bill";
import { db } from "@/lib/supabase";

export const maxDuration = 60;

/**
 * 1–2 photos of a strip/box → AI reads printed text → code parses the date and decides.
 * `save=1` uploads the photos (for adding to the box); a quick "check" doesn't store anything.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  const form = await req.formData();
  const imgs = await imageFiles(form, ["image", "image2"]);
  const [thumb] = await imageFiles(form, ["thumb"]);
  if (imgs.length === 0) throw new HttpError(400, "image_required");
  const save = form.get("save") === "1";
  const lang = asLang(String(form.get("lang") ?? me.language));
  const today = istDate(familyNow(await getFamily(me.family_id)));

  let image_paths: string[] = [];
  let thumb_path: string | null = null;
  if (save) {
    const stamp = `${Date.now()}-${rid()}`;
    image_paths = await Promise.all(imgs.map((im, i) => uploadPhoto(`${me.family_id}/strip/${stamp}-${i}.jpg`, im.bytes, im.type)));
    if (thumb) thumb_path = await uploadPhoto(`${me.family_id}/strip/${stamp}-thumb.jpg`, thumb.bytes, thumb.type);
  }

  const ai = (await aiQuotaOk(me.family_id))
    ? await callGemini({
        kind: "strip",
        schema: StripResult,
        prompt: STRIP_PROMPT,
        parts: imgs.map((im) => imagePart(im.bytes, im.type)),
        familyId: me.family_id,
        confidenceOf: (d) => d.expiry_confidence,
      })
    : { ok: false, data: null, error: "rate_limited" as const, latency_ms: 0, model: "" };

  const decision = decideStrip(ai, lang, today);

  // Cut strip? The batch number is usually printed several times along the foil. If another strip
  // in this family's box has the SAME batch and a known date, it has the same expiry (one batch =
  // one expiry date). Offered as a suggestion; a human confirms.
  let batch_match: { stock_id: string; name_read: string | null; batch: string; expiry_date: string } | null = null;
  const b = normBatch(decision.ai?.batch);
  if (decision.fallback_required && b.length >= 3) {
    const { data: others } = await db()
      .from("stock_items")
      .select("id, name_read, batch, expiry_date")
      .eq("family_id", me.family_id)
      .not("batch", "is", null)
      .not("expiry_date", "is", null);
    const hit = (others ?? []).find((o) => normBatch(o.batch) === b);
    if (hit) batch_match = { stock_id: hit.id, name_read: hit.name_read, batch: hit.batch, expiry_date: hit.expiry_date };
  }
  return Response.json({ ...decision, batch_match, image_paths, thumb_path, latency_ms: ai.latency_ms, ai_error: ai.error });
});
