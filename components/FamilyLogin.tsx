"use client";
// Log into an EXISTING family with its 6-digit code: pick yourself (parent / a caregiver) or join as a new member.
// No passwords: the family code is the shared secret; each device then gets its own random token.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, session } from "@/lib/client/session";
import type { Lang } from "@/lib/i18n";
import { Btn, Card, Notice, Spinner } from "./ui";

interface M {
  id: string;
  role: "parent" | "caregiver";
  display_name: string;
}

export function FamilyLogin({ lang, initialCode, onBack }: { lang: Lang; initialCode?: string; onBack?: () => void }) {
  const router = useRouter();
  const en = lang === "en";
  const [code, setCode] = useState(initialCode ?? "");
  const [members, setMembers] = useState<M[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);

  async function lookup(c = code) {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ members: M[] }>("/api/family/members", { method: "POST", json: { code: c.trim() } });
      setMembers(r.members);
    } catch (e) {
      const k = e instanceof ApiError ? e.code : "network";
      setErr(
        k === "code_not_found"
          ? en ? "Code not found. Please check." : "यह कोड नहीं मिला। कृपया जाँचें।"
          : k === "use_demo_login"
            ? en ? "This is the demo family — use the test links in the README." : "यह डेमो परिवार है — README के टेस्ट लिंक इस्तेमाल करें।"
            : en ? "Something went wrong. Try again." : "कुछ गड़बड़ हुई। फिर से कोशिश करें।",
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialCode && /^\d{6}$/.test(initialCode)) lookup(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  async function join(body: { role: "parent" | "caregiver"; member_id?: string; display_name?: string }) {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ token: string; member: { role: string; language: string } }>("/api/family/join", {
        method: "POST",
        json: { code: code.trim(), language: body.role === "parent" ? undefined : lang, ...body },
      });
      session.set(r.token, r.member.role, r.member.language === "en" ? "en" : lang);
      router.push(`/${r.member.role}`);
    } catch {
      setErr(en ? "Couldn't log in. Try again." : "लॉग इन नहीं हो पाया। फिर से कोशिश करें।");
      setBusy(false);
    }
  }

  const parent = members?.find((m) => m.role === "parent");
  const caregivers = members?.filter((m) => m.role === "caregiver") ?? [];

  return (
    <Card className="flex flex-col gap-4">
      {!members && (
        <>
          <h2 className="text-2xl font-bold">{en ? "Enter your 6-digit family code" : "अपना 6 अंकों का परिवार कोड डालें"}</h2>
          <p className="text-base text-muted">
            {en ? "It's in Settings on the caregiver's phone, and in the join link." : "यह देखभाल करने वाले के फ़ोन में सेटिंग में और जुड़ने वाले लिंक में होता है।"}
          </p>
          <input
            inputMode="numeric"
            maxLength={6}
            className="rounded-2xl border-2 border-line p-4 text-center text-4xl tracking-[0.4em]"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            aria-label="family code"
          />
          <Btn size="lg" disabled={busy || code.length !== 6} onClick={() => lookup()}>
            {busy ? "…" : en ? "Next" : "आगे"}
          </Btn>
        </>
      )}

      {busy && members && <Spinner />}

      {members && !busy && (
        <>
          <h2 className="text-2xl font-bold">{en ? "Who are you?" : "आप कौन हैं?"}</h2>
          {parent && (
            <button
              onClick={() => join({ role: "parent" })}
              className="flex items-center gap-4 rounded-3xl bg-brand p-4 text-left text-white shadow-[var(--shadow-lift)] active:scale-[0.99]"
            >
              <span className="text-4xl" aria-hidden>👵</span>
              <span className="flex flex-col">
                <span className="text-2xl font-bold">{en ? parent.display_name : `${parent.display_name} जी`}</span>
                <span className="text-base text-teal-50/90">{en ? "Gets the medicine reminders" : "जिन्हें दवा की याद चाहिए"}</span>
              </span>
            </button>
          )}
          {caregivers.map((c) => (
            <button
              key={c.id}
              onClick={() => join({ role: "caregiver", member_id: c.id })}
              className="flex items-center gap-4 rounded-3xl border border-line bg-white p-4 text-left shadow-[var(--shadow-card)] active:scale-[0.99]"
            >
              <span className="text-4xl" aria-hidden>🧑</span>
              <span className="flex flex-col">
                <span className="text-2xl font-bold">{en ? `I am ${c.display_name}` : `मैं ${c.display_name} हूँ`}</span>
                <span className="text-base text-muted">{en ? "Caregiver" : "देखभाल करने वाले"}</span>
              </span>
            </button>
          ))}
          {!adding ? (
            <Btn variant="ghost" onClick={() => setAdding(true)}>
              ➕ {en ? "I'm a new family member" : "मैं परिवार का नया सदस्य हूँ"}
            </Btn>
          ) : (
            <div className="flex flex-col gap-2">
              <input className="rounded-2xl border-2 border-line p-3 text-xl" placeholder={en ? "Your first name" : "आपका नाम"} value={newName} onChange={(e) => setNewName(e.target.value)} />
              <Btn size="lg" disabled={!newName.trim()} onClick={() => join({ role: "caregiver", display_name: newName.trim() })}>
                {en ? "Join as caregiver" : "देखभाल करने वाले के रूप में जुड़ें"}
              </Btn>
            </div>
          )}
        </>
      )}

      {err && <Notice kind="bad">{err}</Notice>}
      {onBack && (
        <Btn variant="ghost" onClick={onBack}>
          ← {en ? "Back" : "वापस"}
        </Btn>
      )}
    </Card>
  );
}
