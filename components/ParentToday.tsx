"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError, postOrQueue, session } from "@/lib/client/session";
import { canListen, listenOnce, recordClip, speak } from "@/lib/client/speech";
import { enablePush, pushPermission, resyncPush } from "@/lib/client/push";
import { matchIntent } from "@/lib/intent";
import { foodText, formatTime, qtyText, slotName, t as tr, type Lang } from "@/lib/i18n";
import type { MedView, SlotView } from "@/lib/doses";
import type { RiskMessage } from "@/lib/risk";
import { Btn, Card, LangToggle, Notice, Spinner } from "./ui";

interface Banner {
  stock_id: string;
  name: string;
  name_hi: string | null;
  status: "expired" | "soon";
  days_left: number | null;
  photo: string | null;
  risk: RiskMessage | null;
  expired_text: string | null;
}
interface Today {
  now: string;
  today: string;
  slots: SlotView[];
  due_scheduled_at: string | null;
  due_speech: string | null;
  parent_name: string;
  banners: Banner[];
  family: { is_demo: boolean; virtual_now: string | null };
}

const medName = (lang: Lang, m: MedView) => (lang === "hi" && m.name_hi ? `${m.name_hi}` : m.name) + (m.strength ? ` ${m.strength}` : "");
const FOOD_ICON: Record<string, string> = { before: "🍽️⬅️", after: "🍽️✓", with: "🍽️", any: "" };

