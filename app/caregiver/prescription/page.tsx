"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError, session } from "@/lib/client/session";
import { slotName, type Lang } from "@/lib/i18n";
import { Btn, Card, CropImage, Notice, Spinner, TopBar } from "@/components/ui";
import { PhotoPicker, type Photo } from "@/components/PhotoPicker";

interface Line {
  name_as_written: string;
  display_name: string;
  generic_name: string | null;
  name_hi: string | null;
  strength: string | null;
  form: string;
  quantity_per_dose: string | null;
  slots: string[];
  as_needed: boolean;
  food_relation: string;
  duration_days: number | null;
  ai_confidence: number;
  bbox: number[] | null;
  needs_confirmation: boolean;
  reasons: string[];
  raw?: { dose_pattern_raw: string | null; food_relation_raw: string | null; duration_raw: string | null };
}
interface ParseResult {
  prescription_id: string;
  image_url: string | null;
  ok: boolean;
  error?: string;
  reason?: string;
  lines: Line[];
  latency_ms?: number;
}

const REASON_TEXT: Record<string, { hi: string; en: string }> = {
  low_confidence: { hi: "AI को पक्का नहीं", en: "AI not sure" },
  name_unverified: { hi: "नाम हमारी सूची में नहीं मिला", en: "Name not in our list" },
  pattern_unrecognised: { hi: "खुराक का तरीका समझ नहीं आया", en: "Dose pattern not understood" },
  pattern_missing: { hi: "खुराक का तरीका लिखा नहीं मिला", en: "Dose pattern not found" },
  once_daily_default_morning: { hi: "दिन में एक बार — समय चुनें", en: "Once daily — choose the time" },
  different_quantity_per_slot: { hi: "हर समय अलग मात्रा", en: "Different amount per time" },
  duration_missing: { hi: "कितने दिन — लिखा नहीं (लगातार माना)", en: "Duration not written (treated as ongoing)" },
  all_zero_pattern: { hi: "पैटर्न में कोई समय नहीं", en: "Pattern has no times" },
  crossed_out: { hi: "लगता है डॉक्टर ने यह दवा काट दी है — ज़रूरत न हो तो हटाएँ", en: "Looks crossed out by the doctor — remove it if not needed" },
};
const SLOTS = ["morning", "afternoon", "evening", "night"] as const;
const FORMS = ["tablet", "capsule", "syrup", "drops", "inhaler", "injection", "cream", "other"];

