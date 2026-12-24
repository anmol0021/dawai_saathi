"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError, logout, postOrQueue, session } from "@/lib/client/session";
import { canListen, listenOnce, recordClip, speak } from "@/lib/client/speech";
import { matchIntent } from "@/lib/intent";
import { foodText, formatTime, qtyText, slotName, t as tr, type Lang } from "@/lib/i18n";
import type { MedView, SlotView } from "@/lib/doses";
import type { RiskMessage } from "@/lib/risk";
import { Btn, Card, LangToggle, Notice, Spinner, useLang } from "./ui";
import { IconAlert, IconCamera, IconCheck, IconClock, IconFood, IconMic, IconSpeaker, IconX, Logo } from "./icons";
import { PushCard } from "./PushCard";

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


export function ParentToday({ focusDoseId }: { focusDoseId?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { lang } = useLang();
  const t = (k: Parameters<typeof tr>[1], v?: Record<string, string | number>) => tr(lang, k, v);
  const [data, setData] = useState<Today | null>(null);
  const [offline, setOffline] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "warn" | "bad"; text: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [needTap, setNeedTap] = useState(false);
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
  const expired = data.banners.filter((b) => b.status === "expired");
  const soon = data.banners.filter((b) => b.status === "soon");
  const actionable = focusSlot && (focusSlot.status === "due" || focusSlot.status === "upcoming" || focusSlot.status === "missed");
  const dateLine = new Date(data.now).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 pb-10 text-xl">
      {/* Greeting band */}
      <header className="rounded-b-[2rem] bg-gradient-to-br from-brand to-brand-dark px-5 pb-6 pt-5 text-white shadow-md">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex-none rounded-2xl ring-2 ring-white/30">
              <Logo size={44} />
            </span>
            <div className="min-w-0">
              <p className="text-base text-teal-50/90">{lang === "hi" ? "नमस्ते 🙏" : "Hello 🙏"}</p>
              <h1 className="truncate text-3xl font-bold leading-tight">{lang === "hi" ? `${data.parent_name} जी` : data.parent_name}</h1>
              <p className="text-sm text-teal-50/90">{dateLine}</p>
            </div>
          </div>
          <LangToggle />
        </div>
        {clock && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-sm">
            <IconClock size={16} /> Demo time {clock.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}
          </p>
        )}
      </header>

      <div className="flex flex-col gap-4 px-4">
        {offline && <Notice kind="warn">{lang === "hi" ? "📴 इंटरनेट नहीं है — पुरानी जानकारी दिख रही है" : "📴 Offline — showing saved data"}</Notice>}
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

        {/* The one thing to do now */}
        {focusSlot ? (
          <SlotCard slot={focusSlot} lang={lang} big>
            {actionable && (
              <div className="mt-4 flex flex-col gap-3">
                {needTap && data.due_speech && (
                  <Btn size="lg" variant="secondary" className="pulse" onClick={() => speak(data.due_speech!, lang).then(() => setNeedTap(false))}>
                    <IconSpeaker /> {lang === "hi" ? "सुनें" : "Listen"}
                  </Btn>
                )}
                <Btn size="xl" variant="ok" className="min-h-24 !rounded-3xl !text-4xl" onClick={() => respond("taken", "button")}>
                  <IconCheck size={40} strokeWidth={3} /> {lang === "hi" ? "ले ली" : "Taken"}
                </Btn>
                <div className="grid grid-cols-2 gap-3">
                  <Btn size="lg" variant="secondary" className="whitespace-nowrap !px-3" onClick={() => respond("later", "button")}>
                    <IconClock /> {lang === "hi" ? "बाद में" : "Later"}
                  </Btn>
                  <Btn size="lg" variant="danger" className="whitespace-nowrap !px-3" onClick={() => respond("not_taken", "button")}>
                    <IconX /> {t("not_taken")}
                  </Btn>
                </div>
                <Btn size="lg" variant="secondary" onClick={voiceReply} disabled={listening} className={`whitespace-nowrap ${listening ? "pulse" : ""}`}>
                  <IconMic /> {listening ? t("listening") : lang === "hi" ? "बोलकर बताएँ" : "Say it"}
                  {!listening && <span className="text-base font-normal text-muted">{lang === "hi" ? "“ले ली”" : "“taken”"}</span>}
                </Btn>
              </div>
            )}
          </SlotCard>
        ) : (
          <Card className="flex flex-col items-center gap-2 py-8 text-center">
            <span className="rounded-full bg-ok-soft p-3 text-ok">
              <IconCheck size={36} strokeWidth={3} />
            </span>
            <p className="text-2xl font-semibold">{lang === "hi" ? "अभी कोई दवा बाकी नहीं है" : "No medicine due right now"}</p>
          </Card>
        )}

        {expired.map((b) => (
          <Card key={b.stock_id} className="flex flex-col gap-3 !border-2 !border-red-300 !bg-bad-soft">
            <div className="flex gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.photo && <img src={b.photo} alt="" className="h-20 w-20 flex-none rounded-2xl object-cover ring-2 ring-red-300" />}
              <div>
                <p className="flex items-center gap-2 text-2xl font-bold text-bad">
                  <IconAlert /> {lang === "hi" && b.name_hi ? b.name_hi : b.name}
                </p>
                <p className="text-lg font-semibold text-red-900">{b.expired_text}</p>
              </div>
            </div>
            {b.risk && <RiskBlock risk={b.risk} lang={lang} />}
          </Card>
        ))}

        <Link
          href="/check"
          className="flex min-h-20 items-center gap-4 rounded-3xl border border-line bg-white px-5 py-3 shadow-[var(--shadow-card)] active:scale-[0.99]"
        >
          <span className="rounded-2xl bg-brand-soft p-3 text-brand">
            <IconCamera size={30} />
          </span>
          <span className="flex flex-col">
            <span className="text-2xl font-bold">{lang === "hi" ? "पत्ती जाँचें" : "Check a strip"}</span>
            <span className="text-base text-muted">{lang === "hi" ? "फोटो लें — हम तारीख पढ़कर बताएँगे" : "Take a photo — we'll read the date"}</span>
          </span>
        </Link>

        {others.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="px-1 text-2xl font-bold">{lang === "hi" ? "आज की दवाएँ" : "Today's medicines"}</h2>
            {others.map((s) => (
              <SlotCard key={s.scheduled_at} slot={s} lang={lang} />
            ))}
          </section>
        )}

        {soon.map((b) => (
          <Notice key={b.stock_id} kind="warn">
            <b>{lang === "hi" && b.name_hi ? b.name_hi : b.name}:</b> {b.risk?.text}
          </Notice>
        ))}

        <PushCard lang={lang} role="parent" />

        <button
          className="mx-auto mt-4 rounded-full px-4 py-2 text-base text-muted underline underline-offset-4"
          onClick={async () => {
            const code = await api<{ family: { code: string | null } }>("/api/me").then((m) => m.family.code).catch(() => null);
            const note = code ? (lang === "hi" ? `\n\nदोबारा जुड़ने के लिए परिवार कोड: ${code}` : `\n\nFamily code to log back in: ${code}`) : "";
            const ok = confirm(
              (lang === "hi"
                ? "क्या आप सच में इस फ़ोन से लॉग आउट करना चाहते हैं? फिर दवा की याद इस फ़ोन पर नहीं आएगी।"
                : "Log out of this phone? Medicine reminders will stop on this phone.") + note,
            );
            if (!ok) return;
            await logout();
            router.replace("/");
          }}
        >
          {lang === "hi" ? "इस फ़ोन से लॉग आउट" : "Log out of this phone"}
        </button>
      </div>
    </main>
  );
}

