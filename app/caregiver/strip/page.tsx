"use client";
import { useEffect, useState } from "react";
import { session } from "@/lib/client/session";
import { StripFlow } from "@/components/StripFlow";
import { TopBar } from "@/components/ui";

export default function AddStripPage() {
  const [en, setEn] = useState(false);
  useEffect(() => setEn(session.lang === "en"), []);
  return (
    <>
      <TopBar title={en ? "Add strip / box" : "दवा की पत्ती/डिब्बा जोड़ें"} back="/caregiver" />
      <main className="mx-auto w-full max-w-md p-4">
        <StripFlow mode="add" />
      </main>
    </>
  );
}
