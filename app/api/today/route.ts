import { handle, requireMember } from "@/lib/auth";
import { parentOf, todayView } from "@/lib/doses";
import { asLang, t } from "@/lib/i18n";
import { reminderSpeech } from "@/lib/notify";
import { db, signedUrls } from "@/lib/supabase";
import { expiryStatus } from "@/lib/expiry";
import { riskMessage } from "@/lib/risk";
import { matchMedicine } from "@/lib/catalog";

/** Parent's Today screen data (also cached offline by the service worker). */
export const GET = handle(async (req: Request) => {
  const me = await requireMember(req);
  const [view, parent] = await Promise.all([todayView(me.family_id), parentOf(me.family_id)]);
  const lang = asLang(me.language);
  const due = view.slots.find((s) => s.status === "due") ?? null;

  // Expired / expiring strips in the box → banners
  const { data: strips } = await db().from("stock_items").select("*, medicine:medicines(display_name, generic_name, form)").eq("family_id", me.family_id);
  const banners = [];
  const paths: string[] = [];
  for (const s of strips ?? []) {
    const st = expiryStatus(s.expiry_date, view.today);
    if (st.status !== "expired" && st.status !== "soon") continue;
    const name = s.medicine?.display_name ?? s.name_read ?? "?";
    const match = matchMedicine(s.medicine?.generic_name ?? name);
    const p = s.thumb_path ?? s.image_paths?.[0];
    if (p) paths.push(p);
    banners.push({
      stock_id: s.id,
      name,
      name_hi: match?.item.name_hi ?? null,
      status: st.status,
      days_left: st.days_left,
      expiry_date: s.expiry_date,
      photo_path: p ?? null,
      risk: riskMessage({ status: st.status, daysLeft: st.days_left, form: s.medicine?.form ?? match?.item.form, medClass: match?.item.class, lang }),
    });
  }
  const urls = await signedUrls(paths);
  return Response.json({
    ...view,
    family: { is_demo: view.family.is_demo, virtual_now: view.family.virtual_now },
    due_scheduled_at: due?.scheduled_at ?? null,
    due_speech: due && parent ? reminderSpeech(lang, parent.display_name, due, due.meds) : null,
    parent_name: parent?.display_name ?? "",
    banners: banners.map((b) => ({ ...b, photo: b.photo_path ? urls[b.photo_path] ?? null : null, expired_text: b.status === "expired" ? t(lang, "expired_on_dose") : null })),
  });
});