const SLOT_STATUS: Record<SlotView["status"], { hi: string; en: string; chip: string; rail: string }> = {
  upcoming: { hi: "बाकी है", en: "Upcoming", chip: "bg-stone-100 text-stone-700", rail: "bg-stone-300" },
  due: { hi: "अभी लें", en: "Take now", chip: "bg-saffron text-white", rail: "bg-saffron" },
  taken: { hi: "ले ली ✓", en: "Taken ✓", chip: "bg-ok-soft text-green-900", rail: "bg-ok" },
  partial: { hi: "कुछ ली", en: "Partly taken", chip: "bg-saffron-soft text-amber-900", rail: "bg-amber-400" },
  missed: { hi: "छूट गई", en: "Missed", chip: "bg-bad-soft text-red-900", rail: "bg-bad" },
  not_taken: { hi: "नहीं ली", en: "Not taken", chip: "bg-bad-soft text-red-900", rail: "bg-bad" },
};

/** "मेटफॉर्मिन 500 mg" — without doubling a strength already in the name ("Metformin 500" + "500 mg"). */
export function medName(lang: Lang, m: Pick<MedView, "name" | "name_hi" | "strength">): string {
  const useHi = lang === "hi" && m.name_hi;
  if (!m.strength) return useHi ? m.name_hi! : m.name;
  const num = m.strength.match(/[\d.]+/)?.[0];
  if (useHi) return `${m.name_hi} ${m.strength}`;
  if (num && new RegExp(`\\b${num}\\b`).test(m.name)) return m.name.replace(new RegExp(`\\b${num}\\b(\\s*(mg|mcg))?`, "i"), m.strength);
  return `${m.name} ${m.strength}`;
}