export function ParentToday({ focusDoseId }: { focusDoseId?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const lang: Lang = typeof window === "undefined" ? "hi" : session.lang;
  const t = (k: Parameters<typeof tr>[1], v?: Record<string, string | number>) => tr(lang, k, v);
  const [data, setData] = useState<Today | null>(null);
  const [offline, setOffline] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "warn" | "bad"; text: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [perm, setPerm] = useState<string>("default");
  const spokenFor = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<Today>("/api/today");
      setData(d);
      setOffline(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        session.clear();
        router.replace("/");
        return;
      }
      setOffline(true);
    }
  }, [router]);

  useEffect(() => {
    if (!session.token) {
      router.replace("/");
      return;
    }
    load();
    setPerm(pushPermission());
    resyncPush();
    const id = setInterval(load, 60_000); // fallback if push is denied: poll while open
    const onFlush = () => load();
    window.addEventListener("outbox-flushed", onFlush);
    window.addEventListener("online", load);
    return () => {
      clearInterval(id);
      window.removeEventListener("outbox-flushed", onFlush);
      window.removeEventListener("online", load);
    };
  }, [load, router]);

  // Read the reminder aloud when a slot becomes due (or when opened from a notification)
  useEffect(() => {
    if (!data?.due_scheduled_at || !data.due_speech) return;
    if (spokenFor.current === data.due_scheduled_at) return;
    spokenFor.current = data.due_scheduled_at;
    navigator.vibrate?.([300, 150, 300]);
    speak(data.due_speech, lang).then((ok) => setNeedTap(!ok));
    // Autoplay may be blocked until the user taps; show a pulsing "listen" button meanwhile
    const timer = setTimeout(() => {
      if (!speechSynthesis?.speaking) setNeedTap(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [data?.due_scheduled_at, data?.due_speech, lang, params]);

  const focusSlot =
    data?.slots.find((s) => s.meds.some((m) => m.dose_id === focusDoseId)) ??
    data?.slots.find((s) => s.scheduled_at === data?.due_scheduled_at) ??
    null;

  async function respond(status: "taken" | "later" | "not_taken", source: "button" | "voice") {
    if (!focusSlot) return;
    const doseId = focusSlot.meds[0].dose_id;
    // optimistic update
    setData((d) =>
      d && {
        ...d,
        slots: d.slots.map((s) =>
          s.scheduled_at === focusSlot.scheduled_at
            ? { ...s, status: status === "later" ? "upcoming" : status, meds: s.meds.map((m) => ({ ...m, status: status === "later" ? "pending" : status })) }
            : s,
        ),
        due_scheduled_at: null,
      },
    );
    try {
      const r = await postOrQueue(`/api/dose/${doseId}/respond`, { status, source });
      const text = status === "taken" ? (r.queued ? t("saved_offline") : t("recorded_thanks")) : status === "later" ? t("wa_snoozed") : t("wa_not_taken_ack");
      setMsg({ kind: status === "taken" ? "ok" : "warn", text });
      speak(text.replace(/[✓✔]/g, ""), lang);
      if (!r.queued) setTimeout(load, 500);
    } catch {
      setMsg({ kind: "bad", text: t("not_understood") });
    }
  }

  async function voiceReply() {
    setListening(true);
    setMsg(null);
    try {
      let intent: string | null = null;
      if (canListen()) {
        const text = await listenOnce(lang).catch(() => "");
        intent = matchIntent(text);
        if (!intent && text) {
          const r = await api<{ intent: string }>("/api/voice/understand", { method: "POST", json: { kind: "dose_intent", transcript: text } }).catch(() => null);
          intent = r?.intent ?? null;
        }
      } else {
        const clip = await recordClip(4000);
        const fd = new FormData();
        fd.append("kind", "dose_intent");
        fd.append("audio", clip, "reply.webm");
        const r = await api<{ intent: string }>("/api/voice/understand", { method: "POST", body: fd }).catch(() => null);
        intent = r?.intent ?? null;
      }
      if (intent === "taken" || intent === "later" || intent === "not_taken") await respond(intent, "voice");
      else {
        // Never assume "taken" when unsure
        setMsg({ kind: "warn", text: t("not_understood") });
        speak(t("not_understood"), lang);
      }
    } finally {
      setListening(false);
    }
  }

  if (!data)
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        {offline ? <Notice kind="warn">{lang === "hi" ? "इंटरनेट नहीं है। थोड़ी देर में फिर खोलें।" : "No internet. Please try again soon."}</Notice> : <Spinner label={t("reading")} />}
      </main>
    );

  const clock = data.family.virtual_now ? new Date(data.family.virtual_now) : null;
  const others = data.slots.filter((s) => s !== focusSlot);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4 pb-10 text-xl">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">
            {lang === "hi" ? `नमस्ते ${data.parent_name} जी 🙏` : `Hello ${data.parent_name} 🙏`}
          </h1>
          {clock && (
            <p className="text-base text-slate-500">
              ⏱ Demo time: {clock.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}
            </p>
          )}
        </div>
        <div className="rounded-full bg-brand px-1 py-1 text-white">
          <LangToggle />
        </div>
      </header>

      {offline && <Notice kind="warn">{lang === "hi" ? "📴 इंटरनेट नहीं है — पुरानी जानकारी दिख रही है" : "📴 Offline — showing saved data"}</Notice>}

      {perm !== "granted" && perm !== "unsupported" && (
        <Card className="flex flex-col gap-3 border-amber-400 bg-amber-50">
          <p className="text-xl">
            🔔 {lang === "hi" ? "दवा के समय फ़ोन पर घंटी बजे, इसके लिए नीचे बटन दबाएँ और फिर 'Allow' दबाएँ।" : "To get a ring at medicine time, tap below and then tap 'Allow'."}
          </p>
          <Btn size="lg" onClick={async () => setPerm(await enablePush())}>
            {lang === "hi" ? "याद दिलाना चालू करें" : "Turn on reminders"}
          </Btn>
        </Card>
      )}

      {data.banners
        .filter((b) => b.status === "expired")
        .map((b) => (
          <Card key={b.stock_id} className="flex flex-col gap-2 border-2 border-red-500 bg-red-50">
            <div className="flex gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.photo && <img src={b.photo} alt="" className="h-20 w-20 rounded-xl object-cover" />}
              <div>
                <p className="text-2xl font-bold text-red-800">🔴 {lang === "hi" && b.name_hi ? b.name_hi : b.name}</p>
                <p className="text-lg font-semibold text-red-900">{b.expired_text}</p>
              </div>
            </div>
            {b.risk && <RiskBlock risk={b.risk} lang={lang} />}
          </Card>
        ))}

      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      {focusSlot ? (
        <SlotCard slot={focusSlot} lang={lang} big>
          {(focusSlot.status === "due" || focusSlot.status === "upcoming" || focusSlot.status === "missed") && (
            <div className="mt-3 flex flex-col gap-3">
              {needTap && data.due_speech && (
                <Btn size="lg" variant="secondary" className="pulse" onClick={() => speak(data.due_speech!, lang).then(() => setNeedTap(false))}>
                  {t("listen")}
                </Btn>
              )}
              <Btn size="xl" variant="ok" className="min-h-24 !text-4xl" onClick={() => respond("taken", "button")}>
                {t("taken")}
              </Btn>
              <div className="grid grid-cols-2 gap-3">
                <Btn size="lg" variant="secondary" onClick={() => respond("later", "button")}>
                  ⏰ {lang === "hi" ? "बाद में" : "Later"}
                </Btn>
                <Btn size="lg" variant="danger" onClick={() => respond("not_taken", "button")}>
                  ✗ {t("not_taken")}
                </Btn>
              </div>
              <Btn size="lg" variant="secondary" onClick={voiceReply} disabled={listening} className={listening ? "pulse" : ""}>
                {listening ? `🎤 ${t("listening")}` : lang === "hi" ? "🎤 बोलकर बताएँ ('ले ली')" : "🎤 Say it ('taken')"}
              </Btn>
            </div>
          )}
        </SlotCard>
      ) : (
        <Card className="text-center text-2xl">{lang === "hi" ? "अभी कोई दवा बाकी नहीं है 👍" : "No medicine due right now 👍"}</Card>
      )}

      <Btn size="xl" variant="secondary" href="/check" className="!text-2xl">
        📷 {lang === "hi" ? "पत्ती जाँचें" : "Check a strip"}
      </Btn>

      {others.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-2xl font-bold">{lang === "hi" ? "आज की दवाएँ" : "Today's medicines"}</h2>
          {others.map((s) => (
            <SlotCard key={s.scheduled_at} slot={s} lang={lang} />
          ))}
        </section>
      )}

      {data.banners
        .filter((b) => b.status === "soon")
        .map((b) => (
          <Notice key={b.stock_id} kind="warn">
            🟡 {lang === "hi" && b.name_hi ? b.name_hi : b.name}: {b.risk?.text}
          </Notice>
        ))}
    </main>
  );
}

