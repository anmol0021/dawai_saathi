"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, logout } from "@/lib/client/session";
import { slotName } from "@/lib/i18n";
import { Btn, Card, Notice, Spinner, TopBar, useLang } from "@/components/ui";

interface Me {
  me: { id: string; role: string; display_name: string; language: string };
  family: { code: string | null; is_demo: boolean };
  members: { id: string; role: string; display_name: string; language: string; slot_times: Record<string, string>; whatsapp_linked: boolean; push_enabled: boolean }[];
  wa_join_link: string | null;
}
const SLOTS = ["morning", "afternoon", "evening", "night"] as const;

export default function SettingsPage() {
  const router = useRouter();
  const { lang } = useLang();
  const en = lang === "en";
  const [me, setMe] = useState<Me | null>(null);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api<Me>("/api/me").then((m) => {
      setMe(m);
      setTimes(m.members.find((x) => x.role === "parent")?.slot_times ?? {});
    });
  }, []);
  if (!me) return <Spinner />;
  const parent = me.members.find((m) => m.role === "parent");
  const myShort = me.me.id.slice(0, 6);
  const parentShort = parent?.id.slice(0, 6);
  const waLink = (short?: string) => (me.wa_join_link && short ? `${me.wa_join_link}%20${short}` : null);

  async function saveTimes() {
    await api("/api/member/settings", { method: "PATCH", json: { member_id: parent?.id, slot_times: times } });
    setMsg(en ? "Saved. Future reminders updated." : "सेव हो गया। आगे की याद बदल दी।");
  }

  return (
    <>
      <TopBar title={en ? "Settings" : "सेटिंग"} back="/caregiver" />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
        {msg && <Notice kind="ok">{msg}</Notice>}
        {parent && (
          <Card className="flex flex-col gap-3">
            <h2 className="text-xl font-bold">{en ? `${parent.display_name}'s medicine times` : `${parent.display_name} जी के दवा के समय`}</h2>
            <div className="grid grid-cols-2 gap-3">
              {SLOTS.map((s) => (
                <label key={s} className="flex flex-col text-lg">
                  {slotName(lang, s)}
                  <input type="time" className="rounded-xl border-2 border-line p-2 text-xl" value={times[s] ?? ""} onChange={(e) => setTimes({ ...times, [s]: e.target.value })} />
                </label>
              ))}
            </div>
            <p className="text-sm text-muted">
              {en
                ? "Reminders are sent only for times when a medicine is scheduled. Evening is used only for 4-times-a-day medicines."
                : "याद सिर्फ़ उन्हीं समय पर आएगी जब कोई दवा हो। शाम का समय सिर्फ़ दिन में 4 बार वाली दवा के लिए है।"}
            </p>
            <Btn onClick={saveTimes}>{en ? "Save times" : "समय सेव करें"}</Btn>
          </Card>
        )}

        <Card className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">WhatsApp</h2>
          <p className="text-base text-muted">
            {en
              ? "Our bot runs on Meta's free test number, which can message only phones the team has verified. Tap to link a phone (it sends a JOIN message)."
              : "हमारा बॉट Meta के मुफ़्त टेस्ट नंबर पर है — सिर्फ़ टीम के पक्के किए फ़ोन पर संदेश जाता है। फ़ोन जोड़ने के लिए दबाएँ (JOIN संदेश जाएगा)।"}
          </p>
          {me.family.is_demo ? (
            <p className="text-base">{en ? "Demo family: WhatsApp numbers come from the team's demo phones." : "डेमो परिवार: WhatsApp नंबर टीम के डेमो फ़ोन से।"}</p>
          ) : me.wa_join_link ? (
            <>
              <Btn variant="secondary" href={waLink(myShort) ?? "#"}>
                💬 {en ? "Link my WhatsApp" : "मेरा WhatsApp जोड़ें"} {me.members.find((m) => m.id === me.me.id)?.whatsapp_linked ? "✅" : ""}
              </Btn>
              {parent && (
                <p className="text-base">
                  {en ? "On the parent's phone, open" : "माता/पिता के फ़ोन पर खोलें"}: <a className="break-all underline" href={waLink(parentShort) ?? "#"}>{decodeURIComponent(waLink(parentShort) ?? "")}</a> {parent.whatsapp_linked ? "✅" : ""}
                </p>
              )}
            </>
          ) : (
            <p className="text-base text-muted">{en ? "WhatsApp bot not configured on this deployment." : "इस डिप्लॉयमेंट पर WhatsApp बॉट चालू नहीं है।"}</p>
          )}
        </Card>

        {me.family.code && (
          <Card className="flex flex-col gap-2">
            <h2 className="text-xl font-bold">{en ? "Family code" : "परिवार कोड"}</h2>
            <p className="text-3xl font-bold tracking-[0.3em]">{me.family.code}</p>
            <p className="break-all text-base">{`${typeof location !== "undefined" ? location.origin : ""}/join/${me.family.code}`}</p>
          </Card>
        )}

        <Card className="flex flex-col gap-2 text-base text-muted">
          <h2 className="text-xl font-bold">{en ? "Privacy" : "निजता"}</h2>
          <p>{en ? "We store first names, medicine names, strip photos and dose times. No Aadhaar, bank details, OTPs or phone numbers (except WhatsApp numbers you link)." : "हम पहला नाम, दवा के नाम, पत्ती की फोटो और दवा के समय रखते हैं। आधार, बैंक, OTP या फ़ोन नंबर नहीं (सिवाय WhatsApp नंबर जो आप जोड़ें)।"}</p>
        </Card>

        <Btn
          variant="danger"
          onClick={async () => {
            const code = me.family.code;
            const note = code ? (en ? `\n\nNote your family code to log back in: ${code}` : `\n\nदोबारा लॉग इन के लिए परिवार कोड लिख लें: ${code}`) : "";
            if (!confirm((en ? "Log out of this phone? Alerts will stop on this phone." : "इस फ़ोन से लॉग आउट करें? फिर सूचनाएँ इस फ़ोन पर नहीं आएँगी।") + note)) return;
            await logout();
            router.replace("/");
          }}
        >
          {en ? "Log out of this phone" : "इस फ़ोन से लॉग आउट"}
        </Btn>
      </main>
    </>
  );
}
