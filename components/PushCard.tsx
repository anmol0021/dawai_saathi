"use client";
// One notification card for parent and caregiver screens: ask, explain failures, test.
import { useEffect, useState } from "react";
import { enablePush, pushPermission, resyncPush } from "@/lib/client/push";
import { api } from "@/lib/client/session";
import { Btn, Card, Notice } from "./ui";
import type { Lang } from "@/lib/i18n";

type State = "checking" | "default" | "granted" | "denied" | "unsupported" | "error" | "working";

export function PushCard({ lang, role }: { lang: Lang; role: "parent" | "caregiver" }) {
  const en = lang === "en";
  const [state, setState] = useState<State>("checking");
  const [detail, setDetail] = useState<string | null>(null);
  const [test, setTest] = useState<string | null>(null);

  useEffect(() => {
    const p = pushPermission();
    setState(p === "granted" ? "granted" : p === "denied" ? "denied" : p === "unsupported" ? "unsupported" : "default");
    resyncPush(); // re-attach this device to the logged-in member (same phone may switch roles)
  }, []);

  async function turnOn() {
    setState("working");
    setDetail(null);
    const r = await enablePush();
    setState(r.status);
    setDetail(r.detail ?? null);
  }

  async function sendTest() {
    setTest("…");
    try {
      const r = await api<{ sent: number; failed: number }>("/api/push/test", { method: "POST" });
      setTest(r.sent > 0 ? (en ? "Sent — it should ring now." : "भेज दी — अभी घंटी बजनी चाहिए।") : en ? "This phone isn't registered yet. Tap 'Turn on' again." : "यह फ़ोन अभी जुड़ा नहीं है। 'चालू करें' फिर दबाएँ।");
    } catch {
      setTest(en ? "Couldn't send (no internet?)" : "नहीं भेज पाए (इंटरनेट?)");
    }
  }

  if (state === "checking") return null;
  if (state === "unsupported")
    return (
      <Notice kind="info">
        {en
          ? "This browser can't show notifications. On iPhone, add the app to the Home Screen first. Reminders still appear when the app is open."
          : "इस ब्राउज़र में सूचना नहीं आ सकती। iPhone पर पहले ऐप को होम स्क्रीन पर जोड़ें। ऐप खुला होने पर याद फिर भी दिखेगी।"}
      </Notice>
    );
  if (state === "granted")
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-green-50 px-4 py-2 text-base text-green-900">
        <span>🔔 {en ? "Notifications on" : "सूचना चालू है"}</span>
        <button className="underline" onClick={sendTest}>
          {test ?? (en ? "Send test" : "टेस्ट भेजें")}
        </button>
      </div>
    );

  const text =
    role === "parent"
      ? en
        ? "To get a ring at medicine time, tap below and then tap 'Allow'."
        : "दवा के समय फ़ोन पर घंटी बजे, इसके लिए नीचे बटन दबाएँ और फिर 'Allow' दबाएँ।"
      : en
        ? "Get alerts when a dose is missed or a strip expires."
        : "दवा छूटने या पत्ती एक्सपायर होने पर सूचना पाएँ।";

  return (
    <Card className="flex flex-col gap-3 border-amber-400 bg-amber-50">
      <p className="text-xl">🔔 {text}</p>
      {state !== "denied" && (
        <Btn size="lg" disabled={state === "working"} onClick={turnOn}>
          {state === "working" ? "…" : role === "parent" ? (en ? "Turn on reminders" : "याद दिलाना चालू करें") : en ? "Turn on alerts" : "सूचना चालू करें"}
        </Btn>
      )}
      {state === "denied" && (
        <Notice kind="warn">
          <p className="font-semibold">{en ? "Notifications are blocked for this site." : "इस साइट के लिए सूचना बंद (Block) है।"}</p>
          <p className="mt-1">
            {en
              ? "In Chrome: tap the 🔒 / ⓘ icon left of the address → Permissions → Notifications → Allow. Then reload this page."
              : "Chrome में: पता (address) के बाईं ओर 🔒 / ⓘ दबाएँ → Permissions → Notifications → Allow. फिर पेज दोबारा खोलें।"}
          </p>
          <p className="mt-1 text-sm">
            {en ? "Installed app: long-press the app icon → App info → Notifications → On." : "होम स्क्रीन ऐप: आइकन दबाकर रखें → App info → Notifications → On."}
          </p>
          <Btn size="md" variant="secondary" className="mt-2" onClick={() => location.reload()}>
            ↻ {en ? "I've allowed it — reload" : "Allow कर दिया — दोबारा खोलें"}
          </Btn>
        </Notice>
      )}
      {state === "error" && (
        <Notice kind="bad">
          {en ? "Couldn't turn on notifications. Check internet and try again." : "सूचना चालू नहीं हो पाई। इंटरनेट देखकर फिर कोशिश करें।"}
          {detail && <span className="block text-sm opacity-70">({detail})</span>}
        </Notice>
      )}
    </Card>
  );
}
