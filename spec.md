# Dawai Saathi (दवाई साथी) — Product & Technical Specification

> Hackathon: Hack4Hack · Code Clash 2026 · Round 2 — "AI for Bharat"
> Build window: 24 Dec 2026, 10:00 AM IST → 25 Dec 2026, 10:00 AM IST
> Audience for this document: an AI coding agent (and the team) building the product end to end.
> Hard constraint: **every service used must be free (free tier or free signup credits). No paid plans, no credit card top-ups, no paid platforms (e.g. no Twilio).**

---

## 0. TL;DR for the agent

Build a **mobile-first PWA (installable web app)** plus a **WhatsApp bot** (Next.js on Vercel Hobby + Supabase Free + Gemini API free tier + Meta WhatsApp Cloud API free test number) that:

1. Lets a **caregiver** (son/daughter) photograph a **prescription** → AI extracts medicines and the doctor's dosage pattern → caregiver confirms → app creates a **dose schedule**.
2. Lets the caregiver add each **medicine strip/bottle** at home, with **two ways to get the expiry date**:
   - **Option A — Photo:** AI reads the expiry date (and name/batch) directly from a photo of the strip.
   - **Option B — Manual:** caregiver picks month/year on a big picker, types it, or **speaks** it ("March 2027" / "मार्च सत्ताईस").
   - If Option A fails or is low-confidence, the app **automatically falls back** to Option B.
3. Sends the **parent** a **Hindi reminder on WhatsApp** (text + photo of the actual strip + voice note + reply buttons) **and** as a Web Push notification in the PWA, so a non-reader can recognise the medicine.
4. Parent marks dose taken (**WhatsApp button**, **WhatsApp voice note "ले ली"**, or the PWA button/mic). If not confirmed within a window → **caregiver gets an alert on WhatsApp and Web Push**.
5. Warns **before** a medicine expires and **blocks** use after expiry with an **honest, sourced, pre-written** risk message — never AI-generated medical advice.
6. Includes a **"Check a strip"** quick flow — in the PWA camera **or by sending a strip photo to the WhatsApp bot** (e.g. at the chemist before buying).
7. Includes **demo controls** ("Simulate 8:00 AM", fast missed-dose window) so the live demo never depends on the real clock.

**Golden rule:** the AI only **reads and understands** (photos, speech). **Deterministic code makes every decision** (schedules, date maths, expiry status, which warning to show). All user-facing medical text comes from templates and a curated table, never from the LLM.

---

## 1. Problem statement (put this sentence at the top of README.md)

> **"An elderly parent living alone in a small town struggles to take the right medicine at the right time and cannot read the tiny, faded expiry dates on medicine strips, which risks their health and leaves their children worrying from far away."**

### Users
| User | Who | Device / ability | What they do in the app |
|---|---|---|---|
| **Parent** (primary) | 60–80 yrs, small town/village, Hindi-speaking, may not read well, may live alone | ₹8,000 Android, patchy 2G/4G | Only **listens and taps**: hears reminders, taps "ले ली ✓" or speaks, sees big strip photos, gets expiry warnings |
| **Caregiver** (secondary) | Son/daughter, often in another city, comfortable with smartphone | Any Android/iPhone | One-time setup: scans prescription, adds strips, sets dose times; receives missed-dose and expiry alerts |

### Why not just ChatGPT? (pitch answer — keep it in README)
1. **Remembers over time** — keeps the medicine box, schedule, and dose history.
2. **Speaks first** — reminders and alerts arrive on their own; ChatGPT waits to be asked.
3. **Involves another person** — the caregiver gets alerted when a dose is missed.
4. **Grounded and honest** — doses come only from the doctor's prescription; risk messages come from a curated, sourced table; low-confidence readings are confirmed by a human.
5. **Built for the parent who would never open ChatGPT** — no typing, Hindi voice, strip photos instead of text.

---

## 2. Hackathon requirements → how we satisfy them

| Requirement (from problem statement) | How Dawai Saathi meets it |
|---|---|
| Clear user & problem, one sentence at top of README | Section 1 sentence |
| Working product with live demo link | Deployed on Vercel Hobby; judges open the URL; demo family pre-seeded |
| AI at the core | Vision AI reads handwritten prescriptions & strip expiry dates; speech AI understands Hindi/Hinglish replies |
| ≥1 Indian language besides English | Hindi + English, plus Tamil, Bengali, Marathi (Phase 2), in UI, voice and WhatsApp |
| ≥1 of voice / WhatsApp-SMS / slow-connection-offline / low-end phone | **All four:** voice input+output, **works on WhatsApp**, offline-capable PWA, lightweight for low-end phones |
| Honest AI | Source shown for every fact (prescription photo crop, strip photo crop, risk table citation); "मुझे पक्का नहीं पता" when unsure; never invents doses |
| Built in 24 hours | All code written in the window; commit early and often |
| No real Aadhaar/bank/OTP | We collect only a first name, a family code, and (optionally) a WhatsApp number — in the demo, only the team's own test phones. All test prescriptions are synthetic |

### Judging criteria mapping
| Criterion (weight) | What we show |
|---|---|
| Problem & user (20%) | Specific user (elderly parent + remote child), real pain (missed doses, unreadable expiry) |
| Working product (30%) | End-to-end flow works on a real phone with messy photos and Hinglish speech |
| Technical depth (20%) | AI-reads/code-decides architecture, confidence thresholds, schema validation, fallbacks, latency logging, small accuracy eval on test set |
| Built for Bharat (15%) | Hindi voice, strip photos for non-readers, works on Slow 3G, offline dose marking, honest uncertainty |
| Pitch & Q&A (15%) | 2-minute scripted demo (Section 14) |

---

## 3. Scope

Everything below is **in scope for this hackathon. Nothing is deferred.** Build in phase order so a working end-to-end product exists early. Phase 2 is required, not optional.

### Phase 1 (core: must work end to end first, target ~20:00)
- F1 Family setup (caregiver creates family, parent joins with a code/link, WhatsApp numbers linked)
- F2 Prescription photo → AI extraction → caregiver confirmation → schedule
- F3 Medicine strip intake with **Option A (photo AI)** and **Option B (manual: picker / type / voice)**
- F4 Medicine box (inventory) with expiry status
- F5 Dose reminders to parent (WhatsApp + Web Push + in-app Hindi TTS + strip photo)
- F6 Parent response (WhatsApp button / voice note / text, or PWA button / mic) → dose log
- F7 Missed-dose alert to caregiver (WhatsApp + Web Push)
- F8 Expiry warnings (30 days before, on/after expiry) with curated risk text
- F9 "Check a strip" quick flow (PWA camera and WhatsApp photo)
- F10 Demo controls (simulate time, fast mode, reset demo data)
- F11 Hindi + English UI
- F12 WhatsApp bot (see F12 in §6)

### Phase 2 (required: build right after Phase 1 works, target ~03:00)
- S1 Additional languages: Tamil, Bengali, Marathi (UI strings, reminder templates, TTS voice, WhatsApp messages)
- S2 Jan Aushadhi generic alternative + price from a **sample** list (clearly marked "sample data")
- S3 Decode the QR code on the strip locally (jsQR) and use any expiry/batch it contains
- S4 "Use this strip first" when several strips of the same medicine exist (earliest expiry first)
- S5 Weekly adherence summary for caregiver (PWA dashboard + Sunday WhatsApp message)
- S6 Higher-quality Hindi TTS via Sarvam AI **using only free signup credits** (no top-up), used for WhatsApp voice notes

