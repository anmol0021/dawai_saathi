import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { respondToSlot } from "@/lib/doses";

const Body = z.object({
  status: z.enum(["taken", "not_taken", "later"]),
  source: z.enum(["button", "voice", "caregiver"]).default("button"),
});

/** Mark the whole slot (all medicines due at that time) taken / not taken / later. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req);
  const { id } = await ctx.params;
  const b = await jsonBody(req, Body);
  const source = me.role === "caregiver" ? "caregiver" : b.source;
  const r = await respondToSlot({ doseId: id, familyId: me.family_id, status: b.status, source });
  if (!r.ok) throw new HttpError(404, "dose_not_found");
  return Response.json(r);
});
