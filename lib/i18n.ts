// All user-facing sentences. Templates with {placeholders}; never LLM output.
import type { Slot } from "./dosePattern";

export type Lang = "hi" | "en";
export const LANGS: Lang[] = ["hi", "en"];

const hi = {
  app_name: "दवाई साथी",
  tagline: "दवा सही समय पर, सही पत्ती से",
  choose_language: "भाषा चुनें",
  role_caregiver: "मैं अपने माता-पिता के लिए सेट कर रहा/रही हूँ",
  role_parent: "मुझे दवा की याद चाहिए",
  slot_morning: "सुबह",
  slot_afternoon: "दोपहर",
  slot_evening: "शाम",
  slot_night: "रात",
  food_before: "खाने से पहले",
  food_after: "खाने के बाद",
  food_with: "खाने के साथ",
  food_any: "",
  tablet_unit: "गोली",
  taken: "ले ली ✓",
  later: "बाद में (15 मिनट)",
  not_taken: "नहीं ली",
  listen: "▶ सुनें",
  speak: "🎤 बोलें",
  listening: "सुन रहे हैं…",
  reading: "पढ़ रहे हैं…",
  saved: "✓ सेव हो गया",
  saved_offline: "✓ सेव हो गया (इंटरनेट आने पर भेज देंगे)",
  recorded_thanks: "✓ दर्ज हो गया। धन्यवाद!",
  not_understood: "माफ़ कीजिए, समझ नहीं आया। ऊपर वाला हरा बटन दबाएँ।",
  from_prescription: "डॉक्टर के पर्चे से",
  please_check: "कृपया जाँचें",
  not_sure: "पक्का नहीं",
  ask_doctor: "दवा बदलने से पहले डॉक्टर/फार्मासिस्ट से पूछें।",
  // reminders
  reminder_title: "दवा का समय 💊",
  reminder_line: "{slot} {time}: {name} — {qty}{food}",
  reminder_tts: "{name} जी, {slot} की दवा का समय हो गया है। {meds}। दवा लेने के बाद हरा बटन दबाएँ।",
  med_tts: "{name}, {qty}{food}",
  time_fmt: "{h} बजे",
  time_fmt_min: "{h}:{m} बजे",
  // caregiver alerts
  missed_alert: "⚠️ {parent} ने {slot} {time} की दवा ({meds}) अभी तक नहीं ली है।",
  expiry_soon_alert: "{med} की पत्ती {days} दिन में एक्सपायर होगी। नई ले आइए।",
  expired_alert: "{med} की पत्ती एक्सपायर हो चुकी है।",
  no_valid_strip_alert: "{med} की कोई ठीक पत्ती नहीं है। नई पत्ती खरीदें।",
  expired_on_dose: "यह पत्ती एक्सपायर हो चुकी है — इसे न लें। नई पत्ती से लें।",
  // expiry
  status_ok: "ठीक है",
  status_soon: "जल्द एक्सपायर",
  status_expired: "एक्सपायर हो चुकी",
  status_unknown: "तारीख नहीं पता",
  valid_until_month: "{month} {year} के अंत तक",
  valid_until_day: "{day} {month} {year} तक",
  we_read: "हमने पढ़ा",
  correct: "✓ सही है",
  edit: "✏️ बदलें",
  check_result_ok: "यह दवा {until} ठीक है।",
  check_result_expired: "यह दवा एक्सपायर हो चुकी है। इसे न लें।",
  check_result_soon: "यह दवा {days} दिन में एक्सपायर होगी।",
  check_result_last_day: "आज इस दवा का आखिरी दिन है।",
  check_result_unknown: "तारीख साफ़ नहीं दिखी। दुकानदार से पूछें या खुद पढ़ें।",
  date_unclear: "तारीख साफ़ नहीं पढ़ी जा सकी। कृपया खुद डालें।",
  date_cut: "तारीख वाला हिस्सा कट गया है। दुकान के बिल की फोटो लें (बिल पर अक्सर एक्सपायरी लिखी होती है), डिब्बे की फोटो लें, या खुद डालें।",
  photo_unclear: "फोटो साफ़ नहीं है। रोशनी में दोबारा फोटो लें।",
  multiple_items: "एक बार में एक ही पत्ती की फोटो लें।",
  ai_busy: "अभी AI व्यस्त है। कृपया खुद डालें।",
  did_you_mean: "क्या आपका मतलब {value} है?",
  months: ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
  // whatsapp
  wa_welcome: "नमस्ते {name} जी! 🙏 दवाई साथी से जुड़ गए। दवा के समय यहाँ याद दिलाएँगे। दवा लेने के बाद 'ले ली' लिखें, बोलें या बटन दबाएँ।",
  wa_help: "दवा की पत्ती की फोटो भेजें — हम तारीख बताएँगे। दवा लेने के बाद 'ले ली' लिखें या बोलें।",
  wa_unknown: "नमस्ते! यह दवाई साथी है। जुड़ने के लिए ऐप में दिया गया कोड भेजें, जैसे: JOIN 123456\n{url}",
  wa_join_bad: "यह कोड नहीं मिला। कृपया ऐप में दिया गया सही कोड भेजें।",
  wa_no_pending: "अभी कोई दवा बाकी नहीं है। 👍",
  wa_already: "यह दवा पहले ही दर्ज है: {status}।",
  wa_snoozed: "ठीक है, 15 मिनट बाद फिर याद दिलाएँगे।",
  wa_not_taken_ack: "ठीक है, दर्ज कर लिया। आपके परिवार को बता देंगे।",
  wa_add_to_box: "डिब्बे में जोड़ें?",
  wa_added: "✓ डिब्बे में जोड़ दी।",
  wa_manual_link: "ऐप में खुद डालें: {url}",
  wa_prescription_link: "पर्चा पढ़ लिया। कृपया ऐप में जाँचें और पक्का करें: {url}",
  yes: "हाँ",
  no: "नहीं",
  source: "स्रोत",
};

