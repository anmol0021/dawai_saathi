import { z } from "zod";
import { handle, HttpError, requireMember } from "@/lib/auth";
import { imageFiles, jsonBody, rid } from "@/lib/api";
import { db, uploadPhoto } from "@/lib/supabase";
import { endOfMonth, isValidDay, makeDate } from "@/lib/ist";
import { scanFamilyExpiry } from "@/lib/daily";
import { familyNow, getFamily } from "@/lib/doses";
import { istDate } from "@/lib/ist";

const Body = z.object({
  medicine_id: z.string().uuid().nullable().optional(),
  name_read: z.string().trim().max(120).nullable().optional(),
  batch: z.string().max(60).nullable().optional(),
  image_paths: z.array(z.string()).max(2).default([]),
  thumb_path: z.string().nullable().optional(),
  expiry: z
    .object({ year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31).nullable().optional() })
    .nullable(),
  expiry_raw_text: z.string().max(120).nullable().optional(),
  // null = date unknown (e.g. a cut strip with no bill): saved honestly as "unknown", never treated as OK
  expiry_source: z.enum(["photo_ai", "manual_picker", "manual_typed", "manual_voice", "qr", "bill", "batch_match"]).nullable(),
  expiry_confidence: z.number().min(0).max(1).nullable().optional(),
  expiry_bbox: z.array(z.number()).length(4).nullable().optional(),
});

/** Save a strip to the medicine box. Expiry always confirmed by a human before this call. */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  let b: z.infer<typeof Body>;
  const ctype = req.headers.get("content-type") ?? "";
  if (ctype.includes("multipart/form-data")) {
    // Offline-queued manual entries may carry their photo with them
    const form = await req.formData();
    b = Body.parse(JSON.parse(String(form.get("data") ?? "{}")));
    const [img] = await imageFiles(form, ["image"]);
    const [thumb] = await imageFiles(form, ["thumb"]);
    const stamp = `${Date.now()}-${rid()}`;
    if (img) b.image_paths = [await uploadPhoto(`${me.family_id}/strip/${stamp}-0.jpg`, img.bytes, img.type)];
    if (thumb) b.thumb_path = await uploadPhoto(`${me.family_id}/strip/${stamp}-thumb.jpg`, thumb.bytes, thumb.type);
  } else b = await jsonBody(req, Body);

  for (const p of [...b.image_paths, b.thumb_path].filter(Boolean) as string[])
    if (!p.startsWith(`${me.family_id}/`)) throw new HttpError(403, "bad_path");
  if (b.medicine_id) {
    const { data } = await db().from("medicines").select("id").eq("id", b.medicine_id).eq("family_id", me.family_id).maybeSingle();
    if (!data) throw new HttpError(404, "medicine_not_found");
  }
  let expiry_date: string | null = null;
  if (b.expiry) {
    const { year, month, day } = b.expiry;
    if (day && !isValidDay(year, month, day)) throw new HttpError(400, "invalid_date");
    expiry_date = day ? makeDate(year, month, day) : endOfMonth(year, month);
  }
  const { data, error } = await db()
    .from("stock_items")
    .insert({
      family_id: me.family_id,
      medicine_id: b.medicine_id ?? null,
      image_paths: b.image_paths,
      thumb_path: b.thumb_path ?? null,
      name_read: b.name_read ?? null,
      batch: b.batch ?? null,
      expiry_date,
      expiry_raw_text: b.expiry_raw_text ?? null,
      expiry_source: b.expiry ? b.expiry_source : null,
      expiry_confidence: b.expiry_confidence ?? null,
      expiry_bbox: b.expiry_bbox ?? null,
      confirmed_by_caregiver: me.role === "caregiver",
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  // Raise any expiry alert right away instead of waiting for the daily cron
  await scanFamilyExpiry(me.family_id, istDate(familyNow(await getFamily(me.family_id))));
  return Response.json({ stock_item: data });
});