### Deliberately not built: safety decisions, not future work (say this in README and pitch)
- Recommending, changing, or calculating any dose
- Drug–drug interaction checks (we cannot guarantee accuracy; wrong answers harm)
- Diagnosis or symptom advice
- Real patient data (all test data is synthetic)

---

## 4. Free-tier stack (all $0)

| Layer | Choice | Free-tier notes / gotchas |
|---|---|---|
| Frontend + API | **Next.js (App Router, TypeScript) on Vercel Hobby** | Hobby is free for non-commercial use. **Vercel Hobby cron jobs can run at most once per day**, so they can't drive per-minute reminders. Use them only for the daily expiry scan |
| Database + file storage | **Supabase Free** (Postgres + Storage) | Free projects are **paused after ~7 days of low activity**. Keep it active until results on 28 Dec (open the dashboard / let the cron ping run) |
| Vision + audio AI | **Google Gemini API, free tier** (key from Google AI Studio, no billing account) | Free tier has lower rate limits, and **free-tier data may be used by Google to improve products, so use synthetic data only**. Put the model name in env `GEMINI_MODEL`. Pick the current free-tier Flash / Flash-Lite model listed in AI Studio. Handle 429 with backoff and a manual fallback |
| Minute-level scheduler | **cron-job.org** (free) hitting `/api/cron/tick` every minute with a secret header | Backup: GitHub Actions `schedule` (free on public repos, min 5 min, may be delayed). Demo never depends on it (demo controls) |
| Push notifications | **Web Push** (W3C standard, VAPID keys via `web-push` npm package) | Free, no third-party account. Works on Android Chrome. iOS only if PWA is installed to the home screen |
| WhatsApp | **Meta WhatsApp Cloud API: free test business number** (Meta for Developers app, no payment method needed) | Free messages to **up to 5 verified recipient numbers**, enough for the team's demo phones. Each recipient verifies once with a code. The temporary access token expires in about 24 h, so create a **System User permanent token** (free) in Meta Business settings. Free-form messages work only inside the 24-hour window after the user last messaged. Outside it, an **approved template** is needed (submit templates in hour 1). **Do not register a real/production number**: production messages are billed |
| Speech-to-text (STT) | 1) **Browser Web Speech API** (`hi-IN`), free, on device/Chrome. 2) Fallback: record audio → **Gemini** transcription (free tier) | Web Speech API is not available in every browser; feature-detect |
| Text-to-speech (TTS) | PWA: **browser `speechSynthesis`** with a `hi-IN` voice (Google TTS on Android has Hindi). WhatsApp voice notes: **Sarvam TTS using only free signup credits**, generated once per unique sentence and cached in Supabase Storage | No Hindi browser voice → large text + vibration. Sarvam credits used up or audio conversion fails → WhatsApp sends text + photo only (never blocks) |
| Fuzzy matching | **Fuse.js** (client/server, free) | Match AI-read medicine names to a sample catalogue |
| Validation | **zod** | Validate every AI JSON response |
| Styling | **Tailwind CSS** | Keep the JS bundle small; no heavy component libraries |
| Image compression | Browser canvas (or `browser-image-compression` npm) | Resize to ≤1280px long edge, JPEG q≈0.7, target ≤250 KB |
| Repo | Public GitHub repo | Required by hackathon |

**Forbidden:** Twilio, paid Vercel/Supabase plans, any API that needs a credit card to start, any paid top-up of free credits, registering a production WhatsApp number.

---

## 5. Architecture

```
 ┌───────────────────────── PWA (Next.js, Vercel Hobby) ─────────────────────────┐
 │  Caregiver UI                         Parent UI                                │
 │  - scan prescription                  - Today screen (big cards + strip photos)│
 │  - add strip (photo / manual / voice) - "ले ली ✓" / "बाद में" / mic          │
 │  - medicine box, alerts, demo panel   - expiry banner, "check a strip"         │
 │  Service worker: app-shell cache, today's schedule cache, offline dose queue   │
 └───────────────┬───────────────────────────────────────────────┬───────────────┘
                 │ HTTPS (Next.js API routes, server-side only)  │ Web Push
 ┌───────────────▼───────────────────────────────┐      ┌────────┴────────┐
 │ API layer (Vercel functions)                  │──────▶ Browser push    │
 │  /api/prescription/parse  ──► Gemini (vision) │      │ service (free)  │
 │  /api/strip/read          ──► Gemini (vision) │      └─────────────────┘
 │  /api/voice/understand    ──► Gemini (audio)  │
 │  Deterministic modules:                        │
 │   schedule.ts  expiry.ts  dosePattern.ts       │
 │   riskTable.json  medicineCatalog.json         │
 │  /api/cron/tick  ◄── cron-job.org (every min)  │
 │  /api/cron/daily ◄── Vercel cron (once a day)  │
 └───────────────┬───────────────────────────────┘
                 │ service-role key (server only)
         ┌───────▼────────┐
         │ Supabase Free  │  Postgres (tables §7) + Storage bucket "photos"
         └────────────────┘
```

**WhatsApp path:** parent/caregiver WhatsApp ⇄ Meta Cloud API (free test number) ⇄ `POST /api/whatsapp/webhook` (Vercel) → the same deterministic modules + Gemini → replies via the Graph API `/{phone_number_id}/messages`. Reminders and alerts are sent from `/api/cron/tick` through `lib/whatsapp.ts`, in parallel with Web Push.

### Core principle: "AI reads, code decides"
| Step | AI does | Code does |
|---|---|---|
| Prescription | Transcribes each medicine line into structured fields + confidence | Normalises dose patterns (`1-0-1`, BD, TDS, HS, SOS, AC/PC), builds the schedule, flags low-confidence lines for human confirmation |
| Strip | Reads printed name, batch, expiry text, mfg text + confidence + bounding box | Parses dates, applies "end of month" rule, computes status, picks risk message from table |
| Voice reply | Transcribes and classifies intent (`taken` / `not_taken` / `later` / `unclear`) | Updates dose status. `unclear` → asks again, never assumes taken |
| Manual date by voice | Normalises speech to `{month, year}` + confidence | Validates the range, asks for confirmation |

---

## 6. Feature specifications

### F1. Family setup
- Landing screen: **language picker first** (हिंदी / English, big buttons), then role:
  - "मैं अपने माता-पिता के लिए सेट कर रहा/रही हूँ" (Caregiver)
  - "मुझे दवा की याद चाहिए" (Parent)
- Caregiver creates a family → gets a **6-digit family code** and a **join link + QR** (`/join/{code}`). Can share via the **Web Share API** (shows WhatsApp etc. for free) or a `https://wa.me/?text=...` link (free click-to-chat, no API).
- Caregiver enters parent's first name, language, and **dose slot times** (defaults: सुबह 08:00, दोपहर 14:00, रात 21:00). Timezone fixed to `Asia/Kolkata`.
- Parent opens join link → enters/sees code → taps "Allow notifications" (with a Hindi explainer screen before the browser prompt).
- **WhatsApp linking:** each member can enter their WhatsApp number (E.164, e.g. +9198xxxxxxxx). The app then shows a **"WhatsApp पर जोड़ें"** button linking to `https://wa.me/<WHATSAPP_BOT_NUMBER>?text=JOIN%20<code>`. When the bot receives `JOIN <code>` from that number, it links the number to the member and replies with a Hindi welcome. The number must also be on the Meta test recipient list (§4). The team adds its demo phones in hour 1.
- **No passwords.** Each device stores `{member_id, device_token}` in localStorage. The server validates the token on every request.
- **Demo family pre-seeded** (see §13) so judges can try instantly via README test links.

