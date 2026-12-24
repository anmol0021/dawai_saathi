import { z } from "zod";
import { handle, issueDeviceToken } from "@/lib/auth";
import { jsonBody } from "@/lib/api";
import { db } from "@/lib/supabase";
import { DEFAULT_SLOT_TIMES } from "@/lib/schedule";

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Body = z.object({
  caregiver_name: z.string().trim().min(1).max(40),
  caregiver_language: z.enum(["hi", "en"]).default("hi"),
  parent_name: z.string().trim().min(1).max(40),
  parent_language: z.enum(["hi", "en"]).default("hi"),
  slot_times: z.object({ morning: HHMM, afternoon: HHMM, evening: HHMM.optional(), night: HHMM }).partial().optional(),
});

const randomCode = () => String(Math.floor(100000 + Math.random() * 900000));

/** Caregiver creates a family (and the parent's profile). Returns the join code and a device token. */
export const POST = handle(async (req: Request) => {
  const b = await jsonBody(req, Body);
  let family: { id: string; code: string } | null = null;
  for (let i = 0; i < 5 && !family; i++) {
    const code = randomCode();
    if (code === "246810") continue; // reserved for the demo family
    const { data } = await db().from("families").insert({ code }).select("id, code").single();
    family = data;
  }
  if (!family) throw new Error("could not allocate family code");

  const { data: members, error } = await db()
    .from("members")
    .insert([
      // every row must carry the same columns: supabase-js sends missing ones as null in multi-row inserts
      { family_id: family.id, role: "caregiver", display_name: b.caregiver_name, language: b.caregiver_language, slot_times: DEFAULT_SLOT_TIMES },
      {
        family_id: family.id,
        role: "parent",
        display_name: b.parent_name,
        language: b.parent_language,
        slot_times: { ...DEFAULT_SLOT_TIMES, ...(b.slot_times ?? {}) },
      },
    ])
    .select("*");
  if (error) throw new Error(error.message);
  const caregiver = members!.find((m) => m.role === "caregiver")!;
  const token = await issueDeviceToken(caregiver.id);
  return Response.json({ code: family.code, member: caregiver, token });
});
