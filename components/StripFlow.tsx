"use client";
import { useEffect, useRef, useState } from "react";
import { api, postOrQueue } from "@/lib/client/session";
import { speak } from "@/lib/client/speech";
import { expiryUntilText, t as tr } from "@/lib/i18n";
import { expiryStatus, type ExpiryStatus } from "@/lib/expiry";
import { istDate } from "@/lib/ist";
import type { RiskMessage } from "@/lib/risk";
import { Btn, Card, CropImage, Notice, Spinner, StatusChip, useLang, useRole } from "./ui";
import { PhotoPicker, type Photo } from "./PhotoPicker";
import { ExpiryInput, type ExpiryValue } from "./ExpiryInput";
import { RiskBlock } from "./ParentToday";
import { decodeQr, type QrResult } from "@/lib/client/qr";
import { IconCamera, IconDoc, IconMic } from "./icons";
import { riskStatusSpeech } from "@/lib/expirySpeech";

interface ReadResult {
  ai: { name_read: string | null; batch: string | null; expiry_raw: string | null; expiry_confidence: number; expiry_box_2d: number[] | null; name_confidence: number } | null;
  parsed: { date: string | null; year: number | null; month: number | null; day: number | null; ambiguous: boolean } | null;
  computed_from_mfg: boolean;
  fallback_required: boolean;
  fallback_reason: string | null;
  status: ExpiryStatus;
  days_left: number | null;
  match: { generic: string; name_hi: string } | null;
  message: string;
  speech: string;
  until_text: string | null;
  risk: RiskMessage | null;
  image_paths: string[];
  thumb_path: string | null;
  latency_ms: number;
  batch_match: { stock_id: string; name_read: string | null; batch: string; expiry_date: string } | null;
}

interface BillLine {
  name: string;
  generic: string | null;
  name_hi: string | null;
  batch: string | null;
  expiry_raw: string | null;
  expiry: { date: string; year: number; month: number; day: number | null } | null;
  status: ExpiryStatus;
  days_left: number | null;
  needs_check: boolean;
}

interface Med {
  id: string;
  display_name: string;
  generic_name: string | null;
}

type Expiry = Omit<ExpiryValue, "source"> & { source: ExpiryValue["source"] | "photo_ai" | "qr" | "bill" | "batch_match" };

type Stage = "choose" | "capture" | "reading" | "result" | "manual" | "bill" | "details" | "saved";

