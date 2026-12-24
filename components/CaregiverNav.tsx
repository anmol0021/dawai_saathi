"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang } from "./ui";

export function CaregiverNav() {
  const path = usePathname();
  const { lang } = useLang();
  const en = lang === "en";
  const items = [
    { href: "/caregiver", icon: "🏠", label: en ? "Home" : "होम" },
    { href: "/caregiver/prescription", icon: "📄", label: en ? "Prescription" : "पर्चा" },
    { href: "/caregiver/strip", icon: "➕", label: en ? "Add strip" : "पत्ती" },
    { href: "/caregiver/box", icon: "📦", label: en ? "Box" : "डिब्बा" },
    { href: "/caregiver/settings", icon: "⚙️", label: en ? "Settings" : "सेटिंग" },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white" aria-label="Caregiver">
      {items.map((i) => {
        const active = i.href === "/caregiver" ? path === i.href : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={`flex min-h-16 flex-col items-center justify-center text-sm ${active ? "font-bold text-brand" : "text-slate-600"}`}>
            <span className="text-2xl">{i.icon}</span>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