const SLOT_STATUS: Record<SlotView["status"], { hi: string; en: string; cls: string }> = {
  upcoming: { hi: "बाकी है", en: "Upcoming", cls: "bg-slate-100 text-slate-700" },
  due: { hi: "अभी लें", en: "Take now", cls: "bg-amber-200 text-amber-950" },
  taken: { hi: "ले ली ✓", en: "Taken ✓", cls: "bg-green-100 text-green-900" },
  partial: { hi: "कुछ ली", en: "Partly taken", cls: "bg-amber-100 text-amber-900" },
  missed: { hi: "छूट गई", en: "Missed", cls: "bg-red-100 text-red-900" },
  not_taken: { hi: "नहीं ली", en: "Not taken", cls: "bg-red-100 text-red-900" },
};

export function SlotCard({ slot, lang, big, children }: { slot: SlotView; lang: Lang; big?: boolean; children?: React.ReactNode }) {
  const st = SLOT_STATUS[slot.status];
  return (
    <Card className={big ? "border-2 border-brand" : ""}>
      <div className="flex items-center justify-between">
        <h3 className={big ? "text-3xl font-bold" : "text-2xl font-semibold"}>
          {slotName(lang, slot.slot)} · {formatTime(lang, slot.time)}
        </h3>
        <span className={`rounded-full px-3 py-1 text-base font-semibold ${st.cls}`}>{st[lang]}</span>
      </div>
      <ul className="mt-3 flex flex-col gap-3">
        {slot.meds.map((m) => (
          <li key={m.dose_id} className="flex gap-3">
            {m.strip_photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.strip_photo} alt="" loading="lazy" className={`${big ? "h-28 w-28" : "h-16 w-16"} flex-none rounded-xl object-cover`} />
            ) : (
              <div className={`${big ? "h-28 w-28 text-5xl" : "h-16 w-16 text-3xl"} flex flex-none items-center justify-center rounded-xl bg-slate-100`}>💊</div>
            )}
            <div className="flex flex-col gap-1">
              <span className={big ? "text-3xl font-bold" : "text-xl font-semibold"}>{medName(lang, m)}</span>
              <span className={big ? "text-2xl" : "text-lg"}>
                {qtyText(lang, m.quantity, m.form)}
                {foodText(lang, m.food_relation)} {FOOD_ICON[m.food_relation]}
              </span>
              <span className="text-sm text-slate-500">📄 {m.source === "prescription_ai" ? tr(lang, "from_prescription") : lang === "hi" ? "परिवार ने डाला" : "Added by family"}</span>
              {m.strip?.status === "expired" && <span className="text-lg font-bold text-red-700">🔴 {tr(lang, "expired_on_dose")}</span>}
              {m.strip?.status === "soon" && <span className="text-base text-amber-800">🟡 {tr(lang, "status_soon")}</span>}
              {m.strip?.status === "unknown" && (
                <span className="text-base text-slate-700">⚪ {lang === "hi" ? "इस पत्ती की तारीख नहीं पता — परिवार से पूछें" : "This strip's expiry is unknown — ask your family"}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {children}
    </Card>
  );
}

export function RiskBlock({ risk, lang }: { risk: RiskMessage; lang: Lang }) {
  return (
    <div className="flex flex-col gap-1 text-lg">
      <p>{risk.text}</p>
      {risk.source_url && (
        <p className="text-sm text-slate-600">
          {tr(lang, "source")}:{" "}
          <a href={risk.source_url} target="_blank" rel="noreferrer" className="underline">
            {risk.source_title}
          </a>
        </p>
      )}
      <p className="text-base font-semibold">{risk.ask_professional}</p>
    </div>
  );
}

export { Link };
