"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError, session } from "@/lib/client/session";
import { enablePush, pushPermission, resyncPush } from "@/lib/client/push";
import type { SlotView } from "@/lib/doses";
import { type Lang } from "@/lib/i18n";
import { Btn, Card, Notice, Spinner, TopBar } from "@/components/ui";
import { SlotCard } from "@/components/ParentToday";

interface Dashboard {
  now: string;
  slots: SlotView[];
  family: { is_demo: boolean; virtual_now: string | null; fast_mode: boolean; code: string | null };
  parent: { id: string; name: string; whatsapp_linked: boolean; push_enabled: boolean } | null;
  adherence: { taken: number; total: number; percent: number | null; missed: { slot: string; scheduled_at: string }[] };
  alerts: { id: string; kind: string; payload: Record<string, unknown>; created_at: string }[];
  wa_last: { status: string; created_at: string } | null;
  weekly: {
    text: string;
    taken: number;
    total: number;
    days: { date: string; weekday: number; slots: { slot: string; time: string; status: "taken" | "missed" | "partial" | "pending" }[] }[];
  };
}

const WD = { hi: ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const CELL = { taken: "✓", missed: "✗", partial: "½", pending: "·" };
const CELL_CLS = { taken: "bg-green-100 text-green-900", missed: "bg-red-100 text-red-800 font-bold", partial: "bg-amber-100 text-amber-900", pending: "bg-slate-50 text-slate-400" };

const ALERT_TEXT: Record<string, { icon: string; hi: string; en: string }> = {
  missed_dose: { icon: "⚠️", hi: "दवा छूट गई", en: "Missed dose" },
  expiry_soon: { icon: "🟡", hi: "जल्द एक्सपायर", en: "Expiring soon" },
  expired: { icon: "🔴", hi: "पत्ती एक्सपायर", en: "Strip expired" },
  no_valid_strip: { icon: "🛒", hi: "नई पत्ती खरीदें", en: "Buy a new strip" },
  weekly_summary: { icon: "📊", hi: "हफ्ते का हाल", en: "Weekly summary" },
};

function DashboardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const lang: Lang = typeof window === "undefined" ? "hi" : session.lang;
  const en = lang === "en";
  const [d, setD] = useState<Dashboard | null>(null);
  const [perm, setPerm] = useState("default");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setD(await api<Dashboard>("/api/caregiver/dashboard"));
      setErr(null);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        session.clear();
        router.replace("/");
      } else setErr(en ? "Offline — showing nothing new" : "इंटरनेट नहीं है");
    }
  }, [router, en]);

  useEffect(() => {
    if (!session.token) return router.replace("/");
    if (session.role === "parent") return router.replace("/parent");
    load();
    setPerm(pushPermission());
    resyncPush();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load, router]);

  if (!d) return <main className="flex flex-1 items-center justify-center p-6">{err ? <Notice kind="warn">{err}</Notice> : <Spinner />}</main>;

  const joinUrl = d.family.code ? `${location.origin}/join/${d.family.code}` : null;
  const shareText = en
    ? `Join me on Dawai Saathi for medicine reminders. Open: ${joinUrl}  (code ${d.family.code})`
    : `दवाई साथी से जुड़ें — दवा की याद के लिए। खोलें: ${joinUrl}  (कोड ${d.family.code})`;
  const share = async () => {
    if (navigator.share) await navigator.share({ text: shareText }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank");
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      {err && <Notice kind="warn">{err}</Notice>}
      {d.family.is_demo && (
        <Notice kind="info">
          🧪 {en ? "Demo family (synthetic data)." : "डेमो परिवार (नकली डेटा)।"}{" "}
          <a className="font-semibold underline" href="/demo">
            {en ? "Open demo controls →" : "डेमो कंट्रोल खोलें →"}
          </a>
          {d.family.virtual_now && (
            <span className="block text-base">⏱ Demo time: {new Date(d.family.virtual_now).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}</span>
          )}
        </Notice>
      )}

      {(params.get("welcome") || (d.parent && !d.parent.push_enabled && !d.parent.whatsapp_linked)) && joinUrl && (
        <Card className="flex flex-col gap-3 border-2 border-brand">
          <h2 className="text-2xl font-bold">{en ? `Connect ${d.parent?.name}'s phone` : `${d.parent?.name} जी का फ़ोन जोड़ें`}</h2>
          <p className="text-lg">{en ? "Send this link to your parent. They tap it once — no password." : "यह लिंक माता/पिता को भेजें। एक बार दबाना है — कोई पासवर्ड नहीं।"}</p>
          <p className="text-center text-4xl font-bold tracking-[0.3em]">{d.family.code}</p>
          <Btn size="lg" onClick={share}>
            📤 {en ? "Share on WhatsApp" : "WhatsApp पर भेजें"}
          </Btn>
        </Card>
      )}

      {perm !== "granted" && perm !== "unsupported" && (
        <Card className="flex flex-col gap-2">
          <p className="text-lg">🔔 {en ? "Get alerts when a dose is missed or a strip expires." : "दवा छूटने या पत्ती एक्सपायर होने पर सूचना पाएँ।"}</p>
          <Btn onClick={async () => setPerm(await enablePush())}>{en ? "Turn on alerts" : "सूचना चालू करें"}</Btn>
        </Card>
      )}

      {d.parent && !d.parent.push_enabled && (
        <Notice kind="warn">
          📵 {en ? `Notifications are off on ${d.parent.name}'s phone.` : `${d.parent.name} जी के फ़ोन पर सूचना बंद है।`}{" "}
          {d.parent.whatsapp_linked ? (en ? "WhatsApp reminders will still go." : "WhatsApp पर याद फिर भी जाएगी।") : en ? "Ask them to open the app and tap 'Turn on reminders'." : "उनसे ऐप खोलकर 'याद दिलाना चालू करें' दबवाएँ।"}
        </Notice>
      )}

      <Card className="flex items-center justify-between">
        <div>
          <p className="text-base text-slate-600">{en ? "Last 7 days" : "पिछले 7 दिन"}</p>
          <p className="text-4xl font-bold">{d.adherence.percent === null ? "—" : `${d.adherence.percent}%`}</p>
          <p className="text-base">
            {d.adherence.taken}/{d.adherence.total} {en ? "doses taken" : "खुराक ली"}
          </p>
        </div>
        <div className="text-right text-base">
          <p>WhatsApp: {d.parent?.whatsapp_linked ? "✅" : "—"}</p>
          <p>{en ? "Push" : "सूचना"}: {d.parent?.push_enabled ? "✅" : "—"}</p>
          {d.wa_last && <p>{d.wa_last.status === "read" ? (en ? "Read ✓✓" : "पढ़ लिया ✓✓") : d.wa_last.status === "delivered" ? "✓✓" : d.wa_last.status}</p>}
        </div>
      </Card>

      {d.weekly.total > 0 && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">📊 {en ? "This week" : "यह हफ्ता"}</h2>
          <p className="text-lg">{d.weekly.text}</p>
          <div className="grid grid-cols-7 gap-1 text-center text-sm" role="table" aria-label="weekly doses">
            {d.weekly.days.map((day) => (
              <div key={day.date} className="flex flex-col gap-1" role="row">
                <span className="font-semibold text-slate-600">{WD[lang][day.weekday]}</span>
                {day.slots.length === 0 && <span className="rounded bg-slate-50 py-1 text-slate-300">—</span>}
                {day.slots.map((c) => (
                  <span key={c.time} title={`${c.slot} ${c.time}`} className={`rounded py-1 ${CELL_CLS[c.status]}`}>
                    {CELL[c.status]}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <p className="text-sm text-slate-500">{en ? "One box per medicine time (all pills at 8:00 count as one). ✓ taken · ✗ missed · ½ some · · upcoming" : "हर दवा-समय का एक खाना (8 बजे की सब गोलियाँ = एक)। ✓ ली · ✗ छूटी · ½ कुछ · · बाकी"}</p>
        </Card>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-bold">{en ? `${d.parent?.name}'s day` : `${d.parent?.name} जी का आज`}</h2>
        {d.slots.length === 0 ? (
          <Card className="flex flex-col gap-3">
            <p className="text-lg">{en ? "No medicines yet." : "अभी कोई दवा नहीं जोड़ी।"}</p>
            <Btn href="/caregiver/prescription">📄 {en ? "Scan prescription" : "पर्चा स्कैन करें"}</Btn>
          </Card>
        ) : (
          d.slots.map((s) => <SlotCard key={s.scheduled_at} slot={s} lang={lang} />)
        )}
      </section>

      {d.alerts.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-2xl font-bold">{en ? "Alerts" : "सूचनाएँ"}</h2>
          {d.alerts.map((a) => {
            const meta = ALERT_TEXT[a.kind] ?? { icon: "•", hi: a.kind, en: a.kind };
            const p = a.payload as { name?: string; medicines?: string[]; days_left?: number; slot?: string; hi?: string; en?: string };
            return (
              <Card key={a.id} className="flex items-start gap-3 py-3">
                <span className="text-2xl">{meta.icon}</span>
                <div>
                  <p className="text-lg font-semibold">
                    {meta[lang]}
                    {p.name ? `: ${p.name}` : ""}
                    {p.medicines ? `: ${p.medicines.join(", ")}` : ""}
                    {p.days_left !== undefined ? ` (${p.days_left} ${en ? "days" : "दिन"})` : ""}
                  </p>
                  {a.kind === "weekly_summary" && <p className="text-base">{p[lang]}</p>}
                  <p className="text-sm text-slate-500">{new Date(a.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" })}</p>
                </div>
              </Card>
            );
          })}
        </section>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Btn variant="secondary" href="/caregiver/prescription">
          📄 {en ? "Prescription" : "पर्चा"}
        </Btn>
        <Btn variant="secondary" href="/caregiver/strip">
          ➕ {en ? "Add strip" : "पत्ती जोड़ें"}
        </Btn>
        <Btn variant="secondary" href="/check">
          📷 {en ? "Check strip" : "पत्ती जाँचें"}
        </Btn>
        <Btn variant="secondary" href="/caregiver/box">
          📦 {en ? "Box" : "डिब्बा"}
        </Btn>
      </div>
    </main>
  );
}

export default function CaregiverHome() {
  return (
    <>
      <TopBar title="दवाई साथी" />
      <Suspense>
        <DashboardInner />
      </Suspense>
    </>
  );
}