### F2. Prescription → schedule
**Flow**
1. Caregiver taps "पर्चे की फोटो लें" (Take prescription photo) → camera (`<input type="file" accept="image/*" capture="environment">`) or gallery.
2. Client compresses the image (§4) and uploads it to `/api/prescription/parse`.
3. Server sends it to Gemini with the prescription prompt (§9.1) and **structured JSON output**, then validates with zod.
4. Server post-processes deterministically:
   - Map `dose_pattern_raw` → slots using `dosePattern.ts` (§8.1).
   - Fuzzy-match `name_as_written` against `medicineCatalog.json` → `matched_generic` (or `null` = "unverified name").
   - Any line with `confidence < 0.75`, or a missing pattern, is marked `needs_confirmation = true`.
5. **Confirmation screen** (caregiver): one card per medicine showing
   - the **cropped image region** of that line (from bounding box. If unavailable, the full photo with the line number),
   - extracted fields in editable form (name, strength, pattern as three toggles सुबह/दोपहर/रात, before/after food, duration days),
   - a yellow "कृपया जाँचें" (please check) badge on low-confidence lines.
   - Caregiver can edit, delete, or add a medicine manually.
6. On "Confirm", the server creates `medicines` rows and generates `dose_events` for the next 3 days (rolling: the daily cron extends this).

**Rules**
- The AI must **copy what is written**, never infer a dose. If the pattern is not readable → `null` → caregiver must set it.
- `SOS` / "as needed" medicines: stored, shown in the box, **no reminders**.
- Duration missing → default "ongoing" (no end date), flagged for caregiver to check.
- Prescription in Hindi or mixed script must also work (prompt handles it).

**Acceptance**
- Given a clear synthetic prescription with 3 medicines, ≥2 are extracted correctly and the rest flagged for confirmation, in < 10 s end to end on 4G.
- An unreadable photo returns a friendly retry message: "फोटो साफ़ नहीं है। रोशनी में दोबारा फोटो लें।"

### F3. Medicine strip intake — two ways to get the expiry date
Entry point: "दवा की पत्ती/डिब्बा जोड़ें" (Add strip/box). The screen shows **two equal big options**:

```
 ┌────────────────────────────┐   ┌────────────────────────────┐
 │  📷  फोटो से पढ़ें          │   │  ✍️ / 🎤  खुद डालें          │
 │  (AI reads expiry for you) │   │  (Pick, type or speak date)│
 └────────────────────────────┘   └────────────────────────────┘
```

#### Option A — Photo (AI reads the date directly)
1. Tip overlay before capture: "पत्ती का वह हिस्सा दिखाएँ जहाँ EXP लिखा है" (show the part where EXP is written). Allow **1 or 2 photos** (front for name, back for date).
2. Upload → `/api/strip/read` → Gemini with the strip prompt (§9.2) → returns `name_read`, `strength`, `batch`, `expiry_raw`, `mfg_raw`, `shelf_life_raw`, confidences, and a bounding box for the expiry text.
3. Server runs `expiry.ts` (§8.2) on `expiry_raw` (or `mfg_raw` + shelf life) → `expiry_date`, `parse_confidence`, `ambiguous` flag.
4. Result screen:
   - shows the **cropped expiry region** next to the parsed result: "हमने पढ़ा: **EXP 03/2027** → **मार्च 2027 के अंत तक**",
   - buttons: "✓ सही है" (Correct) / "✏️ बदलें" (Edit → opens Option B prefilled).