function PrescriptionInner() {
  const params = useSearchParams();
  const router = useRouter();
  const lang: Lang = typeof window === "undefined" ? "hi" : session.lang;
  const en = lang === "en";
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [res, setRes] = useState<ParseResult | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const loadedDraft = useRef(false);

  useEffect(() => {
    const draft = params.get("draft");
    if (!draft || loadedDraft.current) return;
    loadedDraft.current = true;
    setBusy(true);
    api<ParseResult>(`/api/prescription/${draft}`)
      .then((r) => {
        setRes(r);
        setLines(r.lines);
      })
      .catch((e) => setErr(String(e.message)))
      .finally(() => setBusy(false));
  }, [params]);

  async function parse(p: Photo) {
    setPhoto(p);
    setBusy(true);
    setSlow(false);
    setErr(null);
    const timer = setTimeout(() => setSlow(true), 8000);
    try {
      const fd = new FormData();
      fd.append("image", p.blob, "rx.jpg");
      const r = await api<ParseResult>("/api/prescription/parse", { method: "POST", body: fd });
      setRes(r);
      setLines(r.lines);
      if (!r.ok) setErr(r.error === "unreadable" ? (en ? "Photo is not clear. Please retake it in good light." : "फोटो साफ़ नहीं है। रोशनी में दोबारा फोटो लें।") : en ? "AI is busy. Add medicines manually below." : "अभी AI व्यस्त है। नीचे खुद दवा जोड़ें।");
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : en ? "No internet. Add manually below." : "इंटरनेट नहीं है। नीचे खुद जोड़ें।");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch, needs_confirmation: false } : l)));
  const addManual = () =>
    setLines((ls) => [
      ...ls,
      { name_as_written: "", display_name: "", generic_name: null, name_hi: null, strength: null, form: "tablet", quantity_per_dose: "1", slots: [], as_needed: false, food_relation: "any", duration_days: null, ai_confidence: 1, bbox: null, needs_confirmation: true, reasons: [] },
    ]);

  async function confirm() {
    setErr(null);
    const bad = lines.find((l) => !l.display_name.trim() || (!l.as_needed && l.slots.length === 0));
    if (bad) {
      setErr(en ? `Please fill name and times for every medicine.` : `हर दवा का नाम और समय भरें।`);
      return;
    }
    setBusy(true);
    try {
      await api("/api/medicines", {
        method: "POST",
        json: {
          prescription_id: res?.prescription_id ?? null,
          medicines: lines.map((l) => ({
            display_name: l.display_name.trim(),
            name_as_written: l.name_as_written || null,
            generic_name: l.generic_name,
            strength: l.strength,
            form: l.form,
            quantity_per_dose: l.quantity_per_dose,
            slots: l.as_needed ? [] : l.slots,
            food_relation: l.food_relation,
            as_needed: l.as_needed,
            duration_days: l.duration_days,
            ai_confidence: res?.prescription_id ? l.ai_confidence : null,
            bbox: l.bbox,
          })),
        },
      });
      setSaved(true);
    } catch (e) {
      setErr(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  const imgSrc = photo?.url ?? res?.image_url ?? null;

  if (saved)
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4 text-center">
        <p className="text-5xl">✅</p>
        <p className="text-2xl font-bold">{en ? "Schedule created. Reminders will start at the next dose time." : "दवा का समय तय हो गया। अगली खुराक पर याद दिलाएँगे।"}</p>
        <Btn size="lg" href="/caregiver/strip">
          ➕ {en ? "Now add the strips" : "अब दवा की पत्तियाँ जोड़ें"}
        </Btn>
        <Btn variant="secondary" onClick={() => router.push("/caregiver")}>
          🏠 {en ? "Home" : "होम"}
        </Btn>
      </main>
    );

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      {!res && !busy && (
        <Card className="flex flex-col gap-4">
          <p className="text-xl">{en ? "Take a clear photo of the doctor's prescription. AI will read the medicines; you check and confirm." : "डॉक्टर के पर्चे की साफ़ फोटो लें। AI दवाएँ पढ़ेगा, आप जाँचकर पक्का करेंगे।"}</p>
          <PhotoPicker label={en ? "📷 Take prescription photo" : "📷 पर्चे की फोटो लें"} onPhoto={parse} />
          <Btn variant="ghost" onClick={() => (setRes({ prescription_id: "", image_url: null, ok: false, lines: [] }), addManual())}>
            {en ? "Add medicines manually" : "खुद दवा जोड़ें"}
          </Btn>
          <p className="text-sm text-slate-500">{en ? "Use synthetic/sample prescriptions for testing. AI only copies what is written; it never decides doses." : "टेस्ट के लिए नकली/नमूना पर्चा इस्तेमाल करें। AI सिर्फ़ लिखा हुआ पढ़ता है, खुराक तय नहीं करता।"}</p>
        </Card>
      )}

      {busy && (
        <Card className="flex flex-col items-center gap-3 py-8">
          <Spinner label={en ? "Reading prescription…" : "पर्चा पढ़ रहे हैं…"} />
          {slow && <p className="text-base text-slate-600">{en ? "Slow network — still trying…" : "नेटवर्क धीमा है — कोशिश जारी है…"}</p>}
        </Card>
      )}

      {err && <Notice kind="warn">{err}</Notice>}

      {res && !busy && (
        <>
          {res.ok && (
            <Notice kind="info">
              {en ? `AI found ${lines.length} medicines` : `AI को ${lines.length} दवाएँ मिलीं`}
              {res.latency_ms ? ` (${(res.latency_ms / 1000).toFixed(1)} s)` : ""}. {en ? "Check each one — yellow ones need your attention." : "हर दवा जाँचें — पीली वाली पर ध्यान दें।"}
            </Notice>
          )}
          {lines.map((l, i) => (
            <Card key={i} className={`flex flex-col gap-3 ${l.needs_confirmation ? "border-2 border-amber-400 bg-amber-50" : ""}`}>
              {imgSrc && l.bbox && <CropImage src={imgSrc} box={l.bbox} alt={l.name_as_written} />}
              {l.needs_confirmation && (
                <p className="rounded-xl bg-amber-200 px-3 py-1 text-lg font-semibold">
                  ⚠️ {en ? "Please check" : "कृपया जाँचें"}: {l.reasons.map((r) => REASON_TEXT[r]?.[lang] ?? r).join(" · ")}
                </p>
              )}
              {l.name_as_written && (
                <p className="text-sm text-slate-600">
                  {en ? "Written" : "लिखा है"}: “{l.name_as_written}” {l.raw?.dose_pattern_raw && `· ${l.raw.dose_pattern_raw}`} {l.raw?.duration_raw && `· ${l.raw.duration_raw}`} · AI {Math.round(l.ai_confidence * 100)}%
                </p>
              )}
              <label className="flex flex-col text-lg">
                {en ? "Medicine name" : "दवा का नाम"}
                <input className="rounded-xl border-2 border-slate-300 p-2 text-xl" value={l.display_name} onChange={(e) => update(i, { display_name: e.target.value })} />
                {l.generic_name && <span className="text-sm text-slate-600">= {l.generic_name}{l.name_hi ? ` (${l.name_hi})` : ""}</span>}
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col text-base">
                  {en ? "Strength" : "ताकत"}
                  <input className="rounded-xl border-2 border-slate-300 p-2 text-lg" value={l.strength ?? ""} onChange={(e) => update(i, { strength: e.target.value || null })} />
                </label>
                <label className="flex flex-col text-base">
                  {en ? "Amount" : "मात्रा"}
                  <input className="rounded-xl border-2 border-slate-300 p-2 text-lg" value={l.quantity_per_dose ?? ""} onChange={(e) => update(i, { quantity_per_dose: e.target.value || null })} />
                </label>
                <label className="flex flex-col text-base">
                  {en ? "Form" : "रूप"}
                  <select className="rounded-xl border-2 border-slate-300 p-2 text-lg" value={l.form} onChange={(e) => update(i, { form: e.target.value })}>
                    {FORMS.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
              </div>
              <fieldset>
                <legend className="text-lg">{en ? "When" : "कब"}</legend>
                <div className="grid grid-cols-4 gap-2">
                  {SLOTS.map((s) => {
                    const on = l.slots.includes(s);
                    return (
                      <button
                        key={s}
                        disabled={l.as_needed}
                        onClick={() => update(i, { slots: on ? l.slots.filter((x) => x !== s) : [...l.slots, s] })}
                        className={`min-h-14 rounded-xl border-2 text-base font-semibold disabled:opacity-40 ${on ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`}
                        aria-pressed={on}
                      >
                        {slotName(lang, s)}
                      </button>
                    );
                  })}
                </div>
                <label className="mt-2 flex items-center gap-2 text-lg">
                  <input type="checkbox" className="h-6 w-6" checked={l.as_needed} onChange={(e) => update(i, { as_needed: e.target.checked })} />
                  {en ? "Only when needed (SOS) — no reminders" : "सिर्फ़ ज़रूरत पर (SOS) — याद नहीं दिलाएँगे"}
                </label>
              </fieldset>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col text-base">
                  {en ? "Food" : "खाना"}
                  <select className="rounded-xl border-2 border-slate-300 p-2 text-lg" value={l.food_relation} onChange={(e) => update(i, { food_relation: e.target.value })}>
                    <option value="any">—</option>
                    <option value="before">{en ? "Before food" : "खाने से पहले"}</option>
                    <option value="after">{en ? "After food" : "खाने के बाद"}</option>
                    <option value="with">{en ? "With food" : "खाने के साथ"}</option>
                  </select>
                </label>
                <label className="flex flex-col text-base">
                  {en ? "Days (blank = ongoing)" : "कितने दिन (खाली = लगातार)"}
                  <input type="number" min={1} className="rounded-xl border-2 border-slate-300 p-2 text-lg" value={l.duration_days ?? ""} onChange={(e) => update(i, { duration_days: e.target.value ? Number(e.target.value) : null })} />
                </label>
              </div>
              <Btn variant="danger" size="md" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                🗑 {en ? "Remove" : "हटाएँ"}
              </Btn>
            </Card>
          ))}
          <Btn variant="secondary" onClick={addManual}>
            ➕ {en ? "Add a medicine" : "दवा जोड़ें"}
          </Btn>
          {lines.length > 0 && (
            <Btn size="xl" onClick={confirm} disabled={busy}>
              ✓ {en ? "Confirm schedule" : "पक्का करें"}
            </Btn>
          )}
          <Btn variant="ghost" onClick={() => (setRes(null), setLines([]), setPhoto(null), setErr(null))}>
            📷 {en ? "Retake photo" : "दोबारा फोटो लें"}
          </Btn>
        </>
      )}
    </main>
  );
}

export default function PrescriptionPage() {
  return (
    <>
      <TopBar title="पर्चा / Prescription" back="/caregiver" />
      <Suspense>
        <PrescriptionInner />
      </Suspense>
    </>
  );
}
