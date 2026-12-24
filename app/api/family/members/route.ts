import { z } from "zod";
import { handle, HttpError } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";

const Body = z.object({ code: z.string().trim().regex(/^\d{6}$/) });

/** Who is in this family (first names + roles only), so a returning user can pick themselves. */
export const POST = handle(async (req: Request) => {
  const { code } = await jsonBody(req, Body);
  const { data: family } = await db().from("families").select("id, is_demo").eq("code", code).maybeSingle();
  if (!family) throw new HttpError(404, "code_not_found");
  if (family.is_demo) throw new HttpError(403, "use_demo_login");
  const { data } = await db().from("members").select("id, role, display_name").eq("family_id", family.id).order("created_at");
  return Response.json({ members: data ?? [] });
});
