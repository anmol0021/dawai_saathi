"use client";
import { use } from "react";
import { Btn, useLang } from "@/components/ui";
import { Logo } from "@/components/icons";
import { FamilyLogin } from "@/components/FamilyLogin";

/** Join link the caregiver shares (phone share sheet): /join/123456 → the parent taps their own name once. */
export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { lang, setLang } = useLang();
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-5">
      <div className="mt-6 flex flex-col items-center text-center">
        <span className="rounded-[1.4rem] shadow-[var(--shadow-lift)]">
          <Logo size={64} />
        </span>
        <h1 className="mt-3 text-4xl font-extrabold text-brand">दवाई साथी</h1>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Btn variant={lang === "hi" ? "primary" : "secondary"} onClick={() => setLang("hi")}>
          हिंदी
        </Btn>
        <Btn variant={lang === "en" ? "primary" : "secondary"} onClick={() => setLang("en")}>
          English
        </Btn>
      </div>
      <FamilyLogin lang={lang} initialCode={code} />
    </main>
  );
}
