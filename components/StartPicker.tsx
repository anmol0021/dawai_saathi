"use client";
// "When should this medicine start?" — next dose / tonight / tomorrow morning / a chosen day (+ first dose).
import { addDays, daysBetween, istDate } from "@/lib/ist";
import { formatTime, monthName, slotName, type Lang } from "@/lib/i18n";
import { generateDoseEvents, resolveStart, type SlotTimes, type StartChoice } from "@/lib/schedule";
import type { Slot } from "@/lib/dosePattern";
import { istTime } from "@/lib/ist";

const SLOTS: Slot[] = ["morning", "afternoon", "evening", "night"];

export const START_LABEL: Record<StartChoice["mode"], { hi: string; en: string; sub: { hi: string; en: string } }> = {
  next: { hi: "अगली खुराक से", en: "From the next dose", sub: { hi: "अभी के बाद वाली पहली खुराक", en: "the first dose after now" } },
  tonight: { hi: "आज रात से", en: "From tonight", sub: { hi: "आज रात, फिर कल से रोज़", en: "tonight, then every day" } },
  tomorrow: { hi: "कल सुबह से", en: "From tomorrow", sub: { hi: "आज कोई खुराक नहीं", en: "no dose today" } },
  date: { hi: "दूसरा दिन चुनें", en: "Pick a day", sub: { hi: "तारीख और पहली खुराक", en: "date and first dose" } },
};

/** "आज रात 9 बजे" / "कल सुबह 8 बजे" / "27 दिसंबर, सुबह 8 बजे" — the first dose this choice will create. */
export function firstDoseLabel(lang: Lang, choice: StartChoice, slots: string[], asNeeded: boolean, times: SlotTimes | null, now = new Date()): string {
  if (asNeeded) return lang === "hi" ? "सिर्फ़ ज़रूरत पर — याद नहीं दिलाएँगे" : "only when needed — no reminders";
  if (!slots.length) return lang === "hi" ? "पहले समय चुनें" : "choose the times first";
  const today = istDate(now);
  const { start_date, start_at } = resolveStart(choice, now, times);
  const days = Math.max(0, daysBetween(today, start_date)) + 3;
  const [first] = generateDoseEvents([{ id: "x", slots: slots as Slot[], as_needed: false, start_date, end_date: null, start_at }], times, today, days);
  if (!first) return "—";
  const at = new Date(first.scheduled_at);
  const d = istDate(at);
  const day =
    d === today ? (lang === "hi" ? "आज" : "Today") : d === addDays(today, 1) ? (lang === "hi" ? "कल" : "Tomorrow") : `${Number(d.slice(8))} ${monthName(lang, Number(d.slice(5, 7)))}`;
  return `${day} ${slotName(lang, first.slot).toLowerCase()} ${formatTime(lang, istTime(at))}`;
}

export function StartPicker({ lang, value, onChange, compact }: { lang: Lang; value: StartChoice; onChange: (c: StartChoice) => void; compact?: boolean }) {
  const en = lang === "en";
  const today = istDate();
  return (
    <div className="flex flex-col gap-2">
      <div className={`grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-2"}`}>
        {(Object.keys(START_LABEL) as StartChoice["mode"][]).map((m) => {
          const on = value.mode === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(m === "date" ? { mode: "date", date: value.mode === "date" ? value.date : addDays(today, 1), slot: value.mode === "date" ? value.slot : "morning" } : ({ mode: m } as StartChoice))}
              className={`flex flex-col items-start rounded-2xl border-2 px-3 py-2 text-left ${on ? "border-brand bg-brand text-white" : "border-line bg-white"}`}
            >
              <span className={compact ? "text-base font-bold" : "text-lg font-bold"}>{START_LABEL[m][lang]}</span>
              {!compact && <span className={`text-sm ${on ? "text-teal-50/90" : "text-muted"}`}>{START_LABEL[m].sub[lang]}</span>}
            </button>
          );
        })}
      </div>
      {value.mode === "date" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col text-base">
            {en ? "Day" : "दिन"}
            <input
              type="date"
              min={today}
              max={addDays(today, 90)}
              value={value.date}
              onChange={(e) => e.target.value && onChange({ ...value, date: e.target.value })}
              className="rounded-xl border-2 border-line p-2 text-lg"
            />
          </label>
          <label className="flex flex-col text-base">
            {en ? "First dose" : "पहली खुराक"}
            <select value={value.slot ?? ""} onChange={(e) => onChange({ ...value, slot: (e.target.value || null) as Slot | null })} className="rounded-xl border-2 border-line p-2 text-lg">
              {SLOTS.map((s) => (
                <option key={s} value={s}>
                  {slotName(lang, s)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