type Dict = typeof hi;

const en: Dict = {
  app_name: "Dawai Saathi",
  tagline: "The right medicine, at the right time, from the right strip",
  choose_language: "Choose language",
  role_caregiver: "I am setting this up for my parent",
  role_parent: "I need medicine reminders",
  slot_morning: "Morning",
  slot_afternoon: "Afternoon",
  slot_evening: "Evening",
  slot_night: "Night",
  food_before: "before food",
  food_after: "after food",
  food_with: "with food",
  food_any: "",
  tablet_unit: "tablet",
  taken: "Taken ✓",
  later: "Later (15 min)",
  not_taken: "Not taken",
  listen: "▶ Listen",
  speak: "🎤 Speak",
  listening: "Listening…",
  reading: "Reading…",
  saved: "✓ Saved",
  saved_offline: "✓ Saved (will send when online)",
  recorded_thanks: "✓ Recorded. Thank you!",
  not_understood: "Sorry, I didn't understand. Please press the green button.",
  from_prescription: "From doctor's prescription",
  please_check: "Please check",
  not_sure: "Not sure",
  ask_doctor: "Ask your doctor or pharmacist before changing any medicine.",
  reminder_title: "Medicine time 💊",
  reminder_line: "{slot} {time}: {name} — {qty}{food}",
  reminder_tts: "{name}, it is time for your {slot} medicine. {meds}. Press the green button after taking it.",
  med_tts: "{name}, {qty}{food}",
  time_fmt: "{h} {ampm}",
  time_fmt_min: "{h}:{m} {ampm}",
  missed_alert: "⚠️ {parent} has not taken the {slot} {time} medicine ({meds}) yet.",
  expiry_soon_alert: "The {med} strip expires in {days} days. Please buy a new one.",
  expired_alert: "The {med} strip has expired.",
  no_valid_strip_alert: "No valid strip of {med} left. Please buy a new strip.",
  expired_on_dose: "This strip has expired — do not take it. Use a new strip.",
  status_ok: "OK",
  status_soon: "Expiring soon",
  status_expired: "Expired",
  status_unknown: "Date unknown",
  valid_until_month: "until end of {month} {year}",
  valid_until_day: "until {day} {month} {year}",
  we_read: "We read",
  correct: "✓ Correct",
  edit: "✏️ Change",
  check_result_ok: "This medicine is fine {until}.",
  check_result_expired: "This medicine has expired. Do not take it.",
  check_result_soon: "This medicine expires in {days} days.",
  check_result_last_day: "Today is the last day for this medicine.",
  check_result_unknown: "The date is not clear. Ask the shopkeeper or read it yourself.",
  date_unclear: "Couldn't read the date clearly. Please enter it yourself.",
  date_cut: "The date part is cut off. Photograph the chemist's bill (it usually lists expiry), the box, or enter it yourself.",
  photo_unclear: "Photo is not clear. Please retake it in good light.",
  multiple_items: "Please photograph one strip at a time.",
  ai_busy: "AI is busy right now. Please enter it yourself.",
  did_you_mean: "Did you mean {value}?",
  months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  wa_welcome: "Hello {name}! 🙏 You are connected to Dawai Saathi. We will remind you here at medicine time. After taking it, type or say 'taken' or press the button.",
  wa_help: "Send a photo of a medicine strip — we'll tell you the expiry date. After taking your medicine, type or say 'taken'.",
  wa_unknown: "Hello! This is Dawai Saathi. To connect, send the code shown in the app, like: JOIN 123456\n{url}",
  wa_join_bad: "Code not found. Please send the code shown in the app.",
  wa_no_pending: "No medicine is pending right now. 👍",
  wa_already: "This dose is already recorded: {status}.",
  wa_snoozed: "OK, I'll remind you again in 15 minutes.",
  wa_not_taken_ack: "OK, noted. We'll let your family know.",
  wa_add_to_box: "Add to medicine box?",
  wa_added: "✓ Added to the box.",
  wa_manual_link: "Enter it yourself in the app: {url}",
  wa_prescription_link: "Prescription read. Please check and confirm in the app: {url}",
  yes: "Yes",
  no: "No",
  source: "Source",
};