export function StripFlow({ mode }: { mode: "add" | "check" }) {
  const { lang } = useLang();
  const role = useRole();
  const en = lang === "en";
  const t = (k: Parameters<typeof tr>[1], v?: Record<string, string | number>) => tr(lang, k, v);
  const [stage, setStage] = useState<Stage>(mode === "add" ? "choose" : "capture");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [result, setResult] = useState<ReadResult | null>(null);
  const [expiry, setExpiry] = useState<Expiry | null>(null);
  const [name, setName] = useState("");
  const [meds, setMeds] = useState<Med[]>([]);
  const [medId, setMedId] = useState<string>("");
  const [slow, setSlow] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "warn" | "bad"; text: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [qr, setQr] = useState<QrResult | null>(null);
  const [noDate, setNoDate] = useState(false); // saved honestly as "date unknown"
  const [bill, setBill] = useState<{ busy: boolean; items: BillLine[] | null; error: string | null; docType?: string }>({ busy: false, items: null, error: null });
  const [extraBatch, setExtraBatch] = useState<string | null>(null);

  useEffect(() => {
    if (role === "caregiver")
      api<{ medicines: Med[] }>("/api/box")
        .then((b) => setMeds(b.medicines))
        .catch(() => {});
  }, [role]);

  async function read() {
    setStage("reading");
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 8000);
    abort.current = new AbortController();
    const fd = new FormData();
    fd.append("image", photos[0].blob, "strip.jpg");
    if (photos[1]) fd.append("image2", photos[1].blob, "strip2.jpg");
    fd.append("thumb", photos[0].thumb, "thumb.jpg");
    fd.append("lang", lang);
    fd.append("save", role === "caregiver" ? "1" : "0");
    try {
      const r = await api<ReadResult>("/api/strip/read", { method: "POST", body: fd, signal: abort.current.signal });
      setResult(r);
      setName(r.ai?.name_read ?? "");
      if (r.match) {
        const m = meds.find((x) => (x.generic_name ?? "").toLowerCase() === r.match!.generic.toLowerCase());
        if (m) setMedId(m.id);
      }
      setStage(r.fallback_required && mode === "add" ? "manual" : "result");
      if (mode === "check" || !r.fallback_required) speak(r.speech, lang);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      // offline or server down → manual path, never a dead end
      setResult(null);
      setMsg({ kind: "warn", text: t("date_unclear") });
      setStage(mode === "add" ? "manual" : "result");
    } finally {
      clearTimeout(timer);
    }
  }

  function goManual() {
    abort.current?.abort();
    setStage("manual");
  }

  function confirmAi() {
    if (!result?.parsed?.year || !result.parsed.month) return;
    setExpiry({ year: result.parsed.year, month: result.parsed.month, day: result.parsed.day, source: "photo_ai", raw: result.ai?.expiry_raw ?? "" });
    setStage("details");
  }

  async function save() {
    setMsg(null);
    const body = {
      medicine_id: medId || null,
      name_read: name || null,
      batch: result?.ai?.batch ?? qr?.batch ?? extraBatch ?? null,
      image_paths: result?.image_paths ?? [],
      thumb_path: result?.thumb_path ?? null,
      expiry: expiry ? { year: expiry.year, month: expiry.month, day: expiry.day } : null,
      expiry_raw_text: expiry?.raw ?? null,
      expiry_source: noDate || !expiry ? null : expiry.source,
      expiry_confidence: expiry?.source === "photo_ai" ? result?.ai?.expiry_confidence ?? null : 1, // human-confirmed
      expiry_bbox: expiry?.source === "photo_ai" ? result?.ai?.expiry_box_2d ?? null : null,
    };
    try {
      // Manual entry with a photo that was never uploaded (AI skipped/offline): send it along when online
      if (photos[0] && body.image_paths.length === 0 && navigator.onLine) {
        const fd = new FormData();
        fd.append("data", JSON.stringify(body));
        fd.append("image", photos[0].blob, "strip.jpg");
        fd.append("thumb", photos[0].thumb, "thumb.jpg");
        await api("/api/strip", { method: "POST", body: fd });
        setMsg({ kind: "ok", text: t("saved") });
      } else {
        const r = await postOrQueue("/api/strip", body);
        setMsg({ kind: "ok", text: r.queued ? t("saved_offline") : t("saved") });
      }
      setStage("saved");
    } catch (e) {
      setMsg({ kind: "bad", text: String((e as Error).message) });
    }
  }

  function reset() {
    setPhotos([]);
    setQr(null);
    setNoDate(false);
    setBill({ busy: false, items: null, error: null });
    setExtraBatch(null);
    setResult(null);
    setExpiry(null);
    setName("");
    setMedId("");
    setMsg(null);
    setStage(mode === "add" ? "choose" : "capture");
  }

  const today = istDate();

  function applyQr() {
    if (!qr?.expiry) return;
    setExpiry({ year: qr.expiry.year, month: qr.expiry.month, day: qr.expiry.day, source: "qr", raw: qr.raw.slice(0, 120) });
    setStage("details");
  }

  // Does the QR agree with what the AI read from the printed text?
  const qrAgrees = qr?.expiry && result?.parsed?.date ? qr.expiry.date === result.parsed.date : null;
  const qrStatus = qr?.expiry ? expiryStatus(qr.expiry.date, today) : null;

  const qrCard =
    qr?.expiry ? (
      <div className={`flex flex-col gap-2 rounded-2xl border-2 p-3 ${qrAgrees === false ? "border-red-400 bg-red-50" : "border-teal-400 bg-teal-50"}`}>
        <p className="text-lg font-semibold">
          🔳 {en ? "QR code on the pack says" : "पैक के QR कोड में लिखा है"}: {expiryUntilText(lang, qr.expiry.date, qr.expiry.day === null)}
          {qr.batch ? ` · B.No ${qr.batch}` : ""}
        </p>
        {qrStatus && <StatusChip status={qrStatus.status} lang={lang} />}
        {qrAgrees === true && <p className="text-base text-teal-900">✓ {en ? "Matches the printed date the AI read." : "AI ने जो छपी तारीख पढ़ी, उससे मेल खाता है।"}</p>}
        {qrAgrees === false && (
          <p className="text-base font-semibold text-red-800">
            ⚠️ {en ? "QR and printed date differ — please look at the strip yourself." : "QR और छपी तारीख अलग हैं — कृपया पत्ती पर खुद देखें।"}
          </p>
        )}
        {mode === "check" && qrStatus && !result?.parsed?.date && (
          <Btn variant="secondary" onClick={() => speak(riskStatusSpeech(lang, qrStatus.status, qrStatus.days_left, qr.expiry!.date, qr.expiry!.day === null), lang)}>
            {t("listen")}
          </Btn>
        )}
        {(mode === "add" || role === "caregiver") && qrAgrees !== false && (
          <Btn size="md" onClick={applyQr}>
            ✓ {en ? "Use the QR date" : "QR वाली तारीख लें"}
          </Btn>
        )}
      </div>
    ) : null;

  async function readBill(p: Photo) {
    setBill({ busy: true, items: null, error: null });
    const fd = new FormData();
    fd.append("image", p.blob, "bill.jpg");
    try {
      const r = await api<{ ok: boolean; error?: string; document_type?: string; items: BillLine[] }>("/api/bill/read", { method: "POST", body: fd });
      setBill({ busy: false, items: r.items, error: r.ok ? null : r.error ?? "error", docType: r.document_type });
    } catch {
      setBill({ busy: false, items: null, error: "network" });
    }
  }

  function applyBillLine(l: BillLine) {
    if (!l.expiry) return;
    setExpiry({ year: l.expiry.year, month: l.expiry.month, day: l.expiry.day, source: "bill", raw: `bill: ${l.expiry_raw ?? ""}` });
    if (!name) setName(l.name);
    setExtraBatch(l.batch);
    if (l.generic) {
      const m = meds.find((x) => (x.generic_name ?? "").toLowerCase() === l.generic!.toLowerCase());
      if (m) setMedId(m.id);
    }
    setNoDate(false);
    setStage("details");
  }

  function applyBatchMatch() {
    const bm = result?.batch_match;
    if (!bm) return;
    const [y, mo, d] = bm.expiry_date.split("-").map(Number);
    const endOfMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate() === d;
    setExpiry({ year: y, month: mo, day: endOfMonth ? null : d, source: "batch_match", raw: `same batch ${bm.batch} as ${bm.name_read ?? "another strip"}` });
    setNoDate(false);
    setStage("details");
  }

  const manualStatus = expiry ? expiryStatus(new Date(Date.UTC(expiry.year, expiry.month - 1 + (expiry.day ? 0 : 1), expiry.day ?? 0)).toISOString().slice(0, 10), today) : null;

  return (
    <div className="flex flex-col gap-4">
      {stage === "choose" && (
        <div className="grid gap-3">
          {[
            { to: "capture" as Stage, icon: <IconCamera size={30} />, title: en ? "Read from photo" : "फोटो से पढ़ें", sub: en ? "AI reads the expiry for you" : "AI तारीख पढ़ेगा", primary: true },
            { to: "manual" as Stage, icon: <IconMic size={30} />, title: en ? "Enter yourself" : "खुद डालें", sub: en ? "Pick, type or speak the date — works offline" : "चुनें, लिखें या बोलें — बिना इंटरनेट भी" },
            { to: "bill" as Stage, icon: <IconDoc size={30} />, title: en ? "Cut strip? Chemist's bill" : "पत्ती कटी है? दुकान का बिल", sub: en ? "Bills usually list batch + expiry" : "बिल पर अक्सर बैच और एक्सपायरी लिखी होती है" },
          ].map((o) => (
            <button
              key={o.to}
              onClick={() => setStage(o.to)}
              className={`flex items-center gap-4 rounded-3xl p-4 text-left shadow-[var(--shadow-card)] active:scale-[0.99] ${o.primary ? "bg-brand text-white" : "border border-line bg-white"}`}
            >
              <span className={`flex-none rounded-2xl p-3 ${o.primary ? "bg-white/15" : "bg-brand-soft text-brand"}`}>{o.icon}</span>
              <span className="flex flex-col">
                <span className="text-2xl font-bold leading-snug">{o.title}</span>
                <span className={`text-base ${o.primary ? "text-teal-50/90" : "text-muted"}`}>{o.sub}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {stage === "capture" && (
        <Card className="flex flex-col gap-4">
          <Notice kind="info">💡 {en ? "Show the part where EXP is written. Good light, one strip at a time." : "पत्ती का वह हिस्सा दिखाएँ जहाँ EXP लिखा है। रोशनी में, एक बार में एक पत्ती।"}</Notice>
          <div className="flex gap-3">
            {photos.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={p.url} alt="" className="h-32 w-32 rounded-xl object-cover" />
            ))}
          </div>
          {photos.length < 2 && (
            <PhotoPicker
              label={photos.length === 0 ? (en ? "📷 Take photo" : "📷 फोटो लें") : en ? "📷 Add back side (optional)" : "📷 पीछे की फोटो (ज़रूरी नहीं)"}
              variant={photos.length === 0 ? "primary" : "secondary"}
              size={photos.length === 0 ? "xl" : "lg"}
              onPhoto={(p) => {
                setPhotos((ps) => [...ps, p]);
                // QR decoding runs on the phone in the background; never blocks the flow
                if (!qr) decodeQr(p.blob).then((r) => r && (r.expiry || r.batch) && setQr(r));
              }}
            />
          )}
          {photos.length > 0 && (
            <Btn size="xl" onClick={read}>
              🔍 {en ? "Read" : "पढ़ें"}
            </Btn>
          )}
          {mode === "add" && (
            <Btn variant="ghost" onClick={goManual}>
              {en ? "Enter yourself instead" : "खुद डालें"}
            </Btn>
          )}
        </Card>
      )}

      {stage === "reading" && (
        <Card className="flex flex-col items-center gap-4 py-8">
          <Spinner label={t("reading")} />
          {slow && (
            <Btn variant="secondary" onClick={mode === "add" ? goManual : () => (abort.current?.abort(), reset())}>
              {mode === "add" ? (en ? "Taking long — enter yourself" : "देर हो रही है — खुद डालें") : en ? "Cancel" : "रद्द करें"}
            </Btn>
          )}
        </Card>
      )}

      {stage === "result" && (
        <Card className="flex flex-col gap-4">
          {qrCard}
          {result && !result.fallback_required ? (
            <>
              {photos[0] && result.ai?.expiry_box_2d && <CropImage src={photos[0].url} box={result.ai.expiry_box_2d} alt="expiry text" />}
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={result.status} lang={lang} />
                {result.computed_from_mfg && <span className="text-sm text-muted">{en ? "computed from MFG + shelf life" : "MFG + अवधि से गणना"}</span>}
              </div>
              <p className={`text-3xl font-bold ${result.status === "expired" ? "text-red-700" : result.status === "soon" ? "text-amber-800" : "text-green-800"}`}>{result.speech}</p>
              <p className="text-lg text-muted">{result.message}</p>
              {result.ai?.name_read && (
                <p className="text-lg">
                  💊 {result.ai.name_read}
                  {result.match && lang === "hi" ? ` (${result.match.name_hi})` : ""}
                  {result.ai.name_confidence < 0.7 && <span className="ml-2 rounded bg-amber-100 px-2 text-base">{t("not_sure")}</span>}
                </p>
              )}
              {result.risk && <RiskBlock risk={result.risk} lang={lang} />}
              <Btn variant="secondary" onClick={() => speak(result.speech, lang)}>
                {t("listen")}
              </Btn>
              {mode === "add" ? (
                <div className="grid grid-cols-2 gap-3">
                  <Btn size="lg" onClick={confirmAi}>
                    {t("correct")}
                  </Btn>
                  <Btn size="lg" variant="secondary" onClick={() => setStage("manual")}>
                    {t("edit")}
                  </Btn>
                </div>
              ) : role === "caregiver" ? (
                <Btn size="lg" onClick={confirmAi}>
                  ➕ {en ? "Add to medicine box" : "डिब्बे में जोड़ें"}
                </Btn>
              ) : null}
            </>
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {photos[0] && <img src={photos[0].url} alt="" className="max-h-72 w-full rounded-xl object-contain bg-stone-100" />}
              <Notice kind="warn">
                <p className="text-2xl font-semibold">⚪ {result?.message ?? t("date_unclear")}</p>
                <p className="mt-2">{t("check_result_unknown")}</p>
              </Notice>
              {role === "caregiver" && (
                <Btn size="lg" onClick={() => setStage("manual")}>
                  {en ? "Enter date yourself" : "तारीख खुद डालें"}
                </Btn>
              )}
            </>
          )}
          <Btn variant="ghost" onClick={reset}>
            {en ? "Check another" : "दूसरी पत्ती"}
          </Btn>
        </Card>
      )}

      {stage === "manual" && (
        <Card className="flex flex-col gap-4">
          {result?.fallback_required && <Notice kind="warn">{result.message}</Notice>}
          {qrCard}
          {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photos[0] && <img src={photos[0].url} alt="" className="max-h-64 w-full rounded-xl object-contain bg-stone-100" />}
          {!photos[0] && (
            <PhotoPicker label={en ? "📷 Add strip photo (optional, helps the parent recognise it)" : "📷 पत्ती की फोटो (ज़रूरी नहीं — पहचानने में मदद)"} variant="secondary" size="lg" onPhoto={(p) => setPhotos([p])} />
          )}
          {result?.batch_match && (
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-teal-400 bg-teal-50 p-3">
              <p className="text-lg font-semibold">
                🔗 {en ? "Same batch as a strip already in your box" : "आपके डिब्बे में इसी बैच की दूसरी पत्ती है"} (B.No {result.batch_match.batch}
                {result.batch_match.name_read ? `, ${result.batch_match.name_read}` : ""}):{" "}
                {expiryUntilText(lang, result.batch_match.expiry_date, false)}
              </p>
              <p className="text-base text-muted">{en ? "One batch has one expiry date. Please check the name matches." : "एक बैच की एक ही एक्सपायरी होती है। नाम मिलाकर देख लें।"}</p>
              <Btn size="md" onClick={applyBatchMatch}>
                ✓ {en ? "Use this date" : "यही तारीख लें"}
              </Btn>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Btn size="md" variant="secondary" onClick={() => setStage("bill")}>
              🧾 {en ? "From bill" : "बिल से"}
            </Btn>
            <Btn
              size="md"
              variant="secondary"
              onClick={() => {
                setExpiry(null);
                setNoDate(true);
                setStage("details");
              }}
            >
              ❓ {en ? "Don't know" : "पता नहीं"}
            </Btn>
          </div>
          <h2 className="text-2xl font-bold">{en ? "Expiry date" : "एक्सपायरी तारीख"}</h2>
          <ExpiryInput
            lang={lang}
            initial={result?.parsed?.year && result.parsed.month ? { year: result.parsed.year, month: result.parsed.month } : null}
            onConfirm={(v) => {
              setExpiry(v);
              setStage("details");
            }}
          />
        </Card>
      )}

      {stage === "bill" && (
        <Card className="flex flex-col gap-4">
          <Notice kind="info">
            🧾 {en
              ? "Use the medicine SHOP's bill / cash memo — not the doctor's prescription. Shop bills usually print batch and expiry for every medicine. (We don't store the bill photo.)"
              : "दवा की दुकान का बिल / कैश मेमो इस्तेमाल करें — डॉक्टर का पर्चा नहीं। दुकान के बिल पर अक्सर हर दवा का बैच और एक्सपायरी छपी होती है। (हम बिल की फोटो नहीं रखते।)"}
          </Notice>
          {!bill.busy && <PhotoPicker label={en ? "📷 Photo of the bill" : "📷 बिल की फोटो लें"} size="lg" onPhoto={readBill} />}
          {bill.busy && <Spinner label={t("reading")} />}
          {bill.error && bill.docType === "prescription" && (
            <Notice kind="warn">
              <p className="font-semibold">{en ? "This is a doctor's prescription, not the shop's bill." : "यह डॉक्टर का पर्चा है, दुकान का बिल नहीं।"}</p>
              <p className="mt-1">
                {en
                  ? "Prescriptions don't print expiry dates. To add these medicines to the schedule, use Prescription."
                  : "पर्चे पर एक्सपायरी नहीं लिखी होती। इन दवाओं का समय तय करने के लिए 'पर्चा' खोलें।"}
              </p>
              {role === "caregiver" && (
                <Btn size="md" className="mt-2" href="/caregiver/prescription">
                  <IconDoc /> {en ? "Open Prescription" : "पर्चा खोलें"}
                </Btn>
              )}
            </Notice>
          )}
          {bill.error && bill.docType === "medicine_pack" && (
            <Notice kind="warn">
              <p className="font-semibold">{en ? "This looks like the medicine strip/box itself." : "यह दवा की पत्ती/डिब्बा लगता है, बिल नहीं।"}</p>
              <Btn size="md" className="mt-2" onClick={() => setStage("capture")}>
                <IconCamera /> {en ? "Read it from a photo instead" : "इसे 'फोटो से पढ़ें' में डालें"}
              </Btn>
            </Notice>
          )}
          {bill.error && bill.docType !== "prescription" && bill.docType !== "medicine_pack" && (
            <Notice kind="warn">
              {bill.error === "not_a_bill"
                ? en ? "This doesn't look like a chemist's bill. Take a photo of the printed bill / cash memo from the medicine shop." : "यह दवा दुकान का बिल नहीं लगता। दुकान से मिले छपे बिल / कैश मेमो की फोटो लें।"
                : t("photo_unclear")}
            </Notice>
          )}
          {bill.items?.length === 0 && !bill.error && <Notice kind="warn">{en ? "No medicines found on the bill." : "बिल पर कोई दवा नहीं मिली।"}</Notice>}
          {bill.items?.map((l, i) => (
            <div key={i} className={`flex flex-col gap-2 rounded-xl border-2 p-3 ${l.needs_check ? "border-amber-400 bg-amber-50" : "border-line"}`}>
              <p className="text-xl font-semibold">
                💊 {l.name}
                {lang === "hi" && l.name_hi ? ` (${l.name_hi})` : ""}
              </p>
              <p className="text-base">
                {l.batch ? `B.No ${l.batch} · ` : ""}EXP “{l.expiry_raw ?? "?"}”{l.expiry ? ` → ${expiryUntilText(lang, l.expiry.date, l.expiry.day === null)}` : ""}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={l.status} lang={lang} />
                {l.needs_check && <span className="rounded bg-amber-200 px-2 text-base">{en ? "please check on the bill" : "बिल पर देखकर पक्का करें"}</span>}
              </div>
              {l.expiry && (
                <Btn size="md" onClick={() => applyBillLine(l)}>
                  ✓ {en ? "This one" : "यह वाली"}
                </Btn>
              )}
            </div>
          ))}
          <Btn variant="ghost" onClick={() => setStage("manual")}>
            {en ? "← Enter yourself instead" : "← खुद डालें"}
          </Btn>
        </Card>
      )}

      {stage === "details" && (expiry || noDate) && (
        <Card className="flex flex-col gap-4">
          {expiry ? (
            <p className="text-2xl font-bold">
              📅 {expiryUntilText(lang, `${expiry.year}-${String(expiry.month).padStart(2, "0")}-${String(expiry.day ?? 28).padStart(2, "0")}`, expiry.day === null)}
            </p>
          ) : (
            <Notice kind="warn">
              <p className="text-xl font-semibold">⚪ {en ? "Saving without an expiry date" : "बिना एक्सपायरी तारीख के सेव"}</p>
              <p>
                {en
                  ? "It will show as “date unknown” — never as OK — and we'll remind you to add the date. Ask the chemist, or check the bill."
                  : "यह “तारीख नहीं पता” दिखेगी — कभी “ठीक है” नहीं — और हम तारीख डालने की याद दिलाएँगे। दुकानदार से पूछें या बिल देखें।"}
              </p>
            </Notice>
          )}
          {!photos[0] && (
            <PhotoPicker label={en ? "📷 Strip photo (optional, helps the parent recognise it)" : "📷 पत्ती की फोटो (ज़रूरी नहीं — पहचानने में मदद)"} variant="secondary" size="lg" onPhoto={(p) => setPhotos([p])} />
          )}
          {manualStatus && <StatusChip status={manualStatus.status} lang={lang} />}
          <label className="flex flex-col gap-1 text-lg">
            {en ? "Medicine name (as printed)" : "दवा का नाम (जैसा छपा है)"}
            <input className="rounded-xl border-2 border-line p-3 text-xl" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {meds.length > 0 && (
            <label className="flex flex-col gap-1 text-lg">
              {en ? "Which scheduled medicine is this?" : "यह कौन सी दवा है (शेड्यूल से)?"}
              <select className="rounded-xl border-2 border-line p-3 text-xl" value={medId} onChange={(e) => setMedId(e.target.value)}>
                <option value="">{en ? "— Not linked —" : "— नहीं जोड़ी —"}</option>
                {meds.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
          <Btn size="xl" onClick={save}>
            ✓ {en ? "Save to box" : "डिब्बे में सेव करें"}
          </Btn>
          <p className="text-sm text-muted">
            {en ? "Source" : "स्रोत"}:{" "}
            {!expiry
              ? en ? "unknown" : "पता नहीं"
              : expiry.source === "photo_ai"
                ? en ? "read from photo by AI, confirmed by you" : "AI ने फोटो से पढ़ा, आपने पक्का किया"
                : expiry.source === "bill"
                  ? en ? `chemist's bill (${expiry.raw})` : `दुकान का बिल (${expiry.raw})`
                  : expiry.source === "batch_match"
                    ? en ? expiry.raw : `इसी बैच की दूसरी पत्ती (${expiry.raw})`
                    : expiry.source === "qr"
                      ? en ? "QR code on the pack" : "पैक का QR कोड"
                      : en ? `entered by you (${expiry.raw})` : `आपने डाला (${expiry.raw})`}
          </p>
        </Card>
      )}

      {stage === "saved" && (
        <Card className="flex flex-col gap-4 text-center">
          <p className="text-4xl">✅</p>
          {msg && <p className="text-2xl font-semibold">{msg.text}</p>}
          <Btn size="lg" onClick={reset}>
            ➕ {en ? "Add another strip" : "एक और पत्ती जोड़ें"}
          </Btn>
          <Btn variant="secondary" href="/caregiver/box">
            📦 {en ? "Open medicine box" : "दवा का डिब्बा देखें"}
          </Btn>
        </Card>
      )}
    </div>
  );
}
