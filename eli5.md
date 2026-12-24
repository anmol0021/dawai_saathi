# Dawai Saathi — Explained Like You're Five (and then like you're a judge)

> Read this top to bottom once and you should be able to explain **every** part of the product and the code, and **why** each choice was made instead of the alternatives.
> Companion files: `viva.md` (likely questions + answers), `spec.md` (what we planned), `plan.md` (how we built it in 24 h).

---

## 1. The story in 30 seconds

Ramesh ji is 72 and lives alone in a small town. He takes 4 medicines. His son Amit works in Bengaluru.

Two things go wrong every month:
1. Ramesh ji **forgets** a dose, or isn't sure if he already took it.
2. He **can't read the expiry date** — it is tiny, embossed on shiny foil, and often printed as `EXP 03/27`. Once he took an expired strip without knowing.

Amit worries but can't call every few hours.

**Dawai Saathi** ("medicine friend") fixes both:
- Amit takes a photo of the **prescription** → AI reads the medicine lines → Amit checks them → a **schedule** is made.
- Amit photographs each **strip** → AI reads the expiry date → if the AI isn't sure, Amit picks/types/speaks the date himself.
- At medicine time, Ramesh ji's phone **rings** (Web Push) and he gets a **WhatsApp** message with a **photo of the actual strip**, the name in Hindi, and buttons. The app **speaks** the reminder in Hindi.
- He taps **"ले ली ✓"** or just **says "ले ली"**. If he doesn't respond in 30 minutes, **Amit gets an alert**.
- If a strip is **expired**, the app shows a red warning with a **sourced** message (US FDA), and never lets the AI make up medical advice.

One sentence (top of README):
> *An elderly parent living alone in a small town struggles to take the right medicine at the right time and cannot read the tiny, faded expiry dates on medicine strips, which risks their health and leaves their children worrying from far away.*

---

## 2. Words you need (mini dictionary)

| Word | Five-year-old version | Where it is in our code |
|---|---|---|
| **Web app / PWA** | A website that behaves like an app: it can be "installed" to the home screen, work offline and show notifications. PWA = Progressive Web App. | `app/manifest.ts`, `public/sw.js` |
| **Frontend** | The part you see and tap (screens, buttons). Runs in the phone's browser. | `app/**/page.tsx`, `components/` |
| **Backend / API** | Code on a server that the screens talk to. It keeps secrets (keys) and talks to the database and AI. | `app/api/**/route.ts`, `lib/` |
| **Next.js** | A framework that lets us write the frontend *and* the backend in one project, in TypeScript. | whole repo |
| **TypeScript** | JavaScript with types — the editor catches mistakes like "this can be null" before we run. | `*.ts`, `*.tsx` |
| **Database (Postgres)** | A very organised spreadsheet that many programs can read/write safely. | `supabase/schema.sql` |
| **Supabase** | A company that gives us a free hosted Postgres database + file storage (for photos). | `lib/supabase.ts` |
| **LLM / Vision model** | An AI that reads text and images. We use **Google Gemini**. | `lib/gemini.ts` |
| **Structured output** | Asking the AI to answer in a fixed JSON shape (like a form) instead of free text. | `responseJsonSchema` in `lib/gemini.ts` |
| **zod** | A library that checks "is this JSON really the shape we expect?". If not, we reject it. | `lib/schemas.ts` |
| **Deterministic code** | Normal code: same input → always the same output. No guessing. | `lib/dosePattern.ts`, `lib/expiry.ts`, `lib/schedule.ts` |
| **Cron** | An alarm clock for servers: "call this URL every minute". | `/api/cron/tick`, `vercel.json` |
| **Webhook** | The reverse of an API call: WhatsApp calls *our* URL when a message arrives. | `/api/whatsapp/webhook` |
| **Web Push** | The standard way a website sends a notification to your phone, even when the site is closed. | `lib/push.ts`, `public/sw.js` |
| **VAPID keys** | A key pair that proves to Google/Mozilla's push servers that the notification really comes from us. | `.env.local` |
| **Service worker** | A small script the browser keeps running in the background for our site: caches pages for offline, receives push messages. | `public/sw.js` |
| **IndexedDB** | A small database inside the browser. We use it as an "outbox" for actions done while offline. | `lib/client/outbox.ts` |
| **TTS / STT** | Text-to-speech (phone speaks) / speech-to-text (phone listens). | `lib/client/speech.ts` |
| **Fuzzy matching** | Finding "Glycomet" even if the AI read "Glycornet". | `lib/catalog.ts` (Fuse.js) |
| **IST** | India Standard Time, UTC+05:30. All dates in our app are IST. | `lib/ist.ts` |
| **Idempotent** | Doing it twice has the same effect as doing it once. Our scheduler is idempotent, so a double cron call never sends two reminders. | `lib/tick.ts` |
| **RLS** | Row-Level Security in Postgres. We switch it ON with no rules, so nobody can read the database directly from a browser. | `supabase/schema.sql` |
| **Signed URL** | A link to a private photo that stops working after an hour. | `signedUrl()` in `lib/supabase.ts` |

