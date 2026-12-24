"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang } from "./ui";
import { IconBox, IconDoc, IconGear, IconHome, IconPlus } from "./icons";

export function CaregiverNav() {
  const path = usePathname();
  const { lang } = useLang();
  const en = lang === "en";
  const items = [
    { href: "/caregiver", Icon: IconHome, label: en ? "Home" : "होम" },
    { href: "/caregiver/prescription", Icon: IconDoc, label: en ? "Prescription" : "पर्चा" },
    { href: "/caregiver/strip", Icon: IconPlus, label: en ? "Add strip" : "पत्ती" },
    { href: "/caregiver/box", Icon: IconBox, label: en ? "Box" : "डिब्बा" },
    { href: "/caregiver/settings", Icon: IconGear, label: en ? "Settings" : "सेटिंग" },
  ];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      aria-label="Caregiver"
    >
      <div className="mx-auto grid max-w-md grid-cols-5">
        {items.map(({ href, Icon, label }) => {
          const active = href === "/caregiver" ? path === href : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm ${active ? "font-bold text-brand" : "text-muted"}`}
            >
              <span className={`rounded-full px-4 py-1 transition-colors ${active ? "bg-brand-soft" : ""}`}>
                <Icon size={24} strokeWidth={active ? 2.4 : 2} />
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
