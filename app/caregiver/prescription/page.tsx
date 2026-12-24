"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/client/session";
import { slotName } from "@/lib/i18n";
import { Btn, Card, CropImage, Notice, Spinner, TopBar, useLang } from "@/components/ui";
import { PhotoPicker, type Photo } from "@/components/PhotoPicker";
import { StartPicker, firstDoseLabel } from "@/components/StartPicker";
import type { SlotTimes, StartChoice } from "@/lib/schedule";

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
  verified?: { display: string; composition: string | null; active: boolean; partial: boolean } | null;
  suggestion?: { display: string; composition: string | null; confidence: number } | null;
  candidates?: { display: string; composition: string | null }[];
  orig?: number; // index in the AI's list (stable even if the user deletes lines)
  start?: StartChoice; // per-medicine start; undefined = same as the choice above the list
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
  name_not_found: { hi: "यह नाम ~1.8 लाख भारतीय दवाओं की सूची में नहीं मिला", en: "Name not found among ~180k Indian medicines" },
  name_partial: { hi: "नाम का सिर्फ़ पहला हिस्सा किसी असली दवा से मिलता है", en: "Only the first word matches a real brand" },
  name_suggested: { hi: "नाम सूची में नहीं मिला — AI ने दोबारा देखकर सुझाव दिया", en: "Name not found — AI re-read it and suggests one" },
  crossed_out: { hi: "लगता है डॉक्टर ने यह दवा काट दी है — ज़रूरत न हो तो हटाएँ", en: "Looks crossed out by the doctor — remove it if not needed" },
};
const SLOTS = ["morning", "afternoon", "evening", "night"] as const;
const FORMS = ["tablet", "capsule", "syrup", "drops", "inhaler", "injection", "cream", "other"];

function PrescriptionInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { lang } = useLang();
  const en = lang === "en";
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [res, setRes] = useState<ParseResult | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const loadedDraft = useRef(false);

  const [rechecking, setRechecking] = useState(false);
  const [startAll, setStartAll] = useState<StartChoice>({ mode: "next" });
  const [times, setTimes] = useState<SlotTimes | null>(null);
  const [savedSummary, setSavedSummary] = useState<string[]>([]);
  const setLineStart = (i: number, start: StartChoice | undefined) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, start } : l)));

  useEffect(() => {
    // parent's clock times, so the "first dose" preview matches the real schedule
    api<{ members: { role: string; slot_times: SlotTimes }[] }>("/api/me")
      .then((m) => setTimes(m.members.find((x) => x.role === "parent")?.slot_times ?? null))
      .catch(() => {});
  }, []);

  /** Show the lines at once; then ask the AI for a second look at names not found in the brand list. */
  function loadLines(prescriptionId: string, ls: Line[]) {
    const withIdx = ls.map((l, i) => ({ ...l, orig: i }));
    setLines(withIdx);
    const ask = withIdx
      .filter((l) => !l.verified && (l.candidates?.length ?? 0) > 0)
      .map((l) => ({ line: l.orig!, read_as: l.name_as_written, box_2d: l.bbox, candidates: l.candidates! }));
    if (!ask.length || !prescriptionId) return;
    setRechecking(true);
    api<{ suggestions: { line: number; suggestion: Line["suggestion"] }[] }>(`/api/prescription/${prescriptionId}/recheck`, { method: "POST", json: { lines: ask } })
      .then((r) =>
        setLines((cur) =>
          cur.map((l) => {
            const s = r.suggestions.find((x) => x.line === l.orig)?.suggestion;
            return s && !l.verified ? { ...l, suggestion: s, reasons: [...l.reasons.filter((x) => x !== "name_not_found"), "name_suggested"] } : l;
          }),
        ),
      )
      .catch(() => {})
      .finally(() => setRechecking(false));
  }


  useEffect(() => {
    const draft = params.get("draft");
    if (!draft || loadedDraft.current) return;
    loadedDraft.current = true;
    setBusy(true);
    api<ParseResult>(`/api/prescription/${draft}`)
      .then((r) => {
        setRes(r);
        loadLines(r.prescription_id, r.lines);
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
      loadLines(r.prescription_id, r.lines);
      if (!r.ok) setErr(r.error === "unreadable" ? (en ? "Photo is not clear. Please retake it in good light." : "फोटो साफ़ नहीं है। रोशनी में दोबारा फोटो लें।") : en ? "AI is busy. Add medicines manually below." : "अभी AI व्यस्त है। नीचे खुद दवा जोड़ें।");
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : en ? "No internet. Add manually below." : "इंटरनेट नहीं है। नीचे खुद जोड़ें।");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  const acceptName = (i: number, c: { display: string; composition: string | null }) =>
    update(i, {
      display_name: c.display,
      generic_name: c.composition ? c.composition.split("+")[0].trim() : null,
      verified: { display: c.display, composition: c.composition, active: true, partial: false },
      suggestion: null,
      candidates: [],
      reasons: lines[i].reasons.filter((r) => !r.startsWith("name_")),
    });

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
            start: l.start ?? startAll,
          })),
        },
      });
      setSavedSummary(lines.map((l) => `${l.display_name}: ${firstDoseLabel(lang, l.start ?? startAll, l.slots, l.as_needed, times)}`));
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
        <p className="text-2xl font-bold">{en ? "Schedule created." : "दवा का समय तय हो गया।"}</p>
        {savedSummary.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-2xl bg-brand-soft p-3 text-left text-base">
            {savedSummary.map((t) => (
              <li key={t}>▶ {t}</li>
            ))}
          </ul>
        )}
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
          <PhotoPicker label={en ? "📷 Take photo" : "📷 पर्चे की फोटो लें"} onPhoto={parse} />
          <Btn variant="ghost" onClick={() => (setRes({ prescription_id: "", image_url: null, ok: false, lines: [] }), addManual())}>
            {en ? "Add medicines manually" : "खुद दवा जोड़ें"}
          </Btn>
          <p className="text-sm text-muted">{en ? "Use synthetic/sample prescriptions for testing. AI only copies what is written; it never decides doses." : "टेस्ट के लिए नकली/नमूना पर्चा इस्तेमाल करें। AI सिर्फ़ लिखा हुआ पढ़ता है, खुराक तय नहीं करता।"}</p>
        </Card>
      )}

      {busy && (
        <Card className="flex flex-col items-center gap-3 py-8">
          <Spinner label={en ? "Reading prescription…" : "पर्चा पढ़ रहे हैं…"} />
          {slow && <p className="text-base text-muted">{en ? "Slow network — still trying…" : "नेटवर्क धीमा है — कोशिश जारी है…"}</p>}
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
          {lines.length > 0 && (
            <Card className="flex flex-col gap-3 !border-2 !border-brand/40">
              <h2 className="text-xl font-bold">🗓 {en ? "When should these medicines start?" : "दवा कब से शुरू करें?"}</h2>
              <StartPicker lang={lang} value={startAll} onChange={setStartAll} />
              <p className="text-sm text-muted">
                {en
                  ? "Applies to every medicine below; you can change it for one medicine on its card. No dose is ever scheduled before this."
                  : "नीचे की सभी दवाओं पर लागू; किसी एक दवा के लिए उसके कार्ड में बदल सकते हैं। इससे पहले कोई खुराक नहीं बनेगी।"}
              </p>
            </Card>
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
                <p className="text-sm text-muted">
                  {en ? "Written" : "लिखा है"}: “{l.name_as_written}” {l.raw?.dose_pattern_raw && `· ${l.raw.dose_pattern_raw}`} {l.raw?.duration_raw && `· ${l.raw.duration_raw}`} · AI {Math.round(l.ai_confidence * 100)}%
                </p>
              )}
              <label className="flex flex-col text-lg">
                {en ? "Medicine name" : "दवा का नाम"}
                <input className="rounded-xl border-2 border-line p-2 text-xl" value={l.display_name} onChange={(e) => update(i, { display_name: e.target.value })} />
                {l.generic_name && <span className="text-sm text-muted">= {l.generic_name}{l.name_hi ? ` (${l.name_hi})` : ""}</span>}
                {l.verified && (
                  <span className={`mt-1 rounded-xl px-3 py-1.5 text-sm ${l.verified.partial ? "bg-saffron-soft text-amber-900" : "bg-ok-soft text-green-900"}`}>
                    {l.verified.partial
                      ? en ? `Partly matches a real brand: ${l.verified.display} — check the full name` : `असली दवा से आंशिक मेल: ${l.verified.display} — पूरा नाम जाँचें`
                      : en ? `✓ Found in Indian medicine list: ${l.verified.display}` : `✓ भारतीय दवा सूची में मिली: ${l.verified.display}`}
                    {l.verified.composition ? ` — ${l.verified.composition}` : ""}
                    {!l.verified.active && (en ? " (discontinued brand)" : " (बंद हो चुका ब्रांड)")}
                  </span>
                )}
              </label>
              {!l.verified && l.suggestion && (
                <div className="flex flex-col gap-2 rounded-2xl border-2 border-teal-300 bg-brand-soft p-3">
                  <p className="text-base">
                    🔎 {en ? `“${l.name_as_written}” isn't in the list of ~180k Indian medicines. The AI looked at the handwriting again and suggests:` : `“${l.name_as_written}” ~1.8 लाख भारतीय दवाओं की सूची में नहीं मिला। AI ने लिखावट दोबारा देखकर सुझाव दिया:`}
                  </p>
                  <p className="text-xl font-bold">
                    {l.suggestion.display}
                    {l.suggestion.composition && <span className="text-base font-normal text-muted"> — {l.suggestion.composition}</span>}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Btn size="md" onClick={() => acceptName(i, l.suggestion!)}>
                      ✓ {en ? "Yes, this one" : "हाँ, यही है"}
                    </Btn>
                    <Btn size="md" variant="secondary" onClick={() => update(i, { suggestion: null })}>
                      {en ? "No" : "नहीं"}
                    </Btn>
                  </div>
                </div>
              )}
              {!l.verified && !l.suggestion && (l.candidates?.length ?? 0) > 0 && (
                <div className="flex flex-col gap-2 rounded-2xl bg-stone-50 p-3">
                  <p className="text-base text-muted">
                    {rechecking
                      ? en ? "🔎 Looking at the handwriting again…" : "🔎 लिखावट दोबारा देख रहे हैं…"
                      : en ? "Not in the medicine list. Real names spelled similarly — tap only if it matches the prescription:" : "दवा सूची में नहीं मिला। मिलते-जुलते असली नाम — पर्चे से मिलता हो तभी चुनें:"}
                  </p>
                  {!rechecking && (
                    <div className="flex flex-wrap gap-2">
                      {l.candidates!.map((c) => (
                        <button key={c.display} onClick={() => acceptName(i, c)} className="rounded-full border border-line bg-white px-3 py-1.5 text-base active:bg-brand-soft">
                          {c.display}
                          {c.composition && <span className="text-sm text-muted"> · {c.composition.split("+")[0].trim()}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col text-base">
                  {en ? "Strength" : "ताकत"}
                  <input className="rounded-xl border-2 border-line p-2 text-lg" value={l.strength ?? ""} onChange={(e) => update(i, { strength: e.target.value || null })} />
                </label>
                <label className="flex flex-col text-base">
                  {en ? "Amount" : "मात्रा"}
                  <input className="rounded-xl border-2 border-line p-2 text-lg" value={l.quantity_per_dose ?? ""} onChange={(e) => update(i, { quantity_per_dose: e.target.value || null })} />
                </label>
                <label className="flex flex-col text-base">
                  {en ? "Form" : "रूप"}
                  <select className="rounded-xl border-2 border-line p-2 text-lg" value={l.form} onChange={(e) => update(i, { form: e.target.value })}>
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
                        className={`min-h-14 rounded-xl border-2 text-base font-semibold disabled:opacity-40 ${on ? "border-brand bg-brand text-white" : "border-line bg-white"}`}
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
                  <select className="rounded-xl border-2 border-line p-2 text-lg" value={l.food_relation} onChange={(e) => update(i, { food_relation: e.target.value })}>
                    <option value="any">—</option>
                    <option value="before">{en ? "Before food" : "खाने से पहले"}</option>
                    <option value="after">{en ? "After food" : "खाने के बाद"}</option>
                    <option value="with">{en ? "With food" : "खाने के साथ"}</option>
                  </select>
                </label>
                <label className="flex flex-col text-base">
                  {en ? "Days (blank = ongoing)" : "कितने दिन (खाली = लगातार)"}
                  <input type="number" min={1} className="rounded-xl border-2 border-line p-2 text-lg" value={l.duration_days ?? ""} onChange={(e) => update(i, { duration_days: e.target.value ? Number(e.target.value) : null })} />
                </label>
              </div>
              <div className="flex flex-col gap-2 rounded-2xl bg-brand-soft px-3 py-2">
                <p className="text-base">
                  ▶ <b>{en ? "First dose" : "पहली खुराक"}:</b> {firstDoseLabel(lang, l.start ?? startAll, l.slots, l.as_needed, times)}
                </p>
                {l.start ? (
                  <>
                    <StartPicker lang={lang} value={l.start} onChange={(c) => setLineStart(i, c)} compact />
                    <button type="button" className="self-start text-sm text-brand underline" onClick={() => setLineStart(i, undefined)}>
                      {en ? "Use the same start as above" : "ऊपर जैसा ही रखें"}
                    </button>
                  </>
                ) : (
                  !l.as_needed && (
                    <button type="button" className="self-start text-sm text-brand underline" onClick={() => setLineStart(i, { ...startAll })}>
                      {en ? "Change the start for this medicine" : "इस दवा के लिए शुरुआत बदलें"}
                    </button>
                  )
                )}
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
