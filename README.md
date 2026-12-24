# Dawai Saathi (दवाई साथी)

> **An elderly parent living alone in a small town struggles to take the right medicine at the right time and cannot read the tiny, faded expiry dates on medicine strips, which risks their health and leaves their children worrying from far away.**

Hack4Hack · Code Clash 2026 · Round 2 — *AI for Bharat*

| | |
|---|---|
| 🌐 Live demo | **https://dawai-saathi-navy.vercel.app** |
| 🎬 2-min video | **TODO** |
| 👵 Parent test link | https://dawai-saathi-navy.vercel.app/demo-login?role=parent&key=vvP5BHq9A8Pt |
| 👨 Caregiver test link | https://dawai-saathi-navy.vercel.app/demo-login?role=caregiver&key=vvP5BHq9A8Pt |
| 🧪 Demo controls | https://dawai-saathi-navy.vercel.app/demo?key=vvP5BHq9A8Pt |

**Try it in 60 seconds (judges):** open the caregiver link on one phone/tab and the parent link on another → open Demo controls → tap **08:00** → the parent screen shows the reminder with the strip photo and speaks it in Hindi → tap **ले ली ✓** or say "ले ली" → the caregiver dashboard turns green. Tap **21:00** then **+31 min** without answering → the caregiver gets a missed-dose alert. Add a strip with a photo, or check one via **पत्ती जाँचें**. All demo data is synthetic.

---

## What it does
- 📄 **Prescription → schedule:** caregiver photographs a prescription; AI transcribes each medicine line; our code turns `1-0-1`, `BD`, `TDS`, `HS`, `SOS`, `दिन में दो बार` into reminder times; uncertain lines are flagged **"कृपया जाँचें"** with the cropped line from the photo; the caregiver confirms.
- 🔎 **Every medicine name is checked against ~1.8 lakh real Indian brands** (public dataset, MIT licence). Found → "✓ भारतीय दवा सूची में मिली — Telmisartan + Hydrochlorothiazide". Not found → we retrieve real brands spelled similarly (trigram search + handwriting-aware ranking, e.g. "Glycornet" → Glycomet) and the AI **re-reads that line of handwriting to pick one of those real names or none**. The pick is only a suggestion the caregiver taps to accept — the AI can't invent a name, and nothing is replaced silently.
- 📷 **Strip expiry, two ways:** (A) AI reads the expiry text from a photo — shown with the cropped text and "हमने पढ़ा: EXP 03/2027 → मार्च 2027 के अंत तक"; (B) pick, type or **speak** the date ("मार्च सत्ताईस") — works offline. A failed or unsure photo reading **automatically falls back** to B.
- 🔔 **Reminders the parent can use without reading:** Web Push notification that opens a screen with the **photo of the actual strip**, Hindi text and **spoken Hindi** (TTS).
- ✅ **Answer by tap or voice:** "ले ली ✓", "बाद में", "नहीं ली", or say "ले ली" / "haan le li".
- ⚠️ **Missed-dose alert** to the caregiver (push + dashboard) after 30 min.
- 🔴 **Expiry warnings** 30 days ahead and on expiry, with **sourced** text (US FDA) — never AI-written medical advice.
- 🏪 **Check a strip** at the chemist (app camera; the answer is spoken in Hindi).
- 📤 **Sharing via WhatsApp** without any API: the caregiver sends the parent's one-tap join link through the phone's share sheet / `wa.me` click-to-chat.
- ✂️ **Cut strips** (chemists often sell a few tablets cut from a strip, so the EXP print is missing): the app never guesses. It offers (1) 🧾 **photo of the chemist's bill** — Indian pharmacy bills usually print batch + expiry per item; AI reads the rows, our parser decodes each date; (2) 🔗 **same-batch match** — the batch number is printed repeatedly on the foil, and one batch has one expiry, so if another strip of that batch is in the box we suggest its date; (3) box photo; (4) ❓ **"don't know"** — saved as *date unknown*, never shown as OK, with a "📅 add date later" button.
- 🔳 **QR on the pack:** if the strip/box has a QR code (GS1 `(17)` expiry / `(10)` batch, a URL with `exp=`/`batch=`, or text with "EXP"), it is decoded **on the phone** (jsQR, no AI) and cross-checked against the AI's reading — if they disagree, the app says so and asks the human to look.
- 📊 **Weekly summary:** 7-day grid on the caregiver dashboard + a Sunday alert, e.g. "इस हफ्ते रामेश्वर जी ने 10/12 खुराक लीं। 2 छूटीं: शनि सुबह, सोम रात।" (template text, not AI).
- 📴 **Offline:** cached Today screen; responses and manual entries queue and sync later.

## How it works — "AI reads, code decides"
```
PWA (Next.js) ─┐                         ┌─► Gemini (vision/audio → JSON only)
Web Push  ◄───┼── Next.js API (Vercel) ─┤
cron-job.org ──┘   deterministic brain:  └─► Supabase Postgres + private photo bucket
 (every min)       dosePattern · expiry · schedule · strip · risk · intent · tick
```
| Step | AI only… | Code decides… |
|---|---|---|
| Prescription | copies each line as written + confidence + box | slots, food, duration; flags low confidence / unknown names |
| Strip | copies the printed expiry text exactly + confidence + box | the date (month-only → end of month), sanity checks, status, which warning |
| Voice reply | classifies only if our Hindi/Hinglish keyword list didn't match | marks taken only for confident "taken" — never assumes |

