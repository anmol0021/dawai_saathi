"use client";
// Option B — manual expiry: big month/year picker, typed text, or spoken date. Works offline
// (picker and typed parsing are pure client-side code; voice uses the on-device recogniser).
import { useState } from "react";
import { parseExpiry, parseSpokenDate } from "@/lib/expiry";
import { istDate } from "@/lib/ist";
import { monthName, t as tr, type Lang } from "@/lib/i18n";
import { api } from "@/lib/client/session";
import { canListen, listenOnce } from "@/lib/client/speech";
import { Btn, Notice } from "./ui";

export interface ExpiryValue {
  year: number;
  month: number;
  day: number | null;
  source: "manual_picker" | "manual_typed" | "manual_voice";
  raw: string;
}

export function ExpiryInput({ lang, initial, onConfirm }: { lang: Lang; initial?: { year: number; month: number } | null; onConfirm: (v: ExpiryValue) => void }) {
  const today = istDate();
  const cy = Number(today.slice(0, 4));
  const [tab, setTab] = useState<"pick" | "type" | "speak">("pick");
  const [year, setYear] = useState(initial?.year ?? cy + 1);
  const [month, setMonth] = useState(initial?.month ?? Number(today.slice(5, 7)));
  const [typed, setTyped] = useState("");
  const [suggest, setSuggest] = useState<{ year: number; month: number; day: number | null; raw: string; source: ExpiryValue["source"] } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const en = lang === "en";

  const fmt = (s: { year: number; month: number; day: number | null }) => `${s.day ? s.day + " " : ""}${monthName(lang, s.month)} ${s.year}`;

  function parseTyped() {
    const p = parseExpiry(typed, today);
    if (!p.date || !p.year || !p.month) {
      setNote(en ? "Couldn't understand. Try like 03/2027 or MAR 2027." : "समझ नहीं आया। ऐसे लिखें: 03/2027 या MAR 2027");
      setSuggest(null);
      return;
    }
    setNote(p.ambiguous ? (en ? "This could be read two ways — please check." : "इसे दो तरह पढ़ा जा सकता है — कृपया जाँचें।") : null);
    setSuggest({ year: p.year, month: p.month, day: p.day, raw: typed, source: "manual_typed" });
  }

  async function speakDate() {
    setNote(null);
    setSuggest(null);
    if (!canListen()) {
      setNote(en ? "Voice input isn't available on this browser. Please use the picker." : "इस ब्राउज़र में बोलकर डालना उपलब्ध नहीं है। ऊपर से चुनें।");
      return;
    }
    setListening(true);
    try {
      const text = await listenOnce(lang);
      let p = parseSpokenDate(text, today);
      if (!p.date) {
        // fallback to AI normalisation (e.g. unusual phrasing); result is still only a suggestion
        const r = await api<{ year: number | null; month: number | null; day: number | null }>("/api/voice/understand", {
          method: "POST",
          json: { kind: "date", transcript: text },
        }).catch(() => null);
        if (r?.year && r.month) p = { ...p, date: "x", year: r.year, month: r.month, day: r.day };
      }
      if (p.date && p.year && p.month) setSuggest({ year: p.year, month: p.month, day: p.day, raw: text, source: "manual_voice" });
      else setNote(`${en ? "Heard" : "सुना"}: “${text}”. ${en ? "Couldn't get a date. Please use the picker." : "तारीख समझ नहीं आई। ऊपर से चुनें।"}`);
    } catch {
      setNote(en ? "Didn't hear anything. Try again." : "कुछ सुनाई नहीं दिया। फिर से बोलें।");
    } finally {
      setListening(false);
    }
  }

  const years = Array.from({ length: 9 }, (_, i) => cy - 2 + i);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {(
          [
            ["pick", en ? "📅 Pick" : "📅 चुनें"],
            ["type", en ? "⌨️ Type" : "⌨️ लिखें"],
            ["speak", en ? "🎤 Speak" : "🎤 बोलें"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => (setTab(k), setSuggest(null), setNote(null))}
            className={`min-h-14 rounded-2xl border-2 text-lg font-semibold ${tab === k ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "pick" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col text-lg">
              {en ? "Month" : "महीना"}
              <select className="min-h-16 rounded-xl border-2 border-slate-300 p-2 text-2xl" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {String(i + 1).padStart(2, "0")} · {monthName(lang, i + 1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col text-lg">
              {en ? "Year" : "साल"}
              <select className="min-h-16 rounded-xl border-2 border-slate-300 p-2 text-2xl" value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-base text-slate-600">{en ? "Most strips print only month/year; we treat it as valid until the end of that month." : "ज़्यादातर पत्तियों पर सिर्फ़ महीना/साल होता है; हम उसे महीने के आखिरी दिन तक मानते हैं।"}</p>
          <Btn size="lg" onClick={() => onConfirm({ year, month, day: null, source: "manual_picker", raw: `${String(month).padStart(2, "0")}/${year}` })}>
            ✓ {fmt({ year, month, day: null })}
          </Btn>
        </div>
      )}

      {tab === "type" && (
        <div className="flex flex-col gap-3">
          <input
            className="rounded-xl border-2 border-slate-300 p-3 text-2xl"
            placeholder="03/27, MAR 2027, 31/03/2027"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && parseTyped()}
            aria-label="expiry"
          />
          <Btn size="lg" variant="secondary" onClick={parseTyped} disabled={!typed.trim()}>
            {en ? "Read" : "पढ़ें"}
          </Btn>
        </div>
      )}

      {tab === "speak" && (
        <div className="flex flex-col gap-3">
          <p className="text-lg text-slate-700">{en ? "Say e.g. “March 2027”" : "ऐसे बोलें: “मार्च 2027” या “मार्च सत्ताईस”"}</p>
          <Btn size="xl" onClick={speakDate} disabled={listening} className={listening ? "pulse" : ""}>
            {listening ? `🎤 ${tr(lang, "listening")}` : tr(lang, "speak")}
          </Btn>
        </div>
      )}

      {note && <Notice kind="warn">{note}</Notice>}

      {suggest && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-brand bg-teal-50 p-4">
          <p className="text-2xl font-semibold">{tr(lang, "did_you_mean", { value: fmt(suggest) })}</p>
          <div className="grid grid-cols-2 gap-3">
            <Btn size="lg" onClick={() => onConfirm({ ...suggest })}>
              {tr(lang, "yes")}
            </Btn>
            <Btn size="lg" variant="secondary" onClick={() => (setSuggest(null), setYear(suggest.year), setMonth(suggest.month), setTab("pick"))}>
              {tr(lang, "edit")}
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}
