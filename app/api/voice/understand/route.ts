import { handle, HttpError, requireMember } from "@/lib/auth";
import { understandDoseReply, understandSpokenDate } from "@/lib/voice";
import { aiQuotaOk } from "@/lib/gemini";
import { familyNow, getFamily } from "@/lib/doses";
import { istDate } from "@/lib/ist";

export const maxDuration = 60;

/** {kind: dose_intent|date, transcript?} as JSON, or multipart with an `audio` file. */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  let kind = "";
  let transcript: string | null = null;
  let audio: { bytes: Buffer; mime: string } | null = null;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData();
    kind = String(form.get("kind") ?? "");
    transcript = (form.get("transcript") as string | null) || null;
    const f = form.get("audio");
    if (f && typeof f !== "string") {
      if (f.size > 2 * 1024 * 1024) throw new HttpError(413, "audio_too_large");
      audio = { bytes: Buffer.from(await f.arrayBuffer()), mime: f.type || "audio/webm" };
    }
  } else {
    const b = await req.json().catch(() => ({}));
    kind = b.kind;
    transcript = typeof b.transcript === "string" ? b.transcript.slice(0, 300) : null;
  }
  const quota = await aiQuotaOk(me.family_id);
  if (kind === "dose_intent") {
    const r = await understandDoseReply({ transcript, audio: quota ? audio : null, familyId: me.family_id });
    return Response.json(r);
  }
  if (kind === "date") {
    const today = istDate(familyNow(await getFamily(me.family_id)));
    const r = await understandSpokenDate({ transcript, audio: quota ? audio : null, familyId: me.family_id, today });
    return Response.json(r);
  }
  throw new HttpError(400, "bad_kind");
});