## Honest AI
- Every answer shows its **source**: cropped prescription line, cropped expiry text, "डॉक्टर के पर्चे से" tag, strip source (AI/picked/typed/spoken), and the **US FDA** link on risk messages.
- **"पक्का नहीं" when unsure**: AI confidence below 0.75 (prescription line) / 0.8 (expiry) / 0.7 (voice), ambiguous formats, unreadable photos and unknown dates all go to a human. Unknown expiry is never shown as OK.
- **Never invents facts**: the AI never writes user-facing text; all sentences are templates (`lib/i18n.ts`); risk text is quoted from a sourced table (`data/riskTable.json`) and categories without a verified source are not shown.
- **Deliberately not built (safety):** dose recommendations, drug-interaction checks, diagnosis.

### Eval (synthetic test set, `npm run eval`)
**TODO:** e.g. "Expiry read correctly on x/y photos, avg z s; n correctly fell back to manual; 0 wrong dates shown."

## Built for Bharat
Hindi-first UI and voice (Hinglish accepted everywhere) · works on Slow 3G (photos compressed on-device to ~200 KB, system fonts, no heavy libraries) · offline queue · big touch targets and text for elderly users · strip photos instead of text for low-literacy users.

## What is real and what is mocked
- **Real:** Gemini prescription & strip reading, expiry parsing, schedules, Web Push reminders, Hindi voice in/out, missed-dose alerts, offline queue, per-minute scheduler.
- **WhatsApp bot — code complete, not live.** `lib/waBot.ts` + `/api/whatsapp/webhook` (signature check, JOIN linking, reminders with strip photo + buttons, 24-hour-window/template logic, voice-note and photo handling). It is tested only with **simulated, signed Meta webhooks** (`scripts/wa-sim.mjs`). We could not activate it: Meta refused to let our (new) Facebook account create the business account the free WhatsApp Cloud API test number requires. We chose to say so rather than use unofficial WhatsApp-Web automation, which breaks WhatsApp's terms.
- **Sample / synthetic:** all prescriptions (hand-written by us with fake names), medicine catalogue (`data/medicineCatalog.json`, `is_sample_data: true`), the demo family.
- **No personal data:** first names only; no Aadhaar, bank details, OTPs.

## Tech (all free tiers)
Next.js 16 (App Router, TypeScript) on Vercel Hobby · Supabase Free (Postgres + Storage) · Google Gemini API free tier (`@google/genai`, JSON-schema output) · zod · Web Push (VAPID, `web-push`) · Meta WhatsApp Cloud API (code complete, not activated) · cron-job.org (per-minute tick) + Vercel cron (daily) · Web Speech API + `speechSynthesis` · Fuse.js · Tailwind CSS · hand-written service worker + IndexedDB · Vitest.

## Data sources
- **Indian medicine brand names** (≈2.5 lakh products → ≈1.8 lakh brands): [Indian Medicine Dataset](https://github.com/junioralive/Indian-Medicine-Dataset) by junioralive, **MIT licence**. Built into a brand index by `scripts/build-brands.py`, loaded into Postgres by `scripts/load-brands.ts` (`med_brands` + `pg_trgm`). Used only to *check* names — never to suggest doses.
- **Expiry risk text:** US FDA consumer page (public domain), see `data/riskTable.json`.
- **Small sample catalogue** (98 medicines with Hindi names): `data/medicineCatalog.json`, written by us, marked sample.

## Run locally
```bash
npm install
cp .env.example .env.local   # fill in keys (see plan.md §3 for step-by-step setup)
npm run migrate              # tables + private "photos" bucket
npm run seed                 # synthetic demo family (code 246810)
# optional: brand list for name checking
#   download indian_medicine_data.csv from the dataset above, then:
#   python -I scripts/build-brands.py indian_medicine_data.csv brands.tsv && npx tsx scripts/load-brands.ts brands.tsv
npm test                     # unit tests for the deterministic brain
npm run dev                  # http://localhost:3000
```

## Known limitations
- WhatsApp is not live (see above). Even when activated, Meta's free test number reaches only 5 verified phones; production needs a verified business number and paid templates.
- Web Push on iPhone works only when the PWA is installed to the home screen.
- One parent per family.
- Free-tier Gemini: rate limits apply (manual paths always work); free-tier data may be used by Google, so we use synthetic data only.
- AI accuracy numbers come from our small synthetic eval set, not a clinical study.
- Expiry risk text is quoted from the US FDA; we could not find an official Indian consumer page on expired medicines to cite.

## Docs
`spec.md` (product spec) · `plan.md` (24 h plan) · `pitch.md` (2-min demo script) · `eli5.md` (everything explained, every choice and why) · `viva.md` (Q&A prep)
