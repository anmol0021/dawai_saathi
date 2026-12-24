import { handle, requireMember } from "@/lib/auth";
import { familyMembers, getFamily } from "@/lib/doses";
import { db } from "@/lib/supabase";
import { waMeLink } from "@/lib/whatsapp";

/** Who am I + my family (members without secrets). */
export const GET = handle(async (req: Request) => {
  const me = await requireMember(req);
  const [family, members] = await Promise.all([getFamily(me.family_id), familyMembers(me.family_id)]);
  const { data: subs } = await db().from("push_subscriptions").select("member_id").in("member_id", members.map((m) => m.id));
  const withPush = new Set((subs ?? []).map((s) => s.member_id));
  return Response.json({
    me,
    family: { id: family.id, code: family.is_demo ? null : family.code, is_demo: family.is_demo, virtual_now: family.virtual_now, fast_mode: family.fast_mode },
    members: members.map((m) => ({
      id: m.id,
      role: m.role,
      display_name: m.display_name,
      language: m.language,
      slot_times: m.slot_times,
      whatsapp_linked: Boolean(m.whatsapp_number),
      push_enabled: withPush.has(m.id),
    })),
    wa_join_link: family.is_demo ? null : waMeLink(`JOIN ${family.code}`),
    vapid_public_key: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
  });
});
