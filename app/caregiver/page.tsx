"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError, session } from "@/lib/client/session";
import { PushCard } from "@/components/PushCard";
import { IconBell, IconBox, IconCamera, IconChart, IconDoc, IconPlus } from "@/components/icons";
import type { SlotView } from "@/lib/doses";
import { Btn, Card, Notice, Spinner, TopBar, useLang } from "@/components/ui";
import { SlotCard } from "@/components/ParentToday";

interface Dashboard {
  now: string;
  slots: SlotView[];
  family: { is_demo: boolean; virtual_now: string | null; fast_mode: boolean; code: string | null };
  parent: { id: string; name: string; push_enabled: boolean } | null;
  adherence: { taken: number; total: number; percent: number | null; missed: { slot: string; scheduled_at: string }[] };
  alerts: { id: string; kind: string; payload: Record<string, unknown>; created_at: string }[];
  weekly: {
    text: string;
    taken: number;
    total: number;
    days: { date: string; weekday: number; slots: { slot: string; time: string; status: "taken" | "missed" | "partial" | "pending" }[] }[];
  };
}

const WD = { hi: ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const CELL = { taken: "✓", missed: "✗", partial: "½", pending: "·" };
const CELL_CLS = { taken: "bg-ok-soft text-green-800 font-bold", missed: "bg-bad text-white font-bold", partial: "bg-saffron-soft text-amber-900 font-bold", pending: "bg-stone-50 text-stone-400 ring-1 ring-inset ring-stone-200" };

const ALERT_TEXT: Record<string, { icon: string; hi: string; en: string }> = {
  missed_dose: { icon: "⚠️", hi: "दवा छूट गई", en: "Missed dose" },
  expiry_soon: { icon: "🟡", hi: "जल्द एक्सपायर", en: "Expiring soon" },
  expired: { icon: "🔴", hi: "पत्ती एक्सपायर", en: "Strip expired" },
  no_valid_strip: { icon: "🛒", hi: "नई पत्ती खरीदें", en: "Buy a new strip" },
  weekly_summary: { icon: "📊", hi: "हफ्ते का हाल", en: "Weekly summary" },
  not_taken: { icon: "✗", hi: "दवा नहीं ली (बताया)", en: "Said not taken" },
};

function DashboardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { lang } = useLang();
  const en = lang === "en";
  const [d, setD] = useState<Dashboard | null>(null);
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
    else {
      await navigator.clipboard?.writeText(shareText).catch(() => {});
      alert(en ? "Link copied — paste it in any chat app." : "लिंक कॉपी हो गया — किसी भी चैट में भेजें।");
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      {err && <Notice kind="warn">{err}</Notice>}
      {d.family.is_demo && (
        <a href="/demo" className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-brand-soft px-4 py-3 text-base text-teal-950">
          <span>
            🧪 <b>{en ? "Demo family" : "डेमो परिवार"}</b> · {en ? "synthetic data" : "नकली डेटा"}
            {d.family.virtual_now && (
              <span className="block text-sm text-teal-800">
                Demo time {new Date(d.family.virtual_now).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </span>
          <span className="whitespace-nowrap font-semibold underline">{en ? "Controls →" : "कंट्रोल →"}</span>
        </a>
      )}

      {(params.get("welcome") || (d.parent && !d.parent.push_enabled)) && joinUrl && (
        <Card className="flex flex-col gap-3 !border-2 !border-brand">
          <h2 className="text-2xl font-bold">{en ? `Connect ${d.parent?.name}'s phone` : `${d.parent?.name} जी का फ़ोन जोड़ें`}</h2>
          <p className="text-lg">{en ? "Send this link to your parent. They tap it once — no password." : "यह लिंक माता/पिता को भेजें। एक बार दबाना है — कोई पासवर्ड नहीं।"}</p>
          <p className="rounded-2xl bg-brand-soft py-3 text-center text-4xl font-bold tracking-[0.3em] text-brand">{d.family.code}</p>
          <Btn size="lg" onClick={share}>
            📤 {en ? "Send the link" : "लिंक भेजें"}
          </Btn>
        </Card>
      )}

      {/* At a glance */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="flex flex-col gap-1">
          <p className="text-sm font-semibold uppercase tracking-wide text-muted">{en ? "Last 7 days" : "पिछले 7 दिन"}</p>
          <p className={`text-4xl font-extrabold ${d.adherence.percent === null ? "" : d.adherence.percent >= 90 ? "text-ok" : d.adherence.percent >= 70 ? "text-warn" : "text-bad"}`}>
            {d.adherence.percent === null ? "—" : `${d.adherence.percent}%`}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-stone-100" aria-hidden>
            <div className="h-full rounded-full bg-ok" style={{ width: `${d.adherence.percent ?? 0}%` }} />
          </div>
          <p className="text-sm text-muted">
            {d.adherence.taken}/{d.adherence.total} {en ? "doses taken" : "खुराक ली"}
          </p>
        </Card>
        <Card className="flex flex-col gap-2">
          <p className="text-sm font-semibold uppercase tracking-wide text-muted">{en ? `${d.parent?.name}'s phone` : `${d.parent?.name} जी का फ़ोन`}</p>
          <p className={`inline-flex items-center gap-1.5 text-base font-semibold ${d.parent?.push_enabled ? "text-ok" : "text-bad"}`}>
            <IconBell size={18} /> {d.parent?.push_enabled ? (en ? "Reminders on" : "याद चालू") : en ? "Reminders off" : "याद बंद"}
          </p>
          <p className="text-sm text-muted">{d.parent?.push_enabled ? (en ? "Phone rings at dose time" : "दवा के समय फ़ोन बजेगा") : en ? "Ask them to tap 'Turn on reminders'" : "'याद दिलाना चालू करें' दबवाएँ"}</p>
        </Card>
      </div>

      {d.parent && !d.parent.push_enabled && (
        <Notice kind="warn">
          {en ? `Notifications are off on ${d.parent.name}'s phone.` : `${d.parent.name} जी के फ़ोन पर सूचना बंद है।`}{" "}
          {en ? "Ask them to open the app and tap 'Turn on reminders'." : "उनसे ऐप खोलकर 'याद दिलाना चालू करें' दबवाएँ।"}
        </Notice>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-2xl font-bold">{en ? `${d.parent?.name}'s day` : `${d.parent?.name} जी का आज`}</h2>
        {d.slots.length === 0 ? (
          <Card className="flex flex-col gap-3">
            <p className="text-lg">{en ? "No medicines yet." : "अभी कोई दवा नहीं जोड़ी।"}</p>
            <Btn href="/caregiver/prescription">
              <IconDoc /> {en ? "Scan prescription" : "पर्चा स्कैन करें"}
            </Btn>
          </Card>
        ) : (
          d.slots.map((s) => <SlotCard key={s.scheduled_at} slot={s} lang={lang} compact />)
        )}
      </section>

      {d.weekly.total > 0 && (
        <Card className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <IconChart size={22} /> {en ? "This week" : "यह हफ्ता"}
          </h2>
          <p className="text-lg leading-snug">{d.weekly.text}</p>
          <div className="grid grid-cols-7 gap-1.5 text-center text-sm" role="table" aria-label="weekly doses">
            {d.weekly.days.map((day) => (
              <div key={day.date} className="flex flex-col gap-1.5" role="row">
                <span className="font-semibold text-muted">{WD[lang][day.weekday]}</span>
                {day.slots.length === 0 && <span className="rounded-lg bg-stone-50 py-1.5 text-stone-300">—</span>}
                {day.slots.map((c) => (
                  <span key={c.time} title={`${c.slot} ${c.time}`} className={`rounded-lg py-1.5 ${CELL_CLS[c.status]}`}>
                    {CELL[c.status]}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <p className="text-sm text-muted">{en ? "One box per medicine time. ✓ taken · ✗ missed · ½ some · · upcoming" : "हर दवा-समय का एक खाना। ✓ ली · ✗ छूटी · ½ कुछ · · बाकी"}</p>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        {[
          { href: "/caregiver/prescription", icon: <IconDoc size={28} />, label: en ? "Scan prescription" : "पर्चा स्कैन" },
          { href: "/caregiver/strip", icon: <IconPlus size={28} />, label: en ? "Add strip" : "पत्ती जोड़ें" },
          { href: "/check", icon: <IconCamera size={28} />, label: en ? "Check strip" : "पत्ती जाँचें" },
          { href: "/caregiver/box", icon: <IconBox size={28} />, label: en ? "Medicine box" : "दवा का डिब्बा" },
        ].map((a) => (
          <a key={a.href} href={a.href} className="flex flex-col items-start gap-2 rounded-3xl border border-line bg-white p-4 shadow-[var(--shadow-card)] active:scale-[0.98]">
            <span className="rounded-2xl bg-brand-soft p-2.5 text-brand">{a.icon}</span>
            <span className="text-lg font-bold leading-tight">{a.label}</span>
          </a>
        ))}
      </div>

      {d.alerts.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-2xl font-bold">{en ? "Alerts" : "सूचनाएँ"}</h2>
          {d.alerts.map((a) => {
            const meta = ALERT_TEXT[a.kind] ?? { icon: "•", hi: a.kind, en: a.kind };
            const p = a.payload as { name?: string; medicines?: string[]; days_left?: number; slot?: string; hi?: string; en?: string };
            return (
              <div key={a.id} className="flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3">
                <span className="text-2xl leading-none">{meta.icon}</span>
                <div className="min-w-0">
                  <p className="text-base font-semibold">
                    {meta[lang]}
                    {p.name ? `: ${p.name}` : ""}
                    {p.medicines ? `: ${p.medicines.join(", ")}` : ""}
                    {p.days_left !== undefined ? ` (${p.days_left} ${en ? "days" : "दिन"})` : ""}
                  </p>
                  {a.kind === "weekly_summary" && <p className="text-base">{p[lang]}</p>}
                  <p className="text-sm text-muted">{new Date(a.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" })}</p>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <PushCard lang={lang} role="caregiver" />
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
