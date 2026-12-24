"use client";
import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { session } from "@/lib/client/session";
import { t as tr, type Key, type Lang } from "@/lib/i18n";
import type { ExpiryStatus } from "@/lib/expiry";
import { IconBack, Logo } from "./icons";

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

const noopSubscribe = () => () => {};
/** Logged-in role on this device. Server render and first client render agree (null), then it updates. */
export function useRole(): "parent" | "caregiver" | null {
  return useSyncExternalStore(noopSubscribe, () => session.role, () => null);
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
  primary: "bg-brand text-white shadow-[var(--shadow-lift)] active:bg-brand-dark",
  ok: "bg-ok text-white shadow-[0_2px_4px_rgb(0_0_0/0.08),0_16px_32px_-14px_rgb(21_128_61/0.6)] active:bg-green-800",
  secondary: "bg-white text-ink border-2 border-line shadow-sm active:bg-stone-50",
  danger: "bg-white text-bad border-2 border-red-200 shadow-sm active:bg-bad-soft",
  ghost: "bg-transparent text-brand underline underline-offset-4 shadow-none",
};
const SIZES = { md: "min-h-12 px-4 text-lg", lg: "min-h-14 px-5 text-xl", xl: "min-h-20 px-6 text-3xl" };

export function Btn({ children, onClick, href, variant = "primary", size = "lg", disabled, className = "", type = "button" }: BtnProps) {
  const cls = `inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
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
  return <div className={`rounded-3xl border border-line bg-white p-4 shadow-[var(--shadow-card)] ${className}`}>{children}</div>;
}

const CHIP: Record<ExpiryStatus, { cls: string; icon: string; key: Key }> = {
  ok: { cls: "bg-ok-soft text-green-900 ring-1 ring-green-200", icon: "●", key: "status_ok" },
  soon: { cls: "bg-saffron-soft text-amber-900 ring-1 ring-amber-200", icon: "●", key: "status_soon" },
  expired: { cls: "bg-bad-soft text-red-900 ring-1 ring-red-200", icon: "●", key: "status_expired" },
  unknown: { cls: "bg-stone-100 text-stone-700 ring-1 ring-stone-200", icon: "○", key: "status_unknown" },
};

export function StatusChip({ status, lang }: { status: ExpiryStatus; lang: Lang }) {
  const c = CHIP[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-semibold ${c.cls}`}>
      {c.icon} {tr(lang, c.key)}
    </span>
  );
}

/** Shows only the region of an image given a Gemini box [ymin, xmin, ymax, xmax] in 0–1000. */
export function CropImage({ src, box, alt, className = "" }: { src: string; box?: number[] | null; alt: string; className?: string }) {
  if (!box || box.length !== 4) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} className={`w-full rounded-xl object-contain max-h-48 bg-stone-100 ${className}`} />;
  }
  const pad = 30;
  const [y0, x0, y1, x1] = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad), Math.min(1000, box[2] + pad), Math.min(1000, box[3] + pad)];
  const w = (x1 - x0) / 1000;
  const h = (y1 - y0) / 1000;
  return (
    <div
      role="img"
      aria-label={alt}
      className={`w-full rounded-xl border-2 border-saffron bg-stone-100 ${className}`}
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
    <div className="flex items-center gap-3 text-xl text-muted" role="status" aria-live="polite">
      <span className="inline-block h-6 w-6 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      {label}
    </div>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "bad" | "ok"; children: ReactNode }) {
  const cls = {
    info: "bg-brand-soft border-teal-200 text-teal-950",
    warn: "bg-saffron-soft border-amber-300 text-amber-950",
    bad: "bg-bad-soft border-red-300 text-red-950",
    ok: "bg-ok-soft border-green-300 text-green-950",
  }[kind];
  return (
    <div role={kind === "bad" ? "alert" : undefined} className={`rounded-2xl border p-4 text-lg ${cls}`}>
      {children}
    </div>
  );
}

export function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <button
      onClick={() => {
        setLang(lang === "hi" ? "en" : "hi");
        location.reload();
      }}
      className="rounded-full bg-white/15 px-3 py-1 text-base font-semibold ring-1 ring-white/40 active:bg-white/25"
      aria-label="Change language"
    >
      {lang === "hi" ? "English" : "हिंदी"}
    </button>
  );
}

export function TopBar({ title, back }: { title: string; back?: string }) {
  return (
    <header className="sticky top-0 z-10 bg-brand text-white shadow-md">
      <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-3">
        {back ? (
          <Link href={back} className="-ml-1 rounded-full p-1 active:bg-white/15" aria-label="Back">
            <IconBack size={28} />
          </Link>
        ) : (
          <span className="rounded-xl ring-2 ring-white/30">
            <Logo size={34} />
          </span>
        )}
        <h1 className="flex-1 truncate text-2xl font-bold">{title}</h1>
        <LangToggle />
      </div>
    </header>
  );
}

/** Source tag for doses: "डॉक्टर के पर्चे से". */
export function SourceTag({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1 text-sm text-muted underline">
      📄 {label}
    </button>
  );
}
