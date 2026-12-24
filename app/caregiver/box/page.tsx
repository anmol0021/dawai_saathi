"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/session";
import { foodText, slotName } from "@/lib/i18n";
import type { ExpiryStatus } from "@/lib/expiry";
import type { RiskMessage } from "@/lib/risk";
import { Btn, Card, Notice, Spinner, StatusChip, TopBar, useLang } from "@/components/ui";
import { RiskBlock } from "@/components/ParentToday";
import { ExpiryInput } from "@/components/ExpiryInput";
import { Logo } from "@/components/icons";

interface Strip {
  id: string;
  name_read: string | null;
  expiry_date: string | null;
  expiry_raw_text: string | null;
  expiry_source: string | null;
  status: ExpiryStatus;
  days_left: number | null;
  thumb: string | null;
  risk: RiskMessage | null;
  suggested_medicine_id?: string | null;
}
interface Med {
  id: string;
  display_name: string;
  name_hi: string | null;
  strength: string | null;
  slots: string[];
  as_needed: boolean;
  food_relation: string;
  end_date: string | null;
  source: string;
  prescription_image: string | null;
  use_first_strip_id: string | null;
  strips: Strip[];
}

const SOURCE_LABEL: Record<string, { hi: string; en: string }> = {
  photo_ai: { hi: "AI ने फोटो से पढ़ा", en: "read by AI from photo" },
  manual_picker: { hi: "हाथ से चुना", en: "picked manually" },
  manual_typed: { hi: "हाथ से लिखा", en: "typed manually" },
  manual_voice: { hi: "बोलकर डाला", en: "spoken" },
  qr: { hi: "QR से", en: "from QR" },
};

