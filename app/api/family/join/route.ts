import { z } from "zod";
import { handle, HttpError, issueDeviceToken } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";

const Body = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
  role: z.enum(["parent", "caregiver"]),
  display_name: z.string().trim().max(40).optional(),
  language: z.enum(["hi", "en"]).optional(),
});

/** Join with the 6-digit family code. Parent → logs into the parent profile; caregiver → new caregiver (e.g. a sibling). */
export const POST = handle(async (req: Request) => {
  const b = await jsonBody(req, Body);
  const { data: family } = await db().from("families").select("id, is_demo").eq("code", b.code).maybeSingle();
  if (!family) throw new HttpError(404, "code_not_found");
  if (family.is_demo) throw new HttpError(403, "use_demo_login");

  let member;
  if (b.role === "parent") {
    const { data } = await db().from("members").select("*").eq("family_id", family.id).eq("role", "parent").single();
    member = data;
    if (b.language && member) {
      await db().from("members").update({ language: b.language }).eq("id", member.id);
      member.language = b.language;
    }
  } else {
    if (!b.display_name) throw new HttpError(400, "name_required");
    const { data, error } = await db()
      .from("members")
      .insert({ family_id: family.id, role: "caregiver", display_name: b.display_name, language: b.language ?? "hi" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    member = data;
  }
  if (!member) throw new HttpError(404, "member_not_found");
  const token = await issueDeviceToken(member.id);
  return Response.json({ member, token });
});