---

## 3. The big picture

```
   Parent's phone (cheap Android)            Caregiver's phone
   ┌──────────────────────────┐              ┌──────────────────────────┐
   │ PWA: Today screen, big   │              │ PWA: scan prescription,  │
   │ strip photos, Hindi TTS, │              │ add strips, medicine box,│
   │ "ले ली" button / mic      │              │ dashboard, demo panel    │
   │ + WhatsApp chat with bot │              │ + WhatsApp alerts        │
   └────────────┬─────────────┘              └────────────┬─────────────┘
                │ HTTPS (JSON)          Web Push ▲          │
                ▼                                │          ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │ Next.js on Vercel (free Hobby)                                    │
   │  API routes  ── lib/gemini.ts ──► Google Gemini (reads photos,    │
   │                                   audio; returns JSON)            │
   │  Deterministic brain: dosePattern.ts  expiry.ts  schedule.ts      │
   │                       strip.ts  risk.ts  intent.ts  tick.ts       │
   │  /api/cron/tick  ◄── cron-job.org every minute                    │
   │  /api/whatsapp/webhook ◄──► Meta WhatsApp Cloud API (test number) │
   └───────────────┬──────────────────────────────────────────────────┘
                   ▼ (secret key, server only)
           Supabase Postgres + private "photos" bucket
```

### The golden rule: **"AI reads, code decides."**

| Step | The AI only… | Our code decides… |
|---|---|---|
| Prescription | copies each medicine line as written (`"1-0-1"`, `"BD"`, `"x 5 days"`) + a confidence | which reminder times (`dosePattern.ts`), whether a human must check the line |
| Strip | copies the printed expiry text exactly (`"EXP. 03/2027"`) + confidence + where it is in the photo | what date that means (end of March 2027), expired or not, which warning to show |
| Voice reply | transcribes & classifies only if our keyword list didn't already match | whether the dose is marked taken (only confident "taken") |
| Spoken date | turns "मार्च सत्ताईस" into `{month: 3, year: 2027}` only if our parser couldn't | always shown to the human to confirm |

**Why?** An LLM can be confidently wrong. A wrong date or dose in Hindi hurts exactly the people who can least double-check. So we let AI do the part humans find hard (reading messy handwriting / foil) and keep every *decision* in plain, unit-tested code that gives the same answer every time and can be explained line by line.

---

## 4. Walk through every flow (with the files)

