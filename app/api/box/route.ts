import { handle, requireMember } from "@/lib/auth";
import { bestStrip, familyNow, getFamily, type MedicineRow, type StockRow } from "@/lib/doses";
import { db, signedUrls } from "@/lib/supabase";
import { expiryStatus } from "@/lib/expiry";
import { istDate } from "@/lib/ist";
import { asLang } from "@/lib/i18n";
import { riskMessage } from "@/lib/risk";
import { matchMedicine } from "@/lib/catalog";

/** Medicine box: medicines with their strips (earliest-expiry first), statuses and sourced warnings. */
export const GET = handle(async (req: Request) => {
  const me = await requireMember(req);
  const lang = asLang(me.language);
  const today = istDate(familyNow(await getFamily(me.family_id)));
  const [{ data: meds }, { data: strips }, { data: rxs }] = await Promise.all([
    db().from("medicines").select("*").eq("family_id", me.family_id).eq("active", true).order("created_at"),
    db().from("stock_items").select("*").eq("family_id", me.family_id).order("expiry_date", { ascending: true, nullsFirst: false }),
    db().from("prescriptions").select("id, image_path").eq("family_id", me.family_id),
  ]);
  const paths = [
    ...((strips ?? []) as StockRow[]).flatMap((s) => [s.thumb_path ?? s.image_paths[0], s.image_paths[0]]),
    ...(rxs ?? []).map((r) => r.image_path),
  ].filter(Boolean) as string[];
  const urls = await signedUrls(paths);
  const rxUrl = new Map((rxs ?? []).map((r) => [r.id, urls[r.image_path] ?? null]));

  const stripView = (s: StockRow, form?: string | null, cls?: string | null) => {
    const st = expiryStatus(s.expiry_date, today);
    return {
      id: s.id,
      medicine_id: s.medicine_id,
      name_read: s.name_read,
      expiry_date: s.expiry_date,
      expiry_raw_text: s.expiry_raw_text,
      expiry_source: s.expiry_source,
      expiry_confidence: s.expiry_confidence,
      expiry_bbox: s.expiry_bbox,
      status: st.status,
      days_left: st.days_left,
      thumb: urls[s.thumb_path ?? s.image_paths[0]] ?? null,
      photo: urls[s.image_paths[0]] ?? null,
      risk: riskMessage({ status: st.status, daysLeft: st.days_left, form, medClass: cls, lang }),
    };
  };

  const all = (strips ?? []) as StockRow[];
  const medicines = ((meds ?? []) as MedicineRow[]).map((m) => {
    const match = matchMedicine(m.generic_name ?? m.display_name);
    const own = all.filter((s) => s.medicine_id === m.id);
    const use = bestStrip(own, today);
    return {
      ...m,
      name_hi: match?.item.name_hi ?? null,
      prescription_image: m.prescription_id ? rxUrl.get(m.prescription_id) ?? null : null,
      use_first_strip_id: own.length > 1 ? use?.id ?? null : null,
      strips: own.map((s) => stripView(s, m.form, match?.item.class)),
    };
  });
  const unlinked = all.filter((s) => !s.medicine_id).map((s) => {
    const match = matchMedicine(s.name_read);
    return { ...stripView(s, match?.item.form, match?.item.class), suggested_medicine_id: suggestLink(s, (meds ?? []) as MedicineRow[]) };
  });
  return Response.json({ today, medicines, unlinked });
});

function suggestLink(s: StockRow, meds: MedicineRow[]): string | null {
  const a = matchMedicine(s.name_read)?.item.generic;
  if (!a) return null;
  return meds.find((m) => (m.generic_name ?? matchMedicine(m.display_name)?.item.generic) === a)?.id ?? null;
}
