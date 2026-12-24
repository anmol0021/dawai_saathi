"use client";
import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { session } from "@/lib/client/session";
import { t as tr, type Key, type Lang } from "@/lib/i18n";
import type { ExpiryStatus } from "@/lib/expiry";

const langListeners = new Set<() => void>();
const subscribeLang = (f: () => void) => {
  langListeners.add(f);
  return () => langListeners.delete(f);
};

/** Current UI language (from localStorage, set at login / on the landing page). */
export function useLang() {
  const lang = useSyncExternalStore(subscribeLang, () => session.lang, () => "hi" as Lang);
  const setLang = useCallback((l: Lang) => {
    session.setLang(l);
    langListeners.forEach((f) => f());
  }, []);
  const t = useCallback((k: Key, vars?: Record<string, string | number>) => tr(lang, k, vars), [lang]);
  return { lang, setLang, t };
}

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  variant?: "primary" | "secondary" | "danger" | "ghost" | "ok";
  size?: "md" | "lg" | "xl";
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
};

const VARIANTS = {
  primary: "bg-brand text-white active:bg-brand-dark",
  ok: "bg-ok text-white active:bg-green-800",
  secondary: "bg-white text-slate-900 border-2 border-slate-300 active:bg-slate-100",
  danger: "bg-white text-bad border-2 border-red-300 active:bg-red-50",
  ghost: "bg-transparent text-brand underline",
};
const SIZES = { md: "min-h-12 px-4 text-lg", lg: "min-h-14 px-5 text-xl", xl: "min-h-20 px-6 text-3xl" };

export function Btn({ children, onClick, href, variant = "primary", size = "lg", disabled, className = "", type = "button" }: BtnProps) {
  const cls = `inline-flex items-center justify-center gap-2 rounded-2xl font-semibold shadow-sm disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
  if (href)
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white p-4 shadow-sm border border-slate-200 ${className}`}>{children}</div>;
}

const CHIP: Record<ExpiryStatus, { cls: string; icon: string; key: Key }> = {
  ok: { cls: "bg-green-100 text-green-900", icon: "🟢", key: "status_ok" },
  soon: { cls: "bg-amber-100 text-amber-900", icon: "🟡", key: "status_soon" },
  expired: { cls: "bg-red-100 text-red-900", icon: "🔴", key: "status_expired" },
  unknown: { cls: "bg-slate-100 text-slate-700", icon: "⚪", key: "status_unknown" },
};

export function StatusChip({ status, lang }: { status: ExpiryStatus; lang: Lang }) {
  const c = CHIP[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-base font-semibold ${c.cls}`}>
      {c.icon} {tr(lang, c.key)}
    </span>
  );
}

/** Shows only the region of an image given a Gemini box [ymin, xmin, ymax, xmax] in 0–1000. */
export function CropImage({ src, box, alt, className = "" }: { src: string; box?: number[] | null; alt: string; className?: string }) {
  if (!box || box.length !== 4) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} className={`w-full rounded-xl object-contain max-h-48 bg-slate-100 ${className}`} />;
  }
  const pad = 30;
  const [y0, x0, y1, x1] = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad), Math.min(1000, box[2] + pad), Math.min(1000, box[3] + pad)];
  const w = (x1 - x0) / 1000;
  const h = (y1 - y0) / 1000;
  return (
    <div
      role="img"
      aria-label={alt}
      className={`w-full rounded-xl border-2 border-amber-400 bg-slate-100 ${className}`}
      style={{
        aspectRatio: `${Math.max(w, 0.05)} / ${Math.max(h, 0.02)}`,
        maxHeight: 160,
        backgroundImage: `url("${src}")`,
        backgroundSize: `${100 / w}% ${100 / h}%`,
        backgroundPosition: `${w >= 1 ? 0 : (x0 / 1000 / (1 - w)) * 100}% ${h >= 1 ? 0 : (y0 / 1000 / (1 - h)) * 100}%`,
        backgroundRepeat: "no-repeat",
      }}
    />
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-xl text-slate-700" role="status" aria-live="polite">
      <span className="inline-block h-6 w-6 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      {label}
    </div>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "bad" | "ok"; children: ReactNode }) {
  const cls = {
    info: "bg-sky-50 border-sky-300 text-sky-950",
    warn: "bg-amber-50 border-amber-400 text-amber-950",
    bad: "bg-red-50 border-red-400 text-red-950",
    ok: "bg-green-50 border-green-400 text-green-950",
  }[kind];
  return <div className={`rounded-2xl border-2 p-4 text-lg ${cls}`}>{children}</div>;
}

export function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <button
      onClick={() => {
        setLang(lang === "hi" ? "en" : "hi");
        location.reload();
      }}
      className="rounded-full border-2 border-white/60 px-3 py-1 text-base font-semibold"
      aria-label="Change language"
    >
      {lang === "hi" ? "English" : "हिंदी"}
    </button>
  );
}

export function TopBar({ title, back }: { title: string; back?: string }) {
  return (
    <header className="sticky top-0 z-10 flex items-center gap-3 bg-brand px-4 py-3 text-white shadow">
      {back && (
        <Link href={back} className="text-3xl leading-none" aria-label="Back">
          ←
        </Link>
      )}
      <h1 className="flex-1 text-2xl font-bold">{title}</h1>
      <LangToggle />
    </header>
  );
}

/** Source tag for doses: "डॉक्टर के पर्चे से". */
export function SourceTag({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700 underline">
      📄 {label}
    </button>
  );
}
