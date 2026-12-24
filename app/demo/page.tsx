"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, session } from "@/lib/client/session";
import { Btn, Card, Notice, TopBar } from "@/components/ui";

interface SimResult {
  virtual_now: string | null;
  fast_mode: boolean;
  report: { reminders: number; missed: number; alerts: number } | null;
}

function DemoPanel() {
  const params = useSearchParams();
  const [key, setKey] = useState("");
  const [state, setState] = useState<SimResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  useEffect(() => {
    const k = params.get("key") ?? session.demoKey ?? "";
    setKey(k);
    if (params.get("key")) session.setDemoKey(k);
  }, [params]);

  async function sim(body: Record<string, unknown>, label: string) {
    setBusy(true);
    try {
      const r = await api<SimResult>("/api/demo/simulate", { method: "POST", json: { key, ...body } });
      setState(r);
      const rep = r.report ? ` → reminders ${r.report.reminders}, missed ${r.report.missed}, alerts ${r.report.alerts}` : "";
      setLog((l) => [`${new Date().toLocaleTimeString()} ${label}${rep}`, ...l].slice(0, 12));
    } catch (e) {
      setLog((l) => [`${label}: ${(e as Error).message}`, ...l]);
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    setBusy(true);
    try {
      await api("/api/demo/reset", { method: "POST", json: { key } });
      setState(null);
      setLog((l) => [`${new Date().toLocaleTimeString()} reset demo family`, ...l]);
    } catch (e) {
      setLog((l) => [`reset: ${(e as Error).message}`, ...l]);
    } finally {
      setBusy(false);
    }
  }

  const vt = state?.virtual_now ? new Date(state.virtual_now).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) : "real time";
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      <Notice kind="info">
        Demo controls run the <b>same scheduler code</b> as the real per-minute cron, but on a virtual clock for the demo family only — so the live demo never depends on the actual time. All demo data is synthetic.
      </Notice>
      {!key && (
        <Card>
          <label className="flex flex-col text-lg">
            Demo key
            <input className="rounded-xl border-2 p-2" value={key} onChange={(e) => (setKey(e.target.value), session.setDemoKey(e.target.value))} />
          </label>
        </Card>
      )}
      <Card className="flex flex-col gap-3">
        <p className="text-xl">
          ⏱ Clock: <b>{vt}</b> · Fast mode: <b>{state?.fast_mode ? "ON (missed after 1 min)" : "off (30 min)"}</b>
        </p>
        <div className="grid grid-cols-3 gap-2">
          {["08:00", "14:00", "21:00"].map((tm) => (
            <Btn key={tm} disabled={busy} onClick={() => sim({ time: tm }, `simulate ${tm}`)}>
              {tm}
            </Btn>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Btn variant="secondary" disabled={busy} onClick={() => sim({ advance_minutes: 31 }, "+31 min")}>
            +31 min
          </Btn>
          <Btn variant="secondary" disabled={busy} onClick={() => sim({ advance_minutes: 2 }, "+2 min")}>
            +2 min
          </Btn>
          <Btn variant="secondary" disabled={busy} onClick={() => sim({ fast_mode: !state?.fast_mode }, "toggle fast mode")}>
            Fast mode
          </Btn>
          <Btn variant="secondary" disabled={busy} onClick={() => sim({ real_time: true }, "back to real time")}>
            Real time
          </Btn>
        </div>
        <Btn variant="secondary" disabled={busy} onClick={() => sim({ weekly: true }, "send weekly summary")}>
          📊 Send weekly summary now
        </Btn>
        <Btn variant="danger" disabled={busy} onClick={reset}>
          ↺ Reset demo family
        </Btn>
      </Card>
      <Card className="flex flex-col gap-2">
        <p className="font-semibold">Open in another tab/phone:</p>
        <a className="underline" href={`/demo-login?role=parent&key=${encodeURIComponent(key)}`}>
          Parent (रामेश्वर जी) →
        </a>
        <a className="underline" href={`/demo-login?role=caregiver&key=${encodeURIComponent(key)}`}>
          Caregiver (Amit) →
        </a>
      </Card>
      {log.length > 0 && (
        <Card>
          <ul className="flex flex-col gap-1 font-mono text-sm">
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}

export default function DemoPage() {
  return (
    <>
      <TopBar title="Demo controls" back="/caregiver" />
      <Suspense>
        <DemoPanel />
      </Suspense>
    </>
  );
}