const DICTS: Record<Lang, Dict> = { hi, en };
export type Key = Exclude<keyof Dict, "months">;

export const asLang = (l: string | null | undefined): Lang => (l === "en" ? "en" : "hi");

export function t(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  const s = (DICTS[lang][key] ?? DICTS.hi[key]) as string;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export const monthName = (lang: Lang, m: number) => DICTS[lang].months[m - 1];

export const slotName = (lang: Lang, slot: Slot | string) => t(lang, `slot_${slot}` as Key);

/** "सुबह 8 बजे" / "8 AM" */
export function formatTime(lang: Lang, hhmm: string): string {
  const [H, M] = hhmm.split(":").map(Number);
  const h12 = ((H + 11) % 12) + 1;
  const ampm = H < 12 ? "AM" : "PM";
  return M ? t(lang, "time_fmt_min", { h: h12, m: String(M).padStart(2, "0"), ampm }) : t(lang, "time_fmt", { h: h12, ampm });
}

export function foodText(lang: Lang, food: string): string {
  const s = t(lang, `food_${food}` as Key);
  return s ? `, ${s}` : "";
}

/** "1 गोली" / "1/2 गोली" / "5 ml" */
export function qtyText(lang: Lang, qty: string | null | undefined, form = "tablet"): string {
  const q = (qty ?? "1").trim();
  if (/[a-z]/i.test(q)) return q; // already has a unit like "5 ml"
  const unit = form === "tablet" || form === "capsule" ? t(lang, "tablet_unit") : "";
  if (lang === "hi" && q === "1/2") return "आधी गोली";
  return unit ? `${q} ${unit}` : q;
}

export function expiryUntilText(lang: Lang, date: string, monthPrecision: boolean): string {
  const [y, m, d] = date.split("-").map(Number);
  return monthPrecision
    ? t(lang, "valid_until_month", { month: monthName(lang, m), year: y })
    : t(lang, "valid_until_day", { day: d, month: monthName(lang, m), year: y });
}
