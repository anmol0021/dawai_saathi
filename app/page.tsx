"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, session } from "@/lib/client/session";
import { Btn, Card, Notice, useLang } from "@/components/ui";

type Step = "lang" | "role" | "caregiver" | "parent";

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
      <div className="mt-4 text-center">
        <div className="text-6xl" aria-hidden>
          💊
        </div>
        <h1 className="mt-2 text-4xl font-extrabold text-brand">दवाई साथी</h1>
        <p className="text-lg text-slate-600">{t("tagline")}</p>
      </div>

      {step === "lang" && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold">भाषा चुनें / Choose language</h2>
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
          <Btn size="xl" className="!text-2xl py-4 text-left" onClick={() => setStep("caregiver")}>
            👨‍👩‍👦 {t("role_caregiver")}
          </Btn>
          <Btn size="xl" variant="secondary" className="!text-2xl py-4 text-left" onClick={() => setStep("parent")}>
            👵 {t("role_parent")}
          </Btn>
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
            <input className="rounded-xl border-2 border-slate-300 p-3 text-xl" value={f.caregiver_name} onChange={(e) => setF({ ...f, caregiver_name: e.target.value })} autoComplete="given-name" />
          </label>
          <label className="flex flex-col gap-1 text-lg">
            {en ? "Parent's first name (e.g. Papa, Rameshwar)" : "माता/पिता का नाम (जैसे पापा, रामेश्वर)"}
            <input className="rounded-xl border-2 border-slate-300 p-3 text-xl" value={f.parent_name} onChange={(e) => setF({ ...f, parent_name: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-lg">
            {en ? "Parent's language" : "उनकी भाषा"}
            <select className="rounded-xl border-2 border-slate-300 p-3 text-xl" value={f.parent_language} onChange={(e) => setF({ ...f, parent_language: e.target.value })}>
              <option value="hi">हिंदी</option>
              <option value="en">English</option>
            </select>
          </label>
          <fieldset className="grid grid-cols-3 gap-2">
            <legend className="mb-1 text-lg">{en ? "Medicine times" : "दवा के समय"}</legend>
            {(["morning", "afternoon", "night"] as const).map((s) => (
              <label key={s} className="flex flex-col text-base">
                {t(`slot_${s}`)}
                <input type="time" className="rounded-xl border-2 border-slate-300 p-2 text-lg" value={f[s]} onChange={(e) => setF({ ...f, [s]: e.target.value })} />
              </label>
            ))}
            <p className="col-span-3 mt-1 text-sm text-slate-600">
              {en
                ? "These are just the clock times for each part of the day. Reminders go only when a medicine is due at that time — e.g. no afternoon medicine, no afternoon reminder."
                : "ये बस दिन के हर हिस्से का समय है। याद सिर्फ़ तभी आएगी जब उस समय कोई दवा हो — जैसे दोपहर की दवा नहीं, तो दोपहर में याद नहीं।"}
            </p>
          </fieldset>
          <p className="text-sm text-slate-600">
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
          <p className="text-lg text-slate-600">{en ? "Your son/daughter will send you this code." : "यह कोड आपके बेटे/बेटी भेजेंगे।"}</p>
          <input
            inputMode="numeric"
            maxLength={6}
            className="rounded-xl border-2 border-slate-300 p-4 text-center text-4xl tracking-[0.4em]"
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

      <p className="mt-auto text-center text-sm text-slate-500">
        {en ? "Judges: use the test links in the README." : "जज: README के टेस्ट लिंक इस्तेमाल करें।"} · <a className="underline" href="https://github.com/anmol0021/dawai_saathi">GitHub</a>
      </p>
    </main>
  );
}