export default function BoxPage() {
  const { lang } = useLang();
  const en = lang === "en";
  const [data, setData] = useState<{ medicines: Med[]; unlinked: Strip[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dating, setDating] = useState<string | null>(null); // strip id being given a date
  const load = useCallback(() => api<{ medicines: Med[]; unlinked: Strip[] }>("/api/box").then(setData).catch((e) => setErr(String(e.message))), []);
  useEffect(() => {
    load();
  }, [load]);

  const link = async (stripId: string, medicineId: string) => {
    await api(`/api/strip/${stripId}`, { method: "PATCH", json: { medicine_id: medicineId } });
    load();
  };
  const removeStrip = async (id: string) => {
    if (!confirm(en ? "Remove this strip?" : "यह पत्ती हटाएँ?")) return;
    await api(`/api/strip/${id}`, { method: "DELETE" });
    load();
  };
  const stopMed = async (id: string) => {
    if (!confirm(en ? "Stop reminders for this medicine?" : "इस दवा की याद बंद करें?")) return;
    await api(`/api/medicines/${id}`, { method: "DELETE" });
    load();
  };

  const StripRow = ({ s, first }: { s: Strip; first?: boolean }) => (
    <div className={`flex flex-col gap-2 rounded-xl border p-3 ${s.status === "expired" ? "border-red-400 bg-red-50" : "border-line"}`}>
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.thumb ? <img src={s.thumb} alt="" loading="lazy" className="h-16 w-16 flex-none rounded-2xl object-cover ring-1 ring-line" /> : <div className="flex h-16 w-16 flex-none items-center justify-center rounded-2xl bg-brand-soft"><Logo size={34} /></div>}
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={s.status} lang={lang} />
            {first && <span className="rounded-full bg-teal-100 px-2 py-1 text-sm font-semibold text-teal-900">⭐ {en ? "Use this first" : "पहले यह इस्तेमाल करें"}</span>}
          </div>
          <p className="text-base">
            {s.name_read && <b>{s.name_read} · </b>}
            EXP {s.expiry_date ?? "?"}
            {s.days_left !== null && s.status !== "expired" ? ` (${s.days_left} ${en ? "days" : "दिन"})` : ""}
          </p>
          <p className="text-sm text-muted">
            {en ? "Source" : "स्रोत"}: {SOURCE_LABEL[s.expiry_source ?? ""]?.[lang] ?? "—"} {s.expiry_raw_text ? `(“${s.expiry_raw_text}”)` : ""}
          </p>
        </div>
      </div>
      {s.risk && s.status === "expired" && <RiskBlock risk={s.risk} lang={lang} />}
      {s.status === "unknown" &&
        (dating === s.id ? (
          <ExpiryInput
            lang={lang}
            onConfirm={async (v) => {
              await api(`/api/strip/${s.id}`, { method: "PATCH", json: { expiry: { year: v.year, month: v.month, day: v.day }, expiry_source: v.source, expiry_raw_text: v.raw } });
              setDating(null);
              load();
            }}
          />
        ) : (
          <Btn size="md" variant="secondary" onClick={() => setDating(s.id)}>
            📅 {en ? "Add the expiry date" : "एक्सपायरी तारीख डालें"}
          </Btn>
        ))}
      <button className="self-end text-sm text-red-700 underline" onClick={() => removeStrip(s.id)}>
        {en ? "Remove strip" : "पत्ती हटाएँ"}
      </button>
    </div>
  );

  return (
    <>
      <TopBar title={en ? "Medicine box" : "दवा का डिब्बा"} back="/caregiver" />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
        {err && <Notice kind="bad">{err}</Notice>}
        {!data && !err && <Spinner />}
        {data?.medicines.map((m) => {
          const allBad = m.strips.length > 0 && m.strips.every((s) => s.status === "expired" || s.status === "unknown");
          return (
            <Card key={m.id} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-bold">
                    {m.display_name}
                    {m.name_hi && lang === "hi" ? ` · ${m.name_hi}` : ""}
                  </h2>
                  <p className="text-lg">
                    {m.as_needed ? (en ? "Only when needed (SOS)" : "सिर्फ़ ज़रूरत पर (SOS)") : m.slots.map((s) => slotName(lang, s)).join(" · ")}
                    {foodText(lang, m.food_relation)}
                    {m.end_date ? ` · ${en ? "until" : "तक"} ${m.end_date}` : ""}
                  </p>
                  <p className="text-sm text-muted">
                    📄 {m.source === "prescription_ai" ? (en ? "From doctor's prescription (confirmed by you)" : "डॉक्टर के पर्चे से (आपने पक्का किया)") : en ? "Added manually" : "हाथ से जोड़ी"}
                    {m.prescription_image && (
                      <>
                        {" · "}
                        <a href={m.prescription_image} target="_blank" rel="noreferrer" className="underline">
                          {en ? "view" : "देखें"}
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <button className="text-sm text-red-700 underline" onClick={() => stopMed(m.id)}>
                  {en ? "Stop" : "बंद करें"}
                </button>
              </div>
              {allBad && <Notice kind="bad">🛒 {en ? "No valid strip left. Buy a new strip." : "कोई ठीक पत्ती नहीं है। नई पत्ती खरीदें।"}</Notice>}
              {m.strips.length === 0 && <p className="text-base text-muted">{en ? "No strip added yet." : "अभी कोई पत्ती नहीं जोड़ी।"}</p>}
              {m.strips.map((s) => (
                <StripRow key={s.id} s={s} first={m.use_first_strip_id === s.id} />
              ))}
            </Card>
          );
        })}
        {data && data.unlinked.length > 0 && (
          <Card className="flex flex-col gap-3">
            <h2 className="text-xl font-bold">{en ? "Strips not linked to a schedule" : "बिना शेड्यूल वाली पत्तियाँ"}</h2>
            {data.unlinked.map((s) => (
              <div key={s.id} className="flex flex-col gap-2">
                <StripRow s={s} />
                {s.suggested_medicine_id && (
                  <Btn size="md" variant="secondary" onClick={() => link(s.id, s.suggested_medicine_id!)}>
                    🔗 {en ? "Link to" : "जोड़ें:"} {data.medicines.find((m) => m.id === s.suggested_medicine_id)?.display_name}
                  </Btn>
                )}
              </div>
            ))}
          </Card>
        )}
        <Btn href="/caregiver/strip">➕ {en ? "Add strip" : "पत्ती जोड़ें"}</Btn>
      </main>
    </>
  );
}