export function SlotCard({ slot, lang, big, compact, children }: { slot: SlotView; lang: Lang; big?: boolean; compact?: boolean; children?: React.ReactNode }) {
  const st = SLOT_STATUS[slot.status];
  if (compact)
    return (
      <div className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-line bg-white py-3 pl-5 pr-3 shadow-[var(--shadow-card)]">
        <span className={`absolute inset-y-0 left-0 w-1.5 ${st.rail}`} aria-hidden />
        <div className="w-[4.6rem] flex-none">
          <p className="text-lg font-bold leading-tight">{slotName(lang, slot.slot)}</p>
          <p className="text-base text-muted">{formatTime(lang, slot.time)}</p>
        </div>
        <p className="min-w-0 flex-1 text-base leading-snug">
          {slot.meds.map((m) => medName(lang, m)).join(", ")}
          {slot.meds.some((m) => m.strip?.status === "expired") && <span className="ml-1 font-semibold text-bad">· {lang === "hi" ? "एक्सपायर पत्ती" : "expired strip"}</span>}
        </p>
        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-bold ${st.chip}`}>{st[lang]}</span>
      </div>
    );
  return (
    <div className={`relative overflow-hidden rounded-3xl border bg-white shadow-[var(--shadow-card)] ${big ? "border-2 border-saffron/60" : "border-line"}`}>
      <span className={`absolute inset-y-0 left-0 w-2 ${st.rail}`} aria-hidden />
      <div className={big ? "p-5 pl-6" : "p-4 pl-5"}>
        <div className="flex items-center justify-between gap-2">
          <h3 className={`flex items-baseline gap-2 ${big ? "text-3xl font-extrabold" : "text-2xl font-bold"}`}>
            {slotName(lang, slot.slot)}
            <span className={`${big ? "text-2xl" : "text-xl"} font-semibold text-muted`}>{formatTime(lang, slot.time)}</span>
          </h3>
          <span className={`whitespace-nowrap rounded-full px-3 py-1 text-base font-bold ${st.chip} ${slot.status === "due" ? "pulse" : ""}`}>{st[lang]}</span>
        </div>
        <ul className={`flex flex-col ${big ? "mt-4 gap-4" : "mt-3 gap-3"}`}>
          {slot.meds.map((m) => (
            <li key={m.dose_id} className="flex gap-4">
              {m.strip_photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.strip_photo} alt="" loading="lazy" className={`${big ? "h-28 w-28" : "h-16 w-16"} flex-none rounded-2xl object-cover ring-1 ring-line`} />
              ) : (
                <div className={`${big ? "h-28 w-28" : "h-16 w-16"} flex flex-none items-center justify-center rounded-2xl bg-brand-soft`}>
                  <Logo size={big ? 56 : 34} />
                </div>
              )}
              <div className="flex min-w-0 flex-col gap-1">
                <span className={`${big ? "text-3xl font-extrabold" : "text-xl font-bold"} leading-tight`}>{medName(lang, m)}</span>
                <span className="flex flex-wrap gap-1.5">
                  <span className={`rounded-full bg-stone-100 px-2.5 py-0.5 font-semibold ${big ? "text-xl" : "text-base"}`}>{qtyText(lang, m.quantity, m.form)}</span>
                  {m.food_relation !== "any" && (
                    <span className={`inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-teal-900 ${big ? "text-xl" : "text-base"}`}>
                      <IconFood size={big ? 20 : 16} /> {foodText(lang, m.food_relation).replace(/^,\s*/, "")}
                    </span>
                  )}
                </span>
                <span className="text-sm text-muted">📄 {m.source === "prescription_ai" ? tr(lang, "from_prescription") : lang === "hi" ? "परिवार ने डाला" : "Added by family"}</span>
                {m.strip?.status === "expired" && <span className="text-lg font-bold text-bad">{tr(lang, "expired_on_dose")}</span>}
                {m.strip?.status === "soon" && <span className="text-base font-semibold text-warn">{tr(lang, "status_soon")}</span>}
                {m.strip?.status === "unknown" && (
                  <span className="text-base text-muted">{lang === "hi" ? "इस पत्ती की तारीख नहीं पता — परिवार से पूछें" : "This strip's expiry is unknown — ask your family"}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
        {children}
      </div>
    </div>
  );
}

export function RiskBlock({ risk, lang }: { risk: RiskMessage; lang: Lang }) {
  return (
    <div className="flex flex-col gap-1 text-lg">
      <p>{risk.text}</p>
      {risk.source_url && (
        <p className="text-sm text-muted">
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
