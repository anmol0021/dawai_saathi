"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, session } from "@/lib/client/session";
import { Btn, Card, Notice, useLang } from "@/components/ui";
import { IconBell, IconCamera, IconSpeaker, Logo } from "@/components/icons";
import { FamilyLogin } from "@/components/FamilyLogin";

type Step = "lang" | "role" | "caregiver" | "parent" | "login";

export default function Home() {
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const [step, setStep] = useState<Step>("lang");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ caregiver_name: "", parent_name: "", parent_language: "hi", morning: "08:00", afternoon: "14:00", night: "21:00", code: "" });

  useEffect(() => {
    if (session.token && session.role) router.replace(`/${session.role}`);
  }, [router]);

  const en = lang === "en";

  async function createFamily() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ token: string; code: string }>("/api/family", {
        method: "POST",
        json: {
          caregiver_name: f.caregiver_name,
          caregiver_language: lang,
          parent_name: f.parent_name,
          parent_language: f.parent_language,
          slot_times: { morning: f.morning, afternoon: f.afternoon, night: f.night },
        },
      });
      session.set(r.token, "caregiver", lang);
      router.push("/caregiver?welcome=1");
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : "network");
    } finally {
      setBusy(false);
    }
  }

  async function joinAsParent() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ token: string }>("/api/family/join", { method: "POST", json: { code: f.code.trim(), role: "parent", language: lang } });
      session.set(r.token, "parent", lang);
      router.push("/parent?welcome=1");
    } catch (e) {
      setErr(e instanceof ApiError && e.code === "code_not_found" ? (en ? "Code not found. Please check." : "यह कोड नहीं मिला। कृपया जाँचें।") : en ? "Something went wrong. Try again." : "कुछ गड़बड़ हुई। फिर से कोशिश करें।");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-5">
      <div className="mt-6 flex flex-col items-center text-center">
        <span className="rounded-[1.4rem] shadow-[var(--shadow-lift)]">
          <Logo size={76} />
        </span>
        <h1 className="mt-4 text-5xl font-extrabold tracking-tight text-brand">दवाई साथी</h1>
        <p className="mt-1 text-lg text-muted">{t("tagline")}</p>
      </div>

      {step === "lang" && (
        <ul className="grid grid-cols-3 gap-2 text-center text-sm text-muted">
          {[
            { icon: <IconSpeaker size={26} />, hi: "हिंदी में बोलकर याद", en: "Hindi voice reminders" },
            { icon: <IconCamera size={26} />, hi: "फोटो से एक्सपायरी", en: "Expiry from a photo" },
            { icon: <IconBell size={26} />, hi: "छूटे तो परिवार को खबर", en: "Family alerted if missed" },
          ].map((f) => (
            <li key={f.en} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/70 px-2 py-3 ring-1 ring-line">
              <span className="text-brand">{f.icon}</span>
              <span className="leading-tight">
                {f.hi}
                <br />
                <span className="text-xs">{f.en}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {step === "lang" && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-center text-xl font-bold text-muted">भाषा चुनें · Choose language</h2>
          <Btn size="xl" onClick={() => (setLang("hi"), setStep("role"))}>
            हिंदी
          </Btn>
          <Btn size="xl" variant="secondary" onClick={() => (setLang("en"), setStep("role"))}>
            English
          </Btn>
        </Card>
      )}

      {step === "role" && (
        <div className="flex flex-col gap-4">
          <h2 className="px-1 text-xl font-bold text-muted">{en ? "Who is using this phone?" : "यह फ़ोन कौन इस्तेमाल करेगा?"}</h2>
          <button onClick={() => setStep("parent")} className="flex items-center gap-4 rounded-3xl bg-brand p-5 text-left text-white shadow-[var(--shadow-lift)] active:scale-[0.99]">
            <span className="text-5xl" aria-hidden>👵</span>
            <span className="flex flex-col">
              <span className="text-2xl font-bold leading-snug">{t("role_parent")}</span>
              <span className="text-base text-teal-50/90">{en ? "Just listen and tap — no typing" : "सिर्फ़ सुनें और दबाएँ — कुछ लिखना नहीं"}</span>
            </span>
          </button>
          <button onClick={() => setStep("caregiver")} className="flex items-center gap-4 rounded-3xl border-2 border-line bg-white p-5 text-left shadow-[var(--shadow-card)] active:scale-[0.99]">
            <span className="text-5xl" aria-hidden>👨‍👩‍👦</span>
            <span className="flex flex-col">
              <span className="text-2xl font-bold leading-snug">{t("role_caregiver")}</span>
              <span className="text-base text-muted">{en ? "Scan the prescription, add strips, get alerts" : "पर्चा स्कैन करें, पत्तियाँ जोड़ें, सूचना पाएँ"}</span>
            </span>
          </button>
          <button onClick={() => setStep("login")} className="rounded-2xl border-2 border-dashed border-line px-4 py-3 text-left text-lg active:bg-white">
            🔑 <b>{en ? "Already have a family? Log in" : "पहले से परिवार है? लॉग इन करें"}</b>
            <span className="block text-base text-muted">{en ? "With the 6-digit family code — e.g. after logging out or on a new phone" : "6 अंकों के परिवार कोड से — जैसे लॉग आउट के बाद या नए फ़ोन पर"}</span>
          </button>
          <Btn variant="ghost" onClick={() => setStep("lang")}>
            ← {en ? "Language" : "भाषा"}
          </Btn>
        </div>
      )}

      {step === "caregiver" && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold">{en ? "Set up for your parent" : "माता-पिता के लिए सेट करें"}</h2>
          <label className="flex flex-col gap-1 text-lg">
            {en ? "Your first name" : "आपका नाम"}
            <input className="rounded-xl border-2 border-line p-3 text-xl" value={f.caregiver_name} onChange={(e) => setF({ ...f, caregiver_name: e.target.value })} autoComplete="given-name" />
          </label>
          <label className="flex flex-col gap-1 text-lg">
            {en ? "Parent's first name (e.g. Papa, Rameshwar)" : "माता/पिता का नाम (जैसे पापा, रामेश्वर)"}
            <input className="rounded-xl border-2 border-line p-3 text-xl" value={f.parent_name} onChange={(e) => setF({ ...f, parent_name: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-lg">
            {en ? "Parent's language" : "उनकी भाषा"}
            <select className="rounded-xl border-2 border-line p-3 text-xl" value={f.parent_language} onChange={(e) => setF({ ...f, parent_language: e.target.value })}>
              <option value="hi">हिंदी</option>
              <option value="en">English</option>
            </select>
          </label>
          <fieldset className="grid grid-cols-3 gap-2">
            <legend className="mb-1 text-lg">{en ? "Medicine times" : "दवा के समय"}</legend>
            {(["morning", "afternoon", "night"] as const).map((s) => (
              <label key={s} className="flex flex-col text-base">
                {t(`slot_${s}`)}
                <input type="time" className="rounded-xl border-2 border-line p-2 text-lg" value={f[s]} onChange={(e) => setF({ ...f, [s]: e.target.value })} />
              </label>
            ))}
            <p className="col-span-3 mt-1 text-sm text-muted">
              {en
                ? "These are just the clock times for each part of the day. Reminders go only when a medicine is due at that time — e.g. no afternoon medicine, no afternoon reminder."
                : "ये बस दिन के हर हिस्से का समय है। याद सिर्फ़ तभी आएगी जब उस समय कोई दवा हो — जैसे दोपहर की दवा नहीं, तो दोपहर में याद नहीं।"}
            </p>
          </fieldset>
          <p className="text-sm text-muted">
            {en
              ? "We only store first names. No phone number, Aadhaar or bank details are needed."
              : "हम सिर्फ़ पहला नाम रखते हैं। फ़ोन नंबर, आधार या बैंक जानकारी नहीं चाहिए।"}
          </p>
          {err && <Notice kind="bad">{err}</Notice>}
          <Btn size="lg" disabled={busy || !f.caregiver_name || !f.parent_name} onClick={createFamily}>
            {busy ? "…" : en ? "Create family" : "परिवार बनाएँ"}
          </Btn>
          <Btn variant="ghost" onClick={() => setStep("role")}>
            ← {en ? "Back" : "वापस"}
          </Btn>
        </Card>
      )}

      {step === "parent" && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold">{en ? "Enter the 6-digit family code" : "6 अंकों का परिवार कोड डालें"}</h2>
          <p className="text-lg text-muted">{en ? "Your son/daughter will send you this code." : "यह कोड आपके बेटे/बेटी भेजेंगे।"}</p>
          <input
            inputMode="numeric"
            maxLength={6}
            className="rounded-xl border-2 border-line p-4 text-center text-4xl tracking-[0.4em]"
            value={f.code}
            onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "") })}
            aria-label="family code"
          />
          {err && <Notice kind="bad">{err}</Notice>}
          <Btn size="xl" disabled={busy || f.code.length !== 6} onClick={joinAsParent}>
            {busy ? "…" : en ? "Join" : "जुड़ें"}
          </Btn>
          <Btn variant="ghost" onClick={() => setStep("role")}>
            ← {en ? "Back" : "वापस"}
          </Btn>
        </Card>
      )}

      {step === "login" && <FamilyLogin lang={lang} onBack={() => setStep("role")} />}

      <p className="mt-auto text-center text-sm text-muted">
        {en ? "Judges: use the test links in the README." : "जज: README के टेस्ट लिंक इस्तेमाल करें।"} · <a className="underline" href="https://github.com/anmol0021/dawai_saathi">GitHub</a>
      </p>
    </main>
  );
}
