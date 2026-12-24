"use client";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, session } from "@/lib/client/session";
import { Btn, Card, Notice, useLang } from "@/components/ui";

/** Join link the caregiver shares on WhatsApp: /join/123456 → one tap for the parent. */
export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const router = useRouter();
  const { lang, setLang } = useLang();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [asCaregiver, setAsCaregiver] = useState(false);
  const [name, setName] = useState("");
  const en = lang === "en";

  async function join(role: "parent" | "caregiver") {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ token: string }>("/api/family/join", { method: "POST", json: { code, role, language: lang, display_name: role === "caregiver" ? name : undefined } });
      session.set(r.token, role, lang);
      router.push(`/${role}?welcome=1`);
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : "network");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-5">
      <div className="mt-6 text-center">
        <div className="text-6xl">💊</div>
        <h1 className="text-4xl font-extrabold text-brand">दवाई साथी</h1>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Btn variant={lang === "hi" ? "primary" : "secondary"} onClick={() => setLang("hi")}>
          हिंदी
        </Btn>
        <Btn variant={lang === "en" ? "primary" : "secondary"} onClick={() => setLang("en")}>
          English
        </Btn>
      </div>
      <Card className="flex flex-col gap-4 text-center">
        <p className="text-2xl">{en ? "Family code" : "परिवार कोड"}</p>
        <p className="text-5xl font-bold tracking-[0.3em]">{code}</p>
        {err && <Notice kind="bad">{err === "code_not_found" ? (en ? "Code not found" : "यह कोड नहीं मिला") : err}</Notice>}
        {!asCaregiver ? (
          <>
            <Btn size="xl" disabled={busy} onClick={() => join("parent")}>
              {en ? "I need reminders" : "मुझे दवा की याद चाहिए"}
            </Btn>
            <Btn variant="ghost" onClick={() => setAsCaregiver(true)}>
              {en ? "I'm another family member (caregiver)" : "मैं परिवार का दूसरा सदस्य हूँ (देखभाल करने वाला)"}
            </Btn>
          </>
        ) : (
          <>
            <input className="rounded-xl border-2 border-slate-300 p-3 text-xl" placeholder={en ? "Your first name" : "आपका नाम"} value={name} onChange={(e) => setName(e.target.value)} />
            <Btn size="lg" disabled={busy || !name} onClick={() => join("caregiver")}>
              {en ? "Join as caregiver" : "जुड़ें"}
            </Btn>
          </>
        )}
      </Card>
    </main>
  );
}
