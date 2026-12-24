import { CaregiverNav } from "@/components/CaregiverNav";

export default function CaregiverLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col pb-20">
      {children}
      <CaregiverNav />
    </div>
  );
}
