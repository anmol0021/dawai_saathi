"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, session } from "@/lib/client/session";
import { Notice, Spinner } from "@/components/ui";

function DemoLogin() {
  const params = useSearchParams();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const role = params.get("role") === "parent" ? "parent" : "caregiver";
    const key = params.get("key") ?? "";
    api<{ token: string; member: { language: string } }>("/api/demo/login", { method: "POST", json: { role, key } })
      .then((r) => {
        session.set(r.token, role, r.member.language);
        session.setDemoKey(key);
        router.replace(`/${role}`);
      })
      .catch((e) => setErr(String(e.message ?? e)));
  }, [params, router]);
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-6">
      {err ? <Notice kind="bad">Demo login failed: {err}. Check the link from the README.</Notice> : <Spinner label="Logging in to the demo family…" />}
    </main>
  );
}

export default function Page() {
  return (
    <Suspense>
      <DemoLogin />
    </Suspense>
  );
}
