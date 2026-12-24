import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";
import { aiQuotaOk, imagePart } from "@/lib/gemini";
import { recheckNames } from "@/lib/verifyNames";
import type { ProcessedLine } from "@/lib/prescription";

export const maxDuration = 60;

const Body = z.object({
  lines: z
    .array(
      z.object({
        line: z.number().int().min(0).max(30),
        read_as: z.string().max(120),
        box_2d: z.array(z.number()).length(4).nullable(),
        candidates: z.array(z.object({ display: z.string().max(80), composition: z.string().max(120).nullable() })).max(5),
      }),
    )
    .max(20),
});

/** Background "second look" for names not found in the brand list: AI re-reads the handwriting and picks a real candidate or none. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireMember(req, "caregiver");
  const { id } = await ctx.params;
  const b = await jsonBody(req, Body);
  const { data: rx } = await db().from("prescriptions").select("image_path").eq("id", id).eq("family_id", me.family_id).maybeSingle();
  if (!rx) throw new HttpError(404, "not_found");
  if (!b.lines.length || !(await aiQuotaOk(me.family_id))) return Response.json({ suggestions: [] });
  const { data: file } = await db().storage.from("photos").download(rx.image_path);
  if (!file) return Response.json({ suggestions: [] });
  const bytes = Buffer.from(await file.arrayBuffer());
  // rebuild minimal lines at their original indexes
  const lines: ProcessedLine[] = [];
  for (const l of b.lines)
    lines[l.line] = { name_as_written: l.read_as, bbox: l.box_2d, candidates: l.candidates, verified: null, reasons: ["name_not_found"] } as unknown as ProcessedLine;
  await recheckNames(lines, imagePart(bytes, file.type || "image/jpeg"), me.family_id);
  const suggestions = b.lines.map((l) => ({ line: l.line, suggestion: lines[l.line]?.suggestion ?? null }));
  return Response.json({ suggestions });
});
