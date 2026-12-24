import { handle, HttpError, requireMember } from "@/lib/auth";
import { db, signedUrl } from "@/lib/supabase";
import { processPrescription } from "@/lib/prescription";
import { verifyPrescriptionNames } from "@/lib/verifyNames";
import { PrescriptionResult } from "@/lib/schemas";

/** Load a draft prescription (e.g. one sent on WhatsApp) for the confirmation screen. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req, "caregiver");
  const { id } = await ctx.params;
  const { data: rx } = await db().from("prescriptions").select("*").eq("id", id).eq("family_id", me.family_id).maybeSingle();
  if (!rx) throw new HttpError(404, "not_found");
  const parsed = PrescriptionResult.safeParse(rx.ai_output);
  return Response.json({
    prescription_id: rx.id,
    status: rx.status,
    image_url: await signedUrl(rx.image_path),
    ok: parsed.success && parsed.data.readable,
    lines: parsed.success ? await verifyPrescriptionNames(processPrescription(parsed.data)) : [],
  });
});
