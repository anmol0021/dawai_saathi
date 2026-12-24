"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { session } from "@/lib/client/session";
import { StripFlow } from "@/components/StripFlow";
import { TopBar } from "@/components/ui";

/** "Check a strip" — e.g. at the chemist before buying. Nothing is saved unless a caregiver adds it. */
export default function CheckPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!session.token) router.replace("/");
    else setReady(true);
  }, [router]);
  if (!ready) return null;
  const en = session.lang === "en";
  return (
    <>
      <TopBar title={en ? "Check a strip" : "पत्ती जाँचें"} back={`/${session.role ?? ""}`} />
      <main className="mx-auto w-full max-w-md p-4">
        <StripFlow mode="check" />
      </main>
    </>
  );
}