### 4.1 Family setup (no passwords)
1. Caregiver opens the site → picks language → "I'm setting this up for my parent" → types own first name, parent's first name, parent's language, and 3 medicine times (default 08:00 / 14:00 / 21:00).
2. `POST /api/family` (`app/api/family/route.ts`) creates a **family** with a random **6-digit code**, a **caregiver** member and a **parent** member.
3. The server creates a random **device token**, stores only its **SHA-256 hash** in the `devices` table, and gives the token to the phone, which keeps it in `localStorage`.
4. Every later request sends `Authorization: Bearer <token>`; `requireMember()` in `lib/auth.ts` hashes it and looks it up.
5. Caregiver shares `https://<app>/join/123456` on WhatsApp (using the phone's own share sheet — free). Parent taps → "मुझे दवा की याद चाहिए" → gets their own device token.

6. **Log out / log back in.** "इस फ़ोन से लॉग आउट" (parent screen bottom, caregiver Settings) deletes this device's token row and its push subscription on the server, and unsubscribes the browser — so reminders stop on that phone. The confirm dialog shows the **family code**. To come back: start screen → "पहले से परिवार है? लॉग इन करें" (or the `/join/<code>` link) → enter the code → tap your own name ("मैं Amit हूँ" / the parent) or join as a new member. Logging back in re-uses the same member, so history and settings are kept and there are no duplicates.

**Why no passwords / OTP?** Elderly users forget passwords; OTP by SMS costs money (and the rules forbid collecting OTPs in the demo). A per-device random token is as strong as a long password, costs nothing, and we never store the token itself — only its hash, so a database leak can't be replayed.
**Why a `devices` table instead of one token per member?** Many judges log in as the same demo parent. One-token-per-member would log out the previous judge each time.

### 4.2 Prescription → schedule (`/caregiver/prescription`)
1. Caregiver takes a photo. **On the phone**, `lib/client/image.ts` shrinks it to ≤1280 px and JPEG quality ~0.7 (a 4 MB photo becomes ~200 KB) — essential on 2G.
2. `POST /api/prescription/parse` uploads the photo to the private bucket and calls Gemini with `PRESCRIPTION_PROMPT` (`lib/prompts.ts`) and a **JSON schema** generated from the zod schema `PrescriptionResult` (`lib/schemas.ts`).
3. `lib/gemini.ts → callGemini()` sets `temperature: 0`, a per-task "thinking" level (LOW for photos, MINIMAL for voice), 20 s timeout, retries 429/5xx once after 1 s and then switches to the **fallback model**, validates with zod, retries once on bad JSON, **logs latency/ok/confidence** to `ai_logs`, and **never throws** — the UI always gets an answer and can fall back to manual.
4. `lib/prescription.ts → processPrescription()` runs **our** code on each line:
   - `parseDosePattern()` turns `"1-0-1"`, `"BD"`, `"TDS"`, `"HS"`, `"SOS"`, `"दिन में दो बार"`, `"½-0-½"` into slots (morning/afternoon/evening/night), as-needed flag, food relation, duration.
   - `matchMedicine()` fuzzy-matches the name against our sample catalogue (96 common Indian medicines) to get the generic name and Hindi name.
   - Flags `needs_confirmation` when: AI confidence < **0.75**, pattern unknown/missing, once-daily (we default to morning but the human must choose), different quantities per slot, or **name not in our list**.
5. The confirmation screen shows, for each line, the **cropped part of the photo** (from the AI's bounding box), what was written, editable fields, and a yellow **"कृपया जाँचें"** badge with reasons.
6. On "Confirm", `POST /api/medicines` saves the medicines (`confirmed_by_caregiver = true`) and `ensureSchedule()` creates **dose events** for today + 2 days.

**Name check against real medicines (`lib/verifyNames.ts`, `lib/brandRank.ts`).** Handwriting is the hardest part, so every name the AI read is checked against **~1.8 lakh real Indian brand names** (public MIT-licensed dataset, stored in Postgres table `med_brands`):
- **Found** (e.g. "Telvas-H") → green "✓ भारतीय दवा सूची में मिली — Telmisartan + Hydrochlorothiazide" (the composition also fills the generic name).
- **Only the first word matches** (e.g. "Pantaloc RAFT" → "Pantaloc") → amber "partly matches, check the full name"; it does **not** fill in the generic (we learned this when "Ace DEE" partly matched the brand "Ace" = paracetamol — a wrong identity; first-word matches now also need ≥ 5 letters).
- **Not found** → Postgres `pg_trgm` fetches 40 real brands with similar letters; our `ocrDistance()` re-ranks them treating typical misreads as cheap ("rn"→"m", "l"→"1"), so "Glycornet" → **Glycomet** first (plain trigram had ranked "GLYCOR" first). Then, **in the background** (the screen doesn't wait), one AI call shows the photo again with those 5 candidates per line and asks: *which one is actually written, or none?* Code accepts only a name **from our list** with confidence ≥ 0.7 — the AI can't invent a new name. It's shown as "AI ने दोबारा देखकर सुझाव दिया: X — [हाँ, यही है] [नहीं]"; the caregiver decides. On our real messy prescriptions the AI often said "none" — that is the honest answer, and the look-alike chips are still there to pick from.
- Why not a live web search? It needs a paid/limited search API, is slow per line, and web pages are noisy. A local list of real brands is free, instant, and checkable.

**Why does a human confirm every prescription?** Because a schedule is a medical decision. The AI saves typing; the human owns the decision.

### 4.3 Strip → expiry (`/caregiver/strip`, `/check`)
Two equal options:
- **Option A – photo.** `POST /api/strip/read` → Gemini with `STRIP_PROMPT` (copy text exactly; *"if any digit is unclear return null"*) → `lib/strip.ts → decideStrip()`:
  - AI failed / rate-limited / offline → **fallback**.
  - Not a medicine / blurry → "फोटो साफ़ नहीं है".
  - Several strips in one photo → "एक बार में एक ही पत्ती".
  - No expiry but MFG + "best before 24 months" → **compute** expiry (`expiryFromMfg`).
  - Date cut off → "तारीख वाला हिस्सा कट गया है? डिब्बे की फोटो लें या खुद डालें".
  - Parser says **ambiguous** (e.g. glued `0327`) or AI confidence < **0.8** or expiry before MFG → **fallback with the suggestion pre-filled**.
  - Otherwise: show the **crop of the expiry text** next to "हमने पढ़ा: EXP 03/2027 → मार्च 2027 के अंत तक" and buttons ✓ सही है / ✏️ बदलें.
- **Option B – manual** (`components/ExpiryInput.tsx`), works **offline**:
  - big month + year picker (default),
  - type (`03/27`, `MAR 2027`, `31/03/2027`…) parsed by the same `parseExpiry()` in the browser,
  - speak ("मार्च सत्ताईस") → on-device speech recognition → `parseSpokenDate()` → if that fails, Gemini → **always "क्या आपका मतलब मार्च 2027 है?"** before saving.
- Saving (`POST /api/strip`) records **where the date came from** (`expiry_source`: photo_ai / manual_picker / manual_typed / manual_voice) and the raw text, so the box can show "Source: read by AI from photo, confirmed by you".

**The expiry rules (`lib/expiry.ts`)**
- `03/2027` means "use until the **end** of March 2027" → `2027-03-31`. This is how month-only expiry is normally understood; we show it explicitly ("मार्च 2027 के अंत तक") instead of hiding it.
- `MM/YY` is the Indian convention; `YY/MM` is also checked. If both readings are plausible → ask the human.
- Sanity: year must be between (this year − 5) and (this year + 10). Example: `11/12` would be Nov 2012 or Dec 2011 → both impossible for a strip in use → rejected, not guessed.
- Status: **expired** if today > expiry; **soon** if ≤ 30 days; **ok** otherwise; **unknown** if no date — and unknown is **never** treated as OK. The expiry day itself is still valid ("आज आखिरी दिन").

### 4.4 Reminders (`lib/tick.ts`)
- `cron-job.org` calls `/api/cron/tick` **every minute** with our secret (accepted as an `x-cron-secret` header, a Bearer token, or `?secret=` in the URL — we added the URL form after the cron dashboard's header field kept getting mangled; the worst a leaked secret can do is trigger an idempotent tick early).
- `runTick()` for each family:
  1. Finds pending doses whose time has come (and not older than 3 h), then **claims** them with a conditional update (`set notified_at = now where notified_at is null`). Only rows we actually claimed get a reminder → two overlapping cron calls can't double-send.
  2. Sends **Web Push** and **WhatsApp** *independently* (`Promise.allSettled`) — if WhatsApp fails, push still goes, and vice versa.
  3. Finds pending doses older than the **missed window** (30 min; 1 min in demo fast mode) → claims them as `missed` → alerts every caregiver (push + WhatsApp). Misses older than 6 h are recorded silently so a server restart can't spam old alerts.
- Push payload text comes from **templates** (`lib/i18n.ts`), e.g. "सुबह 8 बजे: मेटफॉर्मिन 500 mg — 1 गोली, खाने के बाद".
- Tapping the notification opens `/parent/dose/<id>?speak=1` → the dose screen speaks the sentence via `speechSynthesis` (`hi-IN`). If the phone has no Hindi voice → big text + vibration. If autoplay is blocked → a pulsing "▶ सुनें" button.
- **If push is denied**, the parent screen polls `/api/today` every 60 s while open, and the caregiver dashboard shows "Notifications are off on Papa's phone".

### 4.5 Parent responds
- Buttons: **ले ली ✓** (huge, green), **बाद में** (snooze 15 min), **नहीं ली**.
- Voice: on-device speech recognition → `matchIntent()` (`lib/intent.ts`) with Hindi/Hinglish/English keyword lists ("ले ली", "haan le li bhai", "abhi nahi", "nahi li"…). Only if no keyword matches do we ask Gemini, and only a **confident "taken" (≥ 0.7)** counts. Anything else → "माफ़ कीजिए, समझ नहीं आया। ऊपर वाला हरा बटन दबाएँ।" — **we never assume taken**.
- The response applies to the **whole slot** (all medicines due at 8:00), because that is how people take pills: together.
- **Offline**: the response goes into the IndexedDB **outbox** (`postOrQueue`), the UI says "✓ सेव हो गया (इंटरनेट आने पर भेज देंगे)", and it is sent when the phone is back online (service worker Background Sync on Android, or the `online` event).

### 4.6 WhatsApp bot (`lib/waBot.ts`, `lib/whatsapp.ts`) — code complete, **not live**
> **Status (24 Dec, 12:15):** Meta would not let our new Facebook account create the business account that even the free test number needs ("Your Facebook account is too new"). We chose not to fake it and not to use unofficial WhatsApp-Web automation (breaks WhatsApp's terms, can get the number banned, needs an always-on server). The bot below is fully written and was tested with **simulated, signed Meta webhooks** (`scripts/wa-sim.mjs`: handshake, bad signature rejected, JOIN, "haan le li" → taken, "later" button → snooze, Meta retry de-duplicated). Activating it later = create the Meta app from an established account + set 5 env vars; no code changes.

- Meta's **free test number** can message up to **5 verified phones**. Each person links their number by sending `JOIN 123456 <id>` (a link in Settings pre-fills it).
- The webhook **verifies Meta's signature** (`X-Hub-Signature-256`, HMAC-SHA256 with the app secret), answers **200 immediately**, and does the work in the background with `after()` (Meta retries if we're slow; AI calls take seconds).
- Retries are **de-duplicated** by WhatsApp message id (unique column).
- **24-hour rule:** WhatsApp lets a business send free-form messages only within 24 h after the user last wrote. Inside the window we send the **strip photo** + an **interactive button message**; outside it we send a pre-approved **template** with quick-reply buttons. Every reply re-opens the window.
- Incoming: button tap → dose response; text "le li" / voice note → same intent logic as the app; **photo** → "check a strip" with the expiry answer, risk text and source; caregiver photo with caption "parcha" → prescription draft + link to confirm in the app (editing must happen in the app).
- Unknown numbers get join instructions only — never family data.

### 4.7 Expiry warnings (`lib/daily.ts`, `lib/risk.ts`, `data/riskTable.json`)
- Daily (Vercel cron) and right after a strip is saved: strips entering ≤ 30 days → caregiver alert; expired → caregiver alert + red banner on the parent's Today screen; a scheduled medicine whose strips are all expired/unknown → "नई पत्ती खरीदें".
- Alerts are written to the `alerts` table with a **dedupe key** (`expired:<strip id>`), so each fires once.
- The warning text is **not written by AI**. It is quoted from the **US FDA consumer page "Don't Be Tempted to Use Expired Medicines"** (public domain), with a Hindi translation a human must verify (`verified_by`). Categories without a source URL are never shown; the fallback is "हमें पक्का नहीं पता। कृपया फार्मासिस्ट या डॉक्टर से पूछें।"
- We looked for an official Indian consumer page (CDSCO, NHP) and couldn't find/read one on expired medicines — so we say that instead of inventing one.

### 4.7a Cut strips (chemist sold only a few tablets) — `lib/bill.ts`, `/api/bill/read`
Real problem raised by our own family: the chemist cuts a few tablets off a strip, and the part with "EXP" stays in the shop. Instead of guessing, the app gives four honest ways out:
1. **🧾 Chemist's bill.** Indian pharmacy bills usually print *Batch* and *Exp* columns. The AI reads each row (name, batch, expiry text — copied exactly, no names/phones/prices), our `parseExpiry()` decodes the date, and the user taps "यह वाली" on the matching row. The bill photo is **not stored** (it can contain the customer's name). Source saved as `bill`.
2. **🔗 Same batch.** The batch number (B.No) is usually printed several times along the foil, so even a cut piece shows it. A batch is one production run with one expiry date — so if another strip in the box has the same batch and a known date, we suggest it ("इसी बैच की दूसरी पत्ती…"). Batch text is normalised (`GX 24117` = `gx-24117`). Source `batch_match`. The human checks the name matches.
3. **📦 Box photo** (box usually has the full date).
4. **❓ Don't know.** Saved with `expiry_date = null` → status **unknown**, which is *never* treated as OK: the parent's card says "इस पत्ती की तारीख नहीं पता — परिवार से पूछें", the caregiver gets "no valid strip" if that's the only strip, and the box shows **"📅 एक्सपायरी तारीख डालें"** to add it later.

### 4.7b QR codes on packs (`lib/qr.ts`, `lib/client/qr.ts`)
- Many Indian medicine packs now carry a QR / 2D code. When a strip photo is taken, the phone tries to decode a QR **locally** with jsQR (no network, no AI; loaded only on the strip screens).
- `parseQrPayload()` understands three shapes: **GS1** (`(01)GTIN(17)YYMMDD(10)BATCH`, also the raw form with invisible separators; `DD=00` means end of month), a **URL** with `exp=`/`batch=` parameters, or **text** containing an "EXP" label. Anything else → nothing (never a guess).
- The QR date is shown as a separate source ("पैक के QR कोड में लिखा है…"). If it **matches** the AI's reading, we say so (two independent sources agree). If it **differs**, we show a red warning and don't offer the one-tap QR button — the human must look at the strip. Saved with `expiry_source = 'qr'`.

### 4.7c Weekly summary (`lib/weekly.ts`)
- Counts the last 7 IST days per **slot instance** (all pills at 8:00 on Tuesday = one dose), because that's how families think ("missed Tuesday night").
- Dashboard shows a 7×slots grid (✓ / ✗ / ½ / ·) and a template sentence; every Sunday the daily cron raises a `weekly_summary` alert (push) once (dedupe key `weekly:<date>`).
- The demo reset adds 6 days of synthetic history (two misses) so the grid isn't empty; demo panel has "Send weekly summary now".

### 4.8 Demo controls (`/demo`, `app/api/demo/*`)
- A judge can't wait until 8 PM. The demo family can run on a **virtual clock** (`families.virtual_now`). "Simulate 08:00" sets the clock and runs **the same `runTick()`** used by the real cron; "+31 min" moves the clock forward so the dose becomes **missed**; fast mode makes the missed window 1 minute; "Reset" restores the synthetic demo data.
- Protected by `DEMO_KEY` so random visitors can't spam it.

---

## 5. Why this choice and not something else

| Decision | We chose | Why | Why not the alternatives |
|---|---|---|---|
| Platform | **PWA** (web app) | A link works on any phone instantly — judges must open a live link; no Play Store review; installable; push + offline supported on Android Chrome | Native Android/Flutter: slower to build in 24 h, judges must install an APK. React Native/Expo: still an install for full features |
| Second channel | **WhatsApp** (built, not activated — see §4.6) | Many elderly users already use WhatsApp daily; voice notes and photos are natural there | SMS: costs money per message, no photos/buttons. IVR calls: paid (Twilio etc. forbidden by our free-only rule). Telegram: free, but far fewer elderly Indian users and doesn't count as "WhatsApp/SMS". Unofficial WhatsApp-Web libraries: break WhatsApp's terms |
| Framework | **Next.js (App Router, TypeScript)** | One codebase for UI + API, deploys free on Vercel, server-only code keeps keys safe | Separate React + Express/FastAPI: two deployments, more glue, CORS |
| Hosting | **Vercel Hobby** | Free, git-push deploys, Mumbai region (`bom1`) close to users and DB | Render/Railway free tiers sleep (cold starts of 30 s+ would kill a live demo) |
| Database | **Supabase (Postgres)** | Free, real SQL with constraints (unique keys make our scheduler idempotent), built-in file storage for photos | Firebase: NoSQL, harder to enforce uniqueness/joins. MongoDB Atlas: no file storage, weaker constraints |
| AI model | **Gemini 3.5 Flash-Lite** (free tier), **3.5 Flash** as automatic fallback | We tested every model our key could use on 24 Dec: 2.5 models are closed to new keys, 3.5 Flash often returned 503 "high demand" or took ~24 s, 3.8 Flash timed out; **3.5 Flash-Lite answered in ~1–4 s** and read our test prescription/strips correctly. Strong at images and Indian scripts, accepts audio, structured JSON output, free with no credit card | GPT-4o/Claude: paid APIs. Open models (Llama/Gemma vision, Whisper): need a GPU server we don't have for free. Sarvam/Bhashini: great for Indian speech, but we needed vision for photos |
| AI output | **JSON schema + zod validation** | The AI must fill a form; anything off-shape is rejected → fallback | Free-text answers would need fragile parsing and could smuggle in advice |
| AI temperature | **0** | Same photo → as close to the same reading as possible; we want transcription, not creativity | Higher temperature = more variation = less trust |
| Speech-to-text | **Browser Web Speech API (`hi-IN`)**, Gemini as fallback | Free, fast, on-device on Android Chrome, understands Hinglish reasonably | Whisper: needs a server/GPU. Paid STT APIs: violate free-only rule |
| Text-to-speech | **Browser `speechSynthesis`** | Free, offline, Google's Hindi voice ships with Android | Cloud TTS (Sarvam, Google): better voice but costs credits — planned only for WhatsApp voice notes (stretch) |
| Notifications | **Web Push (VAPID)** | W3C standard, free, no third-party account | Firebase Cloud Messaging: extra SDK/account; SMS: paid |
| Minute scheduler | **cron-job.org** (+ Vercel daily cron) | Free, every minute, sends our secret header | Vercel Hobby cron runs at most **once a day**. GitHub Actions cron: min 5 min and often delayed. Supabase pg_cron + pg_net: possible, but harder to debug in 24 h |
| Demo time | **Virtual clock per family** | Live demo never depends on the real time; runs the real code | Faking screenshots would score zero ("mock screens") |
| Login | **Random device token, hash stored** | No passwords for elderly users, no OTP cost, no personal data | Phone OTP: costs money and collects phone numbers. Email: elderly users rarely use it |
| Date handling | **IST strings `YYYY-MM-DD` + `lib/ist.ts`** | Avoids the classic bug where a UTC server thinks it's "yesterday" at 2 AM IST | Raw `Date` objects in mixed time zones |
| Schedule storage | **Pre-generated dose events (3 days, rolling)** | Easy to query "what's due now", easy to mark taken/missed, unique key makes regeneration safe | Computing on the fly each minute: harder to remember what was sent/answered |
| One response per **slot** | "ले ली" marks every medicine due at that time | Matches real behaviour; one tap for an elderly user | Per-pill confirmation: 4 taps every morning, more errors |
| Offline | **Hand-written service worker + IndexedDB outbox** | Small, we understand every line, no build plugins that might break with Next 16 | next-pwa / Serwist: extra moving parts; version compatibility risk under time pressure |
| Styling | **Tailwind + system fonts** | Tiny CSS, no font download (Devanagari renders natively on Android) | Component libraries (MUI etc.) add hundreds of KB of JS |
| Medicine names | **Fuse.js** over a 96-item sample catalogue | Tolerates AI typos, runs anywhere, no API | A drug database API: none free and reliable for Indian brands |
| Risk text | **Pre-written, sourced table** | Never invent medical facts; source is visible | Letting the AI explain risks: could hallucinate in Hindi |
| Not built on purpose | dose advice, drug interactions, diagnosis | We can't guarantee accuracy; wrong answers harm | — |
| Rendering | Cache Components **off** | Every screen is per-user data fetched by the client; prerendering a static shell adds complexity, no benefit | — |

### Measured on the live site (24 Dec)
- Prescription photo → 4 lines read: **~2 s**; strip photo → expiry: **~1.5–2 s** (Vercel Mumbai + Supabase Mumbai).
- Parent screen download: **192 KB** gzipped JS+CSS, 2 KB HTML; cached by the service worker after the first visit.
- Voice reply matched on-device by keywords in most cases: no AI call at all.

### Numbers we chose (and why)
- **0.75** confidence for prescription lines, **0.8** for expiry, **0.7** for voice intent: stricter where a mistake is worse (an expiry date error is silent; a wrong voice intent is caught by the missed-dose alert anyway). These are starting values, to be tuned with the eval set.
- **30 days** "expiring soon": enough time to buy a new strip in a small town.
- **30 min** missed window: long enough not to nag, short enough for the caregiver to call the same morning.
- **15 min** snooze.
- **3 h** reminder look-back and **6 h** alert look-back: no stale reminders after downtime.
- **≤ 1280 px, JPEG ~0.7, ≤ 300 KB** photos: readable for the AI, fast on 2G.
- **30 AI calls / family / hour**: protects the free Gemini quota from abuse.

---

## 5b. Look and feel (design choices)
- **Warm, calm palette** (`app/globals.css` tokens): cream background, white cards with soft depth, deep teal for trust, **saffron** only for "take now", green only for "taken", red only for "expired/missed". Colour always comes with a word or icon (never colour alone).
- **One job per screen for the parent:** the due dose is the first card; the green **"ले ली"** button is the biggest thing on screen (96 px tall); "बाद में" / "नहीं ली" / mic are secondary.
- **Real strip photo** on every dose card (placeholder = our logo, not a scary pill emoji).
- **Inline SVG icons** (`components/icons.tsx`) instead of an icon library — zero extra download; emoji only for warmth, never for meaning.
- **Elderly sizes:** body 18 px, dose names 30 px, buttons ≥ 56 px tall, line-height 1.5 (Devanagari matras need room).
- **Caregiver = overview:** stat tiles, one-line timeline rows, weekly grid, icon tiles — the caregiver scans; the parent acts.
- **Hydration-safe language/role:** values from `localStorage` are read through `useSyncExternalStore` hooks (`useLang`, `useRole`) so the server render and the first client render match — no React re-render of the whole page on cheap phones.

## 6. The database (`supabase/schema.sql`) table by table

| Table | One row = | Key columns |
|---|---|---|
| `families` | one household | `code` (6 digits), `is_demo`, `virtual_now`, `fast_mode` |
| `members` | a parent or caregiver | `role`, `display_name` (first name only), `language`, `whatsapp_number` (optional), `last_inbound_at` (24 h window), `slot_times` |
| `devices` | one logged-in phone | `token_hash` (SHA-256), `member_id` |
| `push_subscriptions` | a browser that allowed notifications | `endpoint`, `keys` |
| `prescriptions` | one uploaded prescription photo | `image_path`, `ai_output` (raw validated JSON), `status` |
| `medicines` | one medicine the parent takes | `slots[]`, `food_relation`, `as_needed`, `start_date`, `end_date`, `source`, `confirmed_by_caregiver`, `bbox` |
| `stock_items` | one physical strip/box | `expiry_date`, `expiry_raw_text`, `expiry_source`, `expiry_confidence`, `image_paths`, `thumb_path` |
| `dose_events` | one dose at one time | `scheduled_at`, `status` (pending/taken/missed/not_taken), `notified_at`, `snooze_until`, `response_source`; **unique (medicine_id, scheduled_at)** |
| `alerts` | one caregiver alert | `kind`, **unique (family_id, dedupe_key)** |
| `wa_messages` | one WhatsApp message in/out | **unique `wa_message_id`** (dedupe Meta retries), delivery `status` |
| `ai_logs` | one AI call | `kind`, `model`, `latency_ms`, `ok`, `confidence`, `error` — used for the eval, rate limiting and the latency numbers in the pitch |

Security: RLS on, no policies → the database is unreachable from browsers. Only our server uses the secret key. Photos are in a **private** bucket and shown via 1-hour signed URLs.

---

## 7. Edge cases we handle
Blurry/dark photo · not a prescription · multiple strips in one photo · date cut off · `MM/YY` vs `YY/MM` · MFG + shelf life only · expiry is today · expiry before MFG · several strips of the same medicine (use earliest-expiry first) · only expired strips left · SOS medicines (no reminders) · course ended · push denied · no Hindi TTS voice · no speech recognition (record audio → Gemini) · Gemini 429/down (manual everywhere) · offline (cached Today screen, outbox) · double cron call · Hindi prescription · "haan le li bhai" · WhatsApp window closed / template not approved · button tap for an already-answered dose · Meta retry · unknown WhatsApp number · voice note too long.

---

## 8. Real vs mocked (say this honestly)
- **Real:** AI prescription and strip reading, expiry parsing, schedules, Web Push reminders, Hindi voice in/out, missed-dose alerts, offline queue, per-minute cron.
- **Code complete but not live:** WhatsApp bot (Meta blocked our new Facebook account from creating a business account; tested only with simulated webhooks).
- **Sample/synthetic:** all prescriptions (hand-written by us with fake names), the medicine catalogue (`is_sample_data: true`), the demo family.
- **Limits:** WhatsApp not live (above); Web Push on iPhone needs the PWA installed; one parent per family; AI accuracy numbers come from our small eval set, not a clinical study.

---

## 9. How to run it locally
```bash
npm install
cp .env.example .env.local   # fill keys (see plan.md §3)
npm run migrate               # creates tables + private photos bucket
npm test                      # 140+ unit tests for the deterministic brain
npm run dev                   # http://localhost:3000
```
Demo: open `/demo-login?role=caregiver&key=<DEMO_KEY>` and `/demo?key=<DEMO_KEY>`.