5. **Automatic fallback to Option B** when any of these happen:
   - the AI returns `expiry_raw = null`, or `confidence < 0.8`, or the parser flags `ambiguous` (e.g. `11/12` could be MM/YY or YY/MM),
   - the API errors or is rate-limited (429) after 2 retries,
   - offline.
   Message: "तारीख साफ़ नहीं पढ़ी जा सकी। कृपया खुद डालें।" (Couldn't read the date clearly, please enter it), with the photo still visible so the caregiver can read it themselves.
6. **Cut strips:** if the date part was cut off, show "तारीख वाला हिस्सा कट गया है? डिब्बे की फोटो लें या खुद डालें" (date part cut off? photograph the box or enter it).

#### Option B — Manual (no AI needed, works offline)
Three input methods on one screen (tabs or stacked):
1. **Month–year picker** (default): two large scroll wheels (Month: जन/Jan … दिस/Dec, Year: current year − 2 … + 6). Medicines mostly print MM/YYYY, so no day is needed. Optional "has a day" toggle.
2. **Type:** a free-text field accepting `03/27`, `03/2027`, `MAR 2027`, `Mar-27`, `31/03/2027`. Parsed by the same `expiry.ts`. Ambiguous input → ask "क्या आपका मतलब मार्च 2027 है?"
3. **Speak:** mic button → Web Speech API (`hi-IN`, `en-IN`) → transcript → code parser first (handles "march 2027", "03 2027", Hindi month names). If that fails → `/api/voice/understand` (Gemini) with the date-normalise prompt (§9.4) → `{month, year, confidence}` → **always shown for confirmation**.

Name entry in Option B: search box over `medicineCatalog.json` (Fuse.js) + free text. Optional strip photo (for the parent's reminder card), stored even if AI reading is skipped.

#### S3 — QR on strip (Phase 2)
If a QR code is detected in the photo (jsQR, client-side, free), decode it. If it contains recognisable fields (batch/expiry), prefill them and set `expiry_source = 'qr'`. Never block on it.

**Data saved** (`stock_items`): `expiry_date` (normalised), `expiry_raw_text`, `expiry_source ∈ {photo_ai, manual_picker, manual_typed, manual_voice, qr}`, `confidence`, `confirmed_by_caregiver`.

**Acceptance**
- 6/8 clear synthetic strip photos read correctly via Option A. Every failure falls back cleanly to Option B with no dead ends.
- Option B works fully with network off (saved to IndexedDB and synced later).

### F4. Medicine box (inventory)
- List grouped by medicine. Each strip shows a photo thumbnail, name, expiry, and a status chip:
  - 🟢 ठीक है (OK): > 30 days left
  - 🟡 जल्द एक्सपायर (Expiring soon): ≤ 30 days
  - 🔴 एक्सपायर हो चुकी (Expired)
  - ⚪ तारीख नहीं पता (Unknown): never treated as OK
- Linking: a strip can be linked to a scheduled medicine (auto-suggest by fuzzy name match, caregiver confirms).
- If **all** strips of a scheduled medicine are expired or unknown → caregiver alert "नई पत्ती खरीदें".

### F5. Dose reminders (parent)
- `dose_events` are generated from medicines × slots × days.
- `/api/cron/tick` (every minute via cron-job.org, secret header `x-cron-secret`):
  1. Finds `dose_events` with `scheduled_at <= now`, `status = 'pending'`, `notified_at IS NULL` → sends Web Push to the parent's subscriptions → sets `notified_at`.
  2. Finds `status = 'pending'` and `now > scheduled_at + MISSED_WINDOW` (default 30 min, demo fast-mode 1 min) → sets `status = 'missed'` → triggers F7.
  3. Is idempotent (safe if called twice).
  4. For each due dose, also sends the **WhatsApp reminder** (F12) to the parent's linked number. Web Push and WhatsApp are independent: if one fails, the other still goes.
- **Push payload** (Hindi): title "दवा का समय 💊", body "सुबह 8 बजे: मेटफॉर्मिन 500 — 1 गोली, खाने के बाद". `data.url = /parent/dose/{id}`.
- Tapping the notification opens the **dose screen**:
  - big **strip photo(s)** for each medicine due in that slot,
  - name in large Hindi text, quantity, before/after food icon (🍽️),
  - auto-plays TTS of the reminder sentence (if autoplay is blocked, a big "▶ सुनें" button pulses),
  - buttons: **"ले ली ✓"** (green, huge), "बाद में (15 मिनट)" (snooze once), "नहीं ली" (not taken), and a 🎤 mic.
- **Fallback if push permission is denied:** the parent app polls `/api/today` every 60 s while open and shows a full-screen reminder. The caregiver dashboard shows a warning "Notifications are off on Papa's phone".
- **Expired strip on reminder:** if the linked strip is expired → the dose screen shows a red banner "यह पत्ती एक्सपायर हो चुकी है — इसे न लें। नई पत्ती से लें।" plus the risk text (§10), and alerts the caregiver.

### F6. Parent response
- Button → `POST /api/dose/{id}/respond {status, source: 'button'}`.
- Voice → Web Speech API transcript → **local keyword match first**:
  - taken: "ले ली", "ले लिया", "खा ली", "खा लिया", "हो गया", "ले ली है", "taken", "done", "haan"
  - later: "बाद में", "थोड़ी देर में", "later"
  - not taken: "नहीं ली", "नहीं लिया", "nahi"
  - else → `/api/voice/understand` (Gemini intent prompt §9.3) → `taken | later | not_taken | unclear`.
  - `unclear` → "माफ़ कीजिए, समझ नहीं आया। ऊपर वाला हरा बटन दबाएँ।" (never assume taken).
- **Offline:** the response is queued in IndexedDB and synced by the service worker when back online. The UI shows "✓ सेव हो गया (इंटरनेट आने पर भेज देंगे)".

### F7. Missed-dose alert (caregiver)
- When a dose becomes `missed` → **WhatsApp message to the caregiver's linked number** and Web Push to all caregiver subscriptions: "⚠️ पापा ने सुबह 8 बजे की दवा (मेटफॉर्मिन) अभी तक नहीं ली है।" + button "Call Papa" (`tel:` link with the number the caregiver optionally saved locally. Never stored server-side).
- Caregiver dashboard: today's timeline (taken ✓ / missed ✗ / pending …), last 7 days adherence %.

### F8. Expiry warnings
- `/api/cron/daily` (Vercel cron, once a day ~07:00 IST) + also computed on read:
  - strip enters ≤30 days → caregiver push "मेटफॉर्मिन की पत्ती 12 दिन में एक्सपायर होगी। नई ले आइए।"
  - strip expired → caregiver push + parent banner on Today screen.
- Every warning shows the **risk message from `riskTable.json`** for that medicine form/category, **with its source**, plus "दवा बदलने से पहले डॉक्टर/फार्मासिस्ट से पूछें".

### F9. "Check a strip" (quick check)
- Big camera button on both parent and caregiver home: "पत्ती जाँचें".
- Same pipeline as Option A, but nothing saved unless the user taps "डिब्बे में जोड़ें".
- Result is **spoken** in Hindi: "यह दवा मार्च 2027 तक ठीक है।" / "यह दवा दो महीने पहले एक्सपायर हो चुकी है। इसे न लें।" / "तारीख साफ़ नहीं दिखी। दुकानदार से पूछें या खुद पढ़ें।"
- Use case for pitch: parent at the chemist, checking before buying.
- **WhatsApp version:** the user sends a strip photo to the bot → same pipeline → reply with text + voice note (see F12).

### F10. Demo controls (caregiver → "Demo" tab, also `/demo`)
- **Simulate time:** buttons "08:00", "14:00", "21:00", "+31 min". Calls `/api/demo/simulate {virtual_now}`, which runs the same tick logic with a virtual clock for the demo family only.
- **Fast mode toggle:** MISSED_WINDOW = 1 minute.
- **Reset demo family:** restores seed data (§13).
- Protected by `DEMO_KEY` env (passed in the README test link) so random visitors can't spam it.

### F11. Languages
- All strings in `/locales/hi.json`, `/locales/en.json`, and (Phase 2) `ta.json`, `bn.json`, `mr.json`.
- Reminder/alert sentences are **templates** with placeholders, never LLM-generated.
- Accept **mixed Hindi–English** in all voice and text input.
- TTS voice chosen by `speechSynthesis.getVoices()` matching the language (`hi-IN`, then any `hi`). If none → large text + vibration.

### F12. WhatsApp bot (Meta Cloud API, free test number)

**Setup (hour 1, Track C):**
1. Create a Meta for Developers app (type: Business) → add the WhatsApp product. Meta creates a **test business phone number** and a test WhatsApp Business Account. No payment method is needed.
2. Note the **phone number ID** and WABA ID from *WhatsApp → API Setup*.
3. Add the team's demo phones (parent phone, caregiver phone, 1–3 spare, max 5) to the recipient list. Each one verifies with a code and taps "Allow" on the first message.
4. Create a **System User permanent access token** (the temporary one expires in about 24 h).
5. Set the webhook URL `https://<app>/api/whatsapp/webhook` with `WHATSAPP_VERIFY_TOKEN` and subscribe to the `messages` field.
6. **Submit message templates for approval immediately** (approval can take a while):
   - `dose_reminder_hi` (utility): "{{1}} जी, {{2}} की दवा का समय हो गया है: {{3}}। दवा लेने के बाद नीचे बटन दबाएँ।" with quick-reply buttons "ले ली ✓" and "बाद में".
   - `missed_dose_alert_hi` (utility): "{{1}} ने {{2}} की दवा ({{3}}) अभी तक नहीं ली है।"
   - `expiry_alert_hi` (utility): "{{1}} की पत्ती {{2}}। कृपया ऐप में देखें।"
   - English versions (`*_en`). Phase 2: `*_ta`, `*_bn`, `*_mr`.

**24-hour window logic (`lib/whatsapp.ts`):** store `last_inbound_at` per member (every incoming message updates it).
- If `now − last_inbound_at < 24 h` → send **free-form messages**: an image message (strip photo via a short-lived signed URL) with a Hindi caption, an **interactive reply-button message** ("ले ली ✓" / "बाद में" / "नहीं ली"), and a voice note when available (S6).
- Otherwise → send the **approved template** with quick-reply buttons. If templates aren't approved yet → skip WhatsApp for that event, rely on Web Push, and log it.
- Every parent reply reopens the window, so normal daily use keeps it open. The welcome flow (`JOIN <code>`) also opens it.
- Message texts always come from i18n templates, never from LLM output.

**Incoming message handling (`POST /api/whatsapp/webhook`):**
- Verify `X-Hub-Signature-256` with `WHATSAPP_APP_SECRET`. Reject if invalid.
- **Respond 200 immediately** and do the work in the background (`waitUntil` from `@vercel/functions`), because Meta expects a fast reply and AI calls take seconds. De-duplicate by WhatsApp message ID (Meta retries).
- Look up the member by sender number. Unknown number → reply with join instructions + app link only (except `JOIN <code>`). Never reveal family data to unknown numbers.

| Incoming | Action |
|---|---|
| `JOIN 123456` | Link number to member (F1), Hindi welcome message |
| Button reply "ले ली ✓" / "बाद में" / "नहीं ली" | Resolve the latest notified, pending dose for that parent → same logic as F6. Confirm "✓ दर्ज हो गया। धन्यवाद!" |
| Voice note (audio) | Download media (Graph API `GET /{media_id}` → URL → download with token) → Gemini intent prompt §9.3 (audio is OGG/Opus) → same rules as F6. `unclear` → ask them to press the button |
| Text ("le li", "ho gaya", "baad mein") | Local keyword match (F6) → fallback Gemini intent |
| Image (default) | Treat as **Check a strip** (F9): Gemini strip prompt → `expiry.ts` → reply with result + risk text + source + voice note. If the sender is a caregiver, ask "डिब्बे में जोड़ें?" with buttons हाँ / नहीं → save as `stock_items` (`expiry_source='photo_ai'`). Unreadable → "तारीख साफ़ नहीं दिखी। ऐप में खुद डालें: <link to Option B>" |
| Image with caption containing "parcha" / "पर्चा" / "prescription" (caregiver only) | Run prescription extraction (F2), reply with a link to the PWA confirmation screen. Confirmation always happens in the PWA, where fields can be edited |
| "help" / "मदद" / anything else | Short Hindi menu: "दवा की पत्ती की फोटो भेजें — हम तारीख बताएँगे। दवा लेने के बाद 'ले ली' लिखें या बोलें।" |

- Log every incoming and outgoing message in `wa_messages`. Store delivery status webhooks (sent/delivered/read/failed) and show "WhatsApp पर पढ़ लिया ✓✓" on the caregiver dashboard.

**Voice notes out (S6):** Sarvam TTS (free signup credits only) → request an output format WhatsApp accepts (OGG/Opus preferred for voice notes; MP3/AAC also accepted as audio). If only WAV is available, convert with `ffmpeg-static` in the function. If that is too slow or fails, **skip the voice note** and send text + image. Cache audio by hash of (language + sentence) in Storage so repeated reminders cost no credits.

**Weekly summary (S5):** Sunday 09:00 IST (from the daily cron) → WhatsApp to the caregiver: "इस हफ्ते पापा ने 19/21 खुराक लीं। 2 छूटीं: मंगल रात, शुक्र सुबह।" (template outside the window).

**Judges and the 5-recipient limit:** judges test the full product through the PWA link. WhatsApp is demonstrated live on the team's verified phones during the pitch and in the demo video. State this plainly in the README.

---

## 7. Data model (Supabase Postgres)

All access goes through Next.js API routes using the **service-role key on the server only**. Enable RLS with no public policies (deny all from the client).

```sql
create table families (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,              -- 6 digits
  is_demo boolean default false,
  created_at timestamptz default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references families(id) on delete cascade,
  role text check (role in ('parent','caregiver')) not null,
  display_name text not null,             -- first name only
  language text default 'hi',             -- hi | en | ta | bn | mr
  device_token_hash text not null,        -- sha256 of token in localStorage
  whatsapp_number text unique,            -- E.164, optional; team demo phones only
  last_inbound_at timestamptz,            -- last WhatsApp message from this member (24h window)
  slot_times jsonb default '{"morning":"08:00","afternoon":"14:00","night":"21:00"}', -- parent only
  created_at timestamptz default now()
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references members(id) on delete cascade,
  endpoint text unique not null,
  keys jsonb not null,
  created_at timestamptz default now()
);

create table prescriptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references families(id) on delete cascade,
  image_path text not null,               -- Supabase Storage path
  ai_output jsonb,                        -- raw validated AI JSON
  status text default 'draft' check (status in ('draft','confirmed','discarded')),
  created_at timestamptz default now()
);

create table medicines (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references families(id) on delete cascade,
  prescription_id uuid references prescriptions(id),
  name_as_written text,
  display_name text not null,
  generic_name text,                      -- from catalogue match, nullable
  strength text,                          -- "500 mg"
  form text check (form in ('tablet','capsule','syrup','drops','inhaler','injection','cream','other')) default 'tablet',
  quantity_per_dose text,                 -- "1 गोली", "5 ml" — copied from prescription
  slots text[] default '{}',              -- {'morning','night'}
  food_relation text check (food_relation in ('before','after','with','any')) default 'any',
  as_needed boolean default false,
  start_date date default current_date,
  end_date date,                          -- null = ongoing
  source text check (source in ('prescription_ai','manual')) not null,
  ai_confidence numeric,
  confirmed_by_caregiver boolean default false,
  bbox jsonb,                             -- crop of the line on the prescription image
  created_at timestamptz default now()
);

create table stock_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references families(id) on delete cascade,
  medicine_id uuid references medicines(id),
  image_paths text[] default '{}',
  name_read text,
  batch text,
  mfg_date date,
  expiry_date date,                       -- normalised (end of month if only MM/YYYY)
  expiry_raw_text text,
  expiry_source text check (expiry_source in ('photo_ai','manual_picker','manual_typed','manual_voice','qr')),
  expiry_confidence numeric,
  expiry_bbox jsonb,
  confirmed_by_caregiver boolean default false,
  created_at timestamptz default now()
);

create table dose_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references families(id) on delete cascade,
  medicine_id uuid references medicines(id) on delete cascade,
  slot text not null,
  scheduled_at timestamptz not null,
  status text default 'pending' check (status in ('pending','taken','missed','not_taken','snoozed')),
  notified_at timestamptz,
  wa_notified_at timestamptz,
  caregiver_alerted_at timestamptz,
  responded_at timestamptz,
  response_source text check (response_source in ('button','voice','caregiver','whatsapp_button','whatsapp_voice','whatsapp_text')),
  unique (medicine_id, scheduled_at)
);
create index on dose_events (status, scheduled_at);

create table wa_messages (
  id bigserial primary key,
  member_id uuid references members(id),
  direction text check (direction in ('in','out')),
  wa_message_id text unique,              -- dedupe Meta retries
  type text,                              -- text | image | audio | interactive | template
  dose_event_id uuid references dose_events(id),
  payload jsonb,
  status text,                            -- sent | delivered | read | failed (from status webhooks)
  created_at timestamptz default now()
);

create table ai_logs (
  id bigserial primary key,
  kind text,                              -- prescription | strip | voice_intent | date_normalise
  model text,
  latency_ms int,
  ok boolean,
  confidence numeric,
  error text,
  created_at timestamptz default now()
);
```

Static files in the repo (versioned, reviewed by the team):
- `data/riskTable.json` (§10)
- `data/medicineCatalog.json` (~80–150 common Indian medicines: generic name, common brand names, form, typical strengths, `jan_aushadhi_price_sample`, **`"is_sample_data": true`**)

Storage: bucket `photos` (private). Serve via short-lived signed URLs. Images already compressed client-side.

---

## 8. Deterministic logic (no AI)

### 8.1 `dosePattern.ts` — prescription pattern → slots
| Input (case-insensitive, Hindi/English) | Slots |
|---|---|
| `1-0-1`, `1–0–1`, `1+0+1` | morning, night |
| `1-1-1` | morning, afternoon, night |
| `1-0-0` / `0-0-1` / `0-1-0` | morning / night / afternoon |
| `½-0-½` etc. | same slots, quantity "आधी गोली" |
| `OD`, `once daily`, `दिन में एक बार` | morning (caregiver can change) |
| `BD`, `BID`, `twice daily`, `दिन में दो बार` | morning, night |
| `TDS`, `TID`, `thrice daily` | morning, afternoon, night |
| `QID` | morning, afternoon, evening*, night (*evening slot 18:00) |
| `HS`, `at bedtime`, `सोते समय` | night |
| `SOS`, `PRN`, `as needed`, `ज़रूरत पड़ने पर` | as_needed = true, no reminders |
| `AC`, `before food`, `खाने से पहले` | food_relation = before |
| `PC`, `after food`, `खाने के बाद` | food_relation = after |
| `x 5 days`, `5 दिन`, `for 1 week`, `1/52` | end_date = start + N days |
| unrecognised | slots = [], needs_confirmation = true |

Unit-test this module thoroughly (it's cheap and impresses in Q&A).

### 8.2 `expiry.ts` — raw text → expiry date
- Accept: `MM/YYYY`, `MM/YY`, `MM-YYYY`, `MM.YY`, `MON YYYY`, `MON-YY`, `MONYY`, `DD/MM/YYYY`, `DD/MM/YY`, Hindi month names, `EXP`, `EXP.`, `Exp Date`, `Use before`, `Best before`.
- **Month-only dates resolve to the last day of that month** (`03/2027` → `2027-03-31`). Show this explicitly: "मार्च 2027 के अंत तक".
- **Mfg + shelf life:** `MFG 04/2025` + "Best before 24 months from manufacture" → `2027-03-31` (add months, end of month).
- **Ambiguity:** two 2-digit numbers where both orders are plausible (e.g. `11/12`) → `ambiguous = true`, ask the caregiver to confirm.
- **Sanity:** expiry year must be in [current − 5, current + 10]. Expiry must be after mfg. Otherwise flag.
- `status(expiry_date, today)`: `expired` if today > expiry_date. `soon` if ≤ 30 days. `ok` otherwise. `unknown` if null.
- All date maths in IST.

### 8.3 `schedule.ts`
- For each confirmed, non-as-needed medicine: for each day in [today, today+2], for each slot → `scheduled_at = date + slot_time (IST)` → upsert into `dose_events` (unique constraint keeps it idempotent).
- Daily cron extends the window. Stop at `end_date`.
- Changing slot times regenerates future pending events only.

---

## 9. AI prompts and contracts

General rules for every AI call:
- Use the `@google/genai` SDK, model from `GEMINI_MODEL`, `temperature: 0`, **structured output** (`responseMimeType: "application/json"` + `responseSchema`).
- Validate with zod. On validation failure → one retry → then treat as "couldn't read" → manual fallback.
- Timeout 20 s. On 429/5xx → exponential backoff (1 s, 3 s) → fallback.
- Log every call to `ai_logs` (latency, ok, confidence).
- **Never** put AI free text directly in front of the parent. Only structured fields get displayed, through templates.

### 9.1 Prescription extraction prompt
```
You are a careful transcription assistant for Indian medical prescriptions.
The image may be handwritten or printed, in English, Hindi, or mixed script, and may be blurry or rotated.

TASK: List every medicine line exactly as written. Do NOT interpret, correct, or add doses.
For each medicine return:
- name_as_written: text exactly as written (keep brand names as-is)
- strength: e.g. "500 mg" if written, else null
- form: tablet | capsule | syrup | drops | inhaler | injection | cream | other | null
- quantity_per_dose: e.g. "1", "1/2", "5 ml" if written, else null
- dose_pattern_raw: the frequency exactly as written, e.g. "1-0-1", "BD", "TDS", "HS", "SOS", "दिन में दो बार", else null
- food_relation_raw: e.g. "AC", "PC", "after food", "खाने के बाद", else null
- duration_raw: e.g. "x 5 days", "1 month", else null
- confidence: 0.0–1.0, your confidence that ALL fields of this line are read correctly
- box_2d: bounding box of this line [ymin, xmin, ymax, xmax] normalised 0–1000

RULES:
- If you cannot read a field, return null. Never guess.
- Do not include patient name, doctor name, phone numbers, or addresses.
- If the image is not a prescription or is unreadable, return {"medicines": [], "readable": false, "reason": "<short reason>"}.
Return JSON only.
```
Response schema: `{ readable: boolean, reason?: string, medicines: MedicineLine[] }`.

### 9.2 Strip / box reading prompt
```
You read printed text on Indian medicine strips, bottles, and boxes. Text may be embossed on foil, faded, curved, or partly cut off.

Return:
- name_read: medicine/brand name as printed, else null
- strength: e.g. "500 mg", else null
- batch: batch/lot number as printed (after "B.No", "Batch", "Lot"), else null
- expiry_raw: the expiry text EXACTLY as printed including its label, e.g. "EXP. 03/2027", "Use before MAR 27", else null
- mfg_raw: manufacturing date text exactly as printed, e.g. "MFG 04/2025", else null
- shelf_life_raw: any text like "Best before 24 months from manufacture", else null
- expiry_confidence: 0.0–1.0 confidence that expiry_raw is read exactly right
- name_confidence: 0.0–1.0
- expiry_box_2d: bounding box of the expiry text [ymin, xmin, ymax, xmax] normalised 0–1000, else null
- date_area_cut_off: true if the strip appears cut where the date would be

RULES:
- Copy characters exactly. Do not convert or reformat dates. Do not guess missing digits; if any digit is unclear return expiry_raw = null.
- Do not compute whether it is expired.
Return JSON only.
```

### 9.3 Voice intent prompt (parent reply, fallback only)
Input: audio (or transcript) + context "The parent was asked whether they took their medicine."
```
Transcribe the audio (Hindi, English, or mixed). Then classify the speaker's intent:
- "taken": they took the medicine
- "later": they will take it soon / asked to remind later
- "not_taken": they did not / will not take it
- "unclear": anything else, or not sure
Return {"transcript": "...", "intent": "...", "confidence": 0.0-1.0}. If confidence < 0.7, intent must be "unclear".
```
Code rule: only `taken` with confidence ≥ 0.7 marks the dose taken.

### 9.4 Spoken date normalisation prompt (Option B voice, fallback only)
```
The user is saying a medicine expiry date in Hindi, English, or mixed (e.g. "march 2027", "teen sattaais", "मार्च दो हज़ार सत्ताईस", "zero three twenty seven").
Return {"transcript": "...", "month": 1-12 or null, "year": 4-digit or null, "day": 1-31 or null, "confidence": 0.0-1.0}.
If unsure about month or year, return null for it. Do not guess.
```
The result is always shown to the user for confirmation before saving.

---

## 10. Honest AI — risk table and messaging

`data/riskTable.json`. **The team writes and verifies these entries by hand from official sources** (e.g. the US FDA consumer page on expired medicines, CDSCO/Indian guidance, the product label). The agent must **not** generate the wording with AI and must leave `"source_url"` empty until a human fills and checks it. Ship only entries whose source is filled.

Structure:
```json
{
  "version": "1.0",
  "default_unknown": {
    "hi": "हमें पक्का नहीं पता। कृपया फार्मासिस्ट या डॉक्टर से पूछें।",
    "en": "We are not sure. Please ask a pharmacist or doctor."
  },
  "categories": [
    {
      "id": "tablet_capsule_general",
      "match_forms": ["tablet", "capsule"],
      "expired": {
        "hi": "एक्सपायर दवा कमज़ोर हो सकती है और ठीक से काम न करे। इसे न लें — नई पत्ती लें।",
        "en": "Expired medicine may become weaker and may not work properly. Don't take it — use a new strip."
      },
      "soon": { "hi": "यह दवा जल्द एक्सपायर होगी। नई पत्ती पहले से ले आइए।", "en": "This medicine will expire soon. Buy a new strip in advance." },
      "source_title": "",
      "source_url": "",
      "verified_by": ""
    }
  ]
}
```
Suggested categories (team fills the text and sources): `tablet_capsule_general`, `liquid_syrup`, `eye_ear_drops`, `insulin_refrigerated`, `inhaler`, `emergency_critical` (e.g. medicines where loss of strength is dangerous), `other`. Anything that doesn't match → `default_unknown`.

**Messaging rules (enforce in code review):**
- Every warning card shows: what we know + **where it came from** (strip photo crop / table source title as a link) + "डॉक्टर/फार्मासिस्ट से पूछें".
- No scary imagery, no symptom lists, no invented consequences.
- Low confidence anywhere → the UI says so ("पक्का नहीं"), never silently proceeds.
- Doses shown to the parent always display a small "डॉक्टर के पर्चे से" (from doctor's prescription) tag. Tapping it opens the prescription crop.

---

## 11. Built for Bharat: performance, offline, low-end phones

- **Budgets:** initial JS ≤ 200 KB gzipped on parent routes. Total first load ≤ 500 KB. Time-to-interactive < 5 s on Chrome DevTools "Slow 3G" + 4× CPU throttle.
- Parent routes are mostly static and server-rendered. No charts or animations on parent screens.
- **Service worker** (e.g. Serwist / next-pwa compatible with App Router, or a hand-written SW):
  - cache app shell, fonts (use system fonts — Devanagari renders natively on Android), icons,
  - cache today's schedule JSON + strip thumbnails (small, ≤ 30 KB each, generated at upload),
  - queue dose responses and manual strip entries in IndexedDB and sync when online.
- **Images:** compress before upload (≤ 250 KB). Thumbnails ≤ 30 KB. Lazy-load.
- **UI for elderly:** min font 20 px (body) / 28 px (primary actions), touch targets ≥ 56 px, high contrast, one primary action per screen, icons + words (never icon-only), no swipe-only gestures, Hindi first.
- **Network feedback:** every AI call shows a Hindi progress line ("पढ़ रहे हैं…") and a cancel/"खुद डालें" escape hatch after 8 s.
- Test on a real low-end Android if any team member has one.

---

## 12. API routes (Next.js `app/api/*`)

| Method & path | Purpose | Auth |
|---|---|---|
| `POST /api/family` | Create family + caregiver member → `{code, member_id, device_token}` | none |
| `POST /api/family/join` | `{code, role, display_name, language}` → member + token | code |
| `PATCH /api/member/settings` | slot times, language | device token |
| `POST /api/push/subscribe` | Save Web Push subscription | device token |
| `POST /api/prescription/parse` | multipart image → validated AI JSON + post-processing | caregiver |
| `POST /api/prescription/{id}/confirm` | Final medicine list → `medicines` + `dose_events` | caregiver |
| `POST /api/strip/read` | 1–2 images → strip fields + parsed expiry + `fallback_required` flag | member |
| `POST /api/strip` | Save stock item (any `expiry_source`) | member |
| `POST /api/voice/understand` | `{audio or transcript, kind: 'dose_intent' or 'date'}` → structured result | member |
| `GET /api/today` | Parent's due/pending doses with photo URLs + expiry banners | parent |
| `POST /api/dose/{id}/respond` | `{status, source}` | parent / caregiver |
| `GET /api/box` | Medicine box with statuses | member |
| `GET /api/caregiver/dashboard` | Today timeline, alerts, adherence | caregiver |
| `GET /api/whatsapp/webhook` | Meta webhook verification (`hub.challenge`) | `WHATSAPP_VERIFY_TOKEN` |
| `POST /api/whatsapp/webhook` | Incoming WhatsApp messages + delivery statuses (F12) | `X-Hub-Signature-256` |
| `POST /api/cron/tick` | Per-minute reminders & missed detection (Web Push + WhatsApp) | `x-cron-secret` |
| `GET /api/cron/daily` | Extend schedule, expiry scan | Vercel cron secret |
| `POST /api/demo/simulate` | `{virtual_now}` run tick for demo family | `DEMO_KEY` |
| `POST /api/demo/reset` | Restore seed data | `DEMO_KEY` |

Use server-side rate limiting on AI routes (e.g. max 20 AI calls / family / hour, stored in Postgres) to protect the free Gemini quota.

### Environment variables
```
NEXT_PUBLIC_APP_URL=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=        # server only
GEMINI_API_KEY=                   # Google AI Studio, free tier, no billing
GEMINI_MODEL=                     # current free-tier Flash/Flash-Lite model id
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:team@example.com
CRON_SECRET=
DEMO_KEY=
WHATSAPP_TOKEN=                   # System User permanent token (free)
WHATSAPP_PHONE_NUMBER_ID=         # test business phone number ID
WHATSAPP_BOT_NUMBER=              # test number in E.164, for wa.me links
WHATSAPP_VERIFY_TOKEN=            # any random string, also set in Meta dashboard
WHATSAPP_APP_SECRET=              # to verify webhook signatures
WHATSAPP_API_VERSION=             # current Graph API version shown in the Meta dashboard
SARVAM_API_KEY=                   # free signup credits only, never top up
DEMO_PARENT_WA=                   # team phone on the test recipient list
DEMO_CAREGIVER_WA=                # team phone on the test recipient list
MISSED_WINDOW_MINUTES=30
```
Never commit `.env*`. Provide `.env.example`.

---

## 13. Seed / test data (all synthetic — say so in README)

- **Demo family** `code = 246810`, `is_demo = true`:
  - Parent "रामेश्वर जी" (hi), Caregiver "Amit" (en). WhatsApp numbers come from env `DEMO_PARENT_WA` / `DEMO_CAREGIVER_WA`.
  - Medicines: Metformin 500 mg `1-0-1` after food. Amlodipine 5 mg `1-0-0`. Atorvastatin 10 mg `0-0-1` (HS). Paracetamol 650 `SOS`.
  - Stock: Metformin strip OK (exp +8 months). Amlodipine strip **expiring in 12 days**. Atorvastatin strip **expired last month** (drives the demo warning).
- **Test images** (team creates during the hackathon, stored in `/test-assets`, no real patient data):
  - 5 synthetic prescriptions (team members handwrite them with fake names; include one Hindi, one very messy, one rotated),
  - 8 strip/box photos from household medicines (photograph only the strip — no personal info), including one expired, one cut strip, one embossed-foil date, one `MFG + shelf life` box.
- **Eval script** `scripts/eval.ts`: runs `/api/prescription/parse` and `/api/strip/read` over the test set against hand-labelled `expected.json`. Prints field accuracy and average latency. Put the numbers in the README ("Expiry read correctly on 7/8 photos, avg 3.9 s; 1 correctly fell back to manual").

README test links:
- Caregiver: `https://<app>/demo-login?role=caregiver&key=<DEMO_KEY>`
- Parent: `https://<app>/demo-login?role=parent&key=<DEMO_KEY>`
- Demo panel: `https://<app>/demo?key=<DEMO_KEY>`

---

## 14. Demo script (2 minutes, also record as the demo video)

1. **(15 s) Hook:** "My grandfather takes 4 medicines. Twice last month he took an expired strip because he couldn't read the date." Show the problem sentence.
2. **(25 s) Prescription:** Caregiver photographs a messy handwritten prescription → schedule appears. One line flagged "कृपया जाँचें" → caregiver fixes it. *"When the AI isn't sure, it asks instead of guessing."*
3. **(25 s) Strips:** Photo of a strip → "EXP 03/2027 → मार्च 2027 के अंत तक ✓". Then the expired Atorvastatin strip → red card, spoken Hindi warning, source shown. Then a cut strip → automatic fallback → caregiver **speaks** "मार्च सत्ताईस" → confirmed.
4. **(25 s) Reminder on WhatsApp:** Demo panel → "Simulate 08:00" → parent's phone gets a WhatsApp message with the strip photo, Hindi text, voice note and buttons → parent sends a voice note "ले ली" → bot replies "✓ दर्ज हो गया" and the caregiver dashboard turns green.
5. **(15 s) Missed dose + WhatsApp strip check:** "Simulate 21:00" then "+31 min" with no response → caregiver gets a WhatsApp alert "⚠️ पापा ने रात की दवा नहीं ली". Then send a strip photo to the bot → it replies with the expiry in Hindi.
6. **(15 s) Close:** Works on WhatsApp and on Slow 3G, works offline, Hindi voice, no typing for the parent, honest AI. "Built for my own family."

---

## 15. 24-hour build plan (adjust to team size)

| Time (IST) | Track A — Backend/AI | Track B — Frontend/PWA | Track C — WhatsApp/Data/QA/Pitch |
|---|---|---|---|
| 10:00–11:30 | Repo, Next.js, Supabase project, schema, env, Vercel deploy of hello-world | Layout, i18n setup, landing + role + language screens | **Meta app + WhatsApp test number, add demo phones, permanent token, submit templates.** Then write synthetic prescriptions, photograph strips, start `expected.json` |
| 11:30–14:00 | `/api/prescription/parse` + prompt + zod + `dosePattern.ts` + tests | Caregiver: capture + compression + confirmation screen | Medicine catalogue JSON (sample), risk table drafts + sources |
| 14:00–17:00 | `/api/strip/read` + `expiry.ts` + tests, fallback logic | Strip intake: Option A + Option B (picker, typed, voice) | Test AI on assets, tune prompts with Track A. WhatsApp webhook verification + sending text/image/buttons |
| 17:00–20:00 | Schedule generation, `dose_events`, Web Push (VAPID), `/api/cron/tick` | Parent Today + dose screen, TTS, buttons, voice reply | WhatsApp reminders + caregiver alerts + 24h-window/template logic. Set up cron-job.org, push testing on real phones |
| 20:00–23:00 | Missed-dose alerts, daily cron, demo simulate/reset, seed script | Caregiver dashboard, medicine box, Check-a-strip | WhatsApp incoming: button/text/voice replies, strip check by photo, prescription by photo. Eval script |
| 23:00–03:00 | Rate limiting, ai_logs, error handling, edge cases (§16). **Phase 2:** S2 Jan Aushadhi, S4 strip order, S5 weekly summary, S6 voice notes | Service worker, offline queue, Slow-3G pass, elderly-UI polish. **Phase 2:** S1 languages, S3 QR decode | End-to-end testing with messy inputs & Hinglish speech (PWA + WhatsApp), README skeleton, Phase 2 templates in ta/bn/mr |
| 03:00–07:00 | Bug fixes only. Feature freeze at 05:00 | Bug fixes only | Record demo video, finalise README, real-vs-mocked section |
| 07:00–09:30 | Final deploy, verify live link on 2 phones | Same | Pitch rehearsal, every member explains code |
| 09:30–10:00 | **Submit** (live link, repo, video, test links) | | |

Commit small and often from 10:00 onwards (commit history is checked).

---

## 16. Edge cases checklist

- Blurry / dark / rotated photo → friendly retake message. Never crash.
- Photo of something that isn't a prescription/strip → `readable: false` → message.
- Multiple strips in one photo → ask to photograph one at a time.
- Strip date cut off → fallback (Option B) with box-photo tip.
- `MM/YY` vs `YY/MM` ambiguity → confirmation question.
- `MFG + shelf life` only → computed expiry, shown with the calculation.
- Expiry is today → treat as **valid through today**, warn "आज आखिरी दिन".
- Same medicine, multiple strips → show earliest-expiry-first (S4).
- Scheduled medicine with only expired/unknown strips → caregiver alert.
- SOS medicine → no reminders.
- Duration ended → stop reminders, inform caregiver.
- Parent denies notifications → in-app polling + caregiver warning.
- Device has no Hindi TTS voice → large text + vibration.
- Web Speech API unsupported (e.g. some browsers) → record audio → Gemini fallback. If that fails → buttons only.
- Gemini 429 / down → manual paths everywhere still work (graceful degradation is a demo talking point).
- Offline → cached Today screen, queued responses, Option B works.
- Double cron call → idempotent updates.
- Prescription in Hindi script → supported by prompt. Test it.
- Judges speak Hinglish ("haan le li bhai") → keyword list + fallback intent.
- WhatsApp 24h window closed and templates not approved yet → Web Push only, logged. Never crash.
- WhatsApp button reply for a dose already marked taken/missed → reply politely with the current status.
- Meta retries the same webhook → de-duplicate by message ID.
- Message from an unknown number → join instructions only. Never reveal family data.
- WhatsApp token expired → log a clear error, Web Push still works (use the permanent System User token to avoid this).
- WhatsApp voice note too long (> 60 s) or silent → ask them to press the button.
- Two parents' doses due at once in one family → the product supports one parent per family. Say so in README.

---

## 17. Repository structure (suggested)

```
/app
  /(public)/page.tsx                # language + role
  /join/[code]/page.tsx
  /caregiver/...                    # dashboard, prescription, strip, box, demo
  /parent/...                       # today, dose/[id], check
  /api/...                          # routes from §12
/components                         # BigButton, StripCard, DatePickerWheels, MicButton, ...
/lib
  gemini.ts  schemas.ts  dosePattern.ts  expiry.ts  schedule.ts
  push.ts  supabase.ts  auth.ts  rateLimit.ts  tts.ts  stt.ts  whatsapp.ts  sarvam.ts
/locales  hi.json  en.json
/data     riskTable.json  medicineCatalog.json
/public   manifest.webmanifest  icons/  sw.js (if hand-written)
/scripts  seed.ts  eval.ts  gen-vapid.ts
/test-assets  (synthetic images + expected.json)
/tests    dosePattern.test.ts  expiry.test.ts  schedule.test.ts
README.md  .env.example  spec.md
```

---

## 18. README.md must contain (hackathon checklist)

1. **First line:** the one-sentence user & problem (§1).
2. Live demo link + **test links** for caregiver, parent, and demo panel (§13).
3. 2-minute demo video link.
4. How it works (diagram from §5) and "AI reads, code decides".
5. **What is real vs mocked:**
   - Real: AI prescription & strip reading, expiry parsing, schedule, Web Push reminders, voice input/output, missed-dose alerts, offline queue.
   - Sample/synthetic: prescriptions, medicine catalogue, Jan Aushadhi prices (if S2), demo family.
   - Real: WhatsApp bot on Meta's free test number (reaches only 5 verified phones, so it's shown live and in the video).
   - Deliberately not built (safety): dose advice, interaction checks, diagnosis.
6. Honest-AI design (§10) and the eval results (§13).
7. Tech used + free-tier list (§4).
8. How to run locally (env vars, `npm i`, `npm run seed`, `npm run dev`).
9. Known limitations, stated honestly (WhatsApp test number reaches only 5 verified phones; Web Push on iPhone needs the PWA installed; one parent per family; AI reading accuracy from the eval).

---

## 19. Definition of done

- [ ] Live URL opens on a low-end Android over Slow 3G in < 5 s
- [ ] Caregiver can scan a messy synthetic prescription and get a confirmed schedule
- [ ] Strip expiry via **photo (Option A)** works on ≥ 6/8 test images, and **manual (Option B: picker, typed, voice)** works always, including offline
- [ ] Parent receives a push reminder with Hindi voice + strip photo, and can confirm by button or voice
- [ ] Missed dose produces a caregiver alert (WhatsApp + Web Push)
- [ ] WhatsApp: parent gets reminder (photo + Hindi text + buttons, voice note when credits allow) and can reply by button, voice note or text. Caregiver gets missed-dose alert. A strip photo sent to the bot returns the expiry in Hindi
- [ ] Phase 2 (S1–S6) complete
- [ ] Expired / expiring strips show sourced, pre-written warnings
- [ ] Demo controls work. Seed/reset works
- [ ] No AI-generated medical advice anywhere in the UI. All low-confidence paths ask the user
- [ ] README complete per §18. Demo video recorded. All code committed after 10:00 AM 24 Dec
