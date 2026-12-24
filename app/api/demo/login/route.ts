import { z } from "zod";
import { handle, issueDeviceToken, requireDemoKey } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";
import { ensureDemoFamily } from "@/lib/seed";

const Body = z.object({ role: z.enum(["parent", "caregiver"]), key: z.string() });

/** README test links: log this device in as the demo parent or caregiver. */
export const POST = handle(async (req: Request) => {
  const b = await jsonBody(req, Body);
  requireDemoKey(req, b.key);
  const familyId = await ensureDemoFamily();
  const { data: member } = await db().from("members").select("*").eq("family_id", familyId).eq("role", b.role).order("created_at").limit(1).single();
  const token = await issueDeviceToken(member!.id);
  return Response.json({ member, token });
});
