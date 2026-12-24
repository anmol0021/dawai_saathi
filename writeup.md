# Dawai Saathi (दवाई साथी) — Technical Write-up

> **An elderly parent living alone in a small town struggles to take the right medicine at the right time and cannot read the tiny, faded expiry dates on medicine strips, which risks their health and leaves their children worrying from far away.**

**Live:** https://dawai-saathi-eight.vercel.app · **Repo:** https://github.com/anmol0021/dawai_saathi
**Stack (all free tiers):** Next.js 16 (App Router, TypeScript) on Vercel Hobby (Mumbai `bom1`) · Supabase Postgres + private Storage (Mumbai) · Google Gemini 3.5 Flash-Lite (+ 3.5 Flash fallback) · Web Push (VAPID) · cron-job.org (every minute) + Vercel cron (daily) · browser Web Speech API + `speechSynthesis` · jsQR · Fuse.js · Tailwind CSS · Vitest.

This document describes **every function of the web app**: what the user sees, what happens underneath, which files do it, the exact numbers we chose, and why.

---

## Contents
0. [Motivation — why we built this](#0-motivation--why-we-built-this)
1. [Design principle: AI reads, code decides, humans confirm](#1-design-principle)
2. [Architecture](#2-architecture)
3. [Functions of the app](#3-functions-of-the-app)
   - 3.1 Onboarding, family, login without passwords
   - 3.2 Prescription → schedule
   - 3.3 Medicine-name verification (~1.8 lakh real brands)
   - 3.4 Adding a strip: photo (AI) or manual (picker / type / voice)
   - 3.5 QR codes on packs
   - 3.6 Cut strips: chemist bill, same-batch match, "date unknown"
   - 3.7 Medicine box
   - 3.8 Check a strip (quick check)
   - 3.9 Scheduler and reminders
   - 3.10 Parent "Today" / dose screen and responses
   - 3.11 Missed-dose alerts
   - 3.12 Expiry warnings and the sourced risk table
   - 3.13 Weekly summary
   - 3.14 Caregiver dashboard
   - 3.15 Settings, notifications card, logout
   - 3.16 Demo controls
   - 3.17 Languages and voice
   - 3.18 Offline, PWA and low-end phones
4. [The AI layer](#4-the-ai-layer)
5. [Data model](#5-data-model)
6. [API reference](#6-api-reference)
7. [All thresholds and numbers](#7-all-thresholds-and-numbers)
8. [Security and privacy](#8-security-and-privacy)
9. [Testing and evaluation](#9-testing-and-evaluation)
10. [What is real, what is sample, known limitations](#10-what-is-real-what-is-sample-known-limitations)

---

## 0. Motivation — why we built this

### The everyday reality
In many Indian families the children have moved to another city for work, and the parents stay back in the small town where they have always lived. The parents are often in their 60s or 70s and take several medicines every day — for blood pressure, sugar, thyroid, cholesterol, pain. The medicines arrive as a handwritten prescription, a few strips from the local chemist, and a set of instructions that the parent is expected to remember.

We saw this up close in our own family. The two real prescriptions we tested with are from home: handwritten, hard to read even for us, one photographed upside down, with medicines crossed out and Hindi words like "रोज" mixed in. The doctor's instructions were clear to the doctor — and to almost nobody else.

### Three small problems that add up to a big one
1. **Remembering.** Which medicine, how many, before or after food, morning or night — every single day. A missed dose of a blood-pressure tablet or a doubled dose of a sugar tablet is not a small thing, and the parent often isn't sure whether they already took it.
2. **Reading.** Expiry dates are printed tiny, embossed on shiny foil, in formats like `EXP 03/27`. Many elderly people cannot read them; many cannot read English at all. And very often the chemist cuts a few tablets off a strip, so the part with the date isn't even there.
3. **Not knowing.** The son or daughter far away has no idea whether today's doses were taken. They find out only when something has already gone wrong.

### Why existing tools don't help
- Pill-reminder apps are in English, need typing and setup, assume a confident smartphone user, and don't read prescriptions or expiry dates.
- General AI chatbots answer questions, but they don't remember a medicine box, don't remind anyone on their own, don't involve the family — and an elderly parent will never open one.
- And when AI gives a wrong answer in Hindi about a medicine, the people hurt are exactly the ones who can least double-check it.

### What we wanted to build
Something our own parents could use **without reading or typing**:
- the phone **rings** at medicine time and **speaks in Hindi**;
- it shows a **photo of the actual strip**, so the right medicine is recognised by sight;
- a single big **"ले ली"** button — or just *saying* "ले ली";
- the family is **told automatically** if a dose is missed or a strip has expired;
- the hard reading work (messy handwriting, faded foil, chemist bills) is done by AI — but **every decision is made by plain, tested code and confirmed by a person**, and the app says **"पक्का नहीं" (not sure)** instead of guessing.

### Why "honest AI" is the heart of it
A reminder app that confidently shows the wrong date or the wrong dose is worse than no app. So the whole design follows one rule: **AI reads, code decides, humans confirm.** Every answer shows where it came from — the cropped handwriting, the printed date it read, the real-medicine list it matched, or the FDA source for a warning. When the AI is unsure, the app asks. It never gives medical advice of its own.

### The goal
Peace of mind on both ends of the phone: the parent takes the right medicine at the right time from a strip that is still good, and the child far away knows it happened — using nothing more than a cheap Android phone, patchy internet and the language the parent already speaks.

---

## 1. Design principle

| Layer | Responsibility | Example |
|---|---|---|
| **AI (Gemini)** | *Reads and transcribes* only: handwriting, printed foil, bills, spoken replies. Returns a fixed JSON form with a confidence. | `"dose_pattern_raw": "1-0-1"`, `"expiry_raw": "EXP. 03/2027"` |
| **Deterministic code** | *Decides* everything: what a pattern means, which day a date is, expired or not, who to alert, which warning to show. Unit-tested, same input → same output. | `1-0-1` → morning + night; `03/2027` → 31 Mar 2027 |
| **Human** | *Confirms* anything that becomes a medical fact: every prescription line, every expiry date, any suggested name. | "कृपया जाँचें", "✓ सही है", "हाँ, यही है" |

Rules enforced in code: the AI never writes text shown to the parent (all sentences are templates in `lib/i18n.ts`); medical wording comes only from a sourced table; uncertain readings always go to a human; unknown dates are never treated as "OK".

---

## 2. Architecture

```
 Parent phone (PWA)                     Caregiver phone (PWA)
 Today screen · big strip photos        scan prescription · add strips · box
 Hindi TTS · "ले ली" · mic · offline     dashboard · weekly grid · demo panel
        │  HTTPS JSON + Bearer token          │
        ▼                                      ▼
 ┌──────────────── Next.js on Vercel (Mumbai) ────────────────┐
 │ app/api/*  (route handlers, server-only keys)              │
 │   AI wrapper: lib/gemini.ts ──► Gemini (JSON-schema output)│
 │   Deterministic brain: dosePattern · expiry · schedule ·   │
 │     strip · bill · qr · intent · risk · brandRank · tick   │
 │ /api/cron/tick  ◄── cron-job.org every minute              │
 │ /api/cron/daily ◄── Vercel cron 07:00 IST                  │
 └───────┬───────────────────────────────┬────────────────────┘
         ▼ service key (server only)      ▼ Web Push (VAPID)
 Supabase Postgres + private "photos"   browser push services → phones
```

Code map: `app/` pages and API routes · `components/` UI · `lib/` logic (`lib/client/*` runs in the browser) · `data/` static JSON · `supabase/schema.sql` · `scripts/` migrate/seed/eval/brand loader · `tests/` unit tests · `public/sw.js` service worker.

---

## 3. Functions of the app

### 3.1 Onboarding, family, login without passwords

**User sees:** language choice (हिंदी / English) → "who is using this phone?" → caregiver setup form, parent code entry, or "पहले से परिवार है? लॉग इन करें".

**How it works**
- **Create family** (`POST /api/family`): caregiver enters own first name, parent's first name and language, and three clock times (defaults सुबह 08:00, दोपहर 14:00, रात 21:00; शाम 18:00 is used only for 4-times-a-day medicines). Server creates a `families` row with a random **6-digit code** (246810 reserved for demo), a caregiver and a parent `members` row.
- **Device token:** server creates a random 24-byte token (base64url), stores only its **SHA-256 hash** in `devices`, returns the token; the phone keeps it in `localStorage` and sends `Authorization: Bearer <token>` on every call. `requireMember()` hashes and looks it up, and checks role per route.
- **Joining:** caregiver shares `https://<app>/join/<code>` through the phone's share sheet (or copies it). `FamilyLogin` shows the family's first names: the parent taps their own name; a caregiver taps "मैं Amit हूँ"; a new sibling joins as a new caregiver.
- **Log back in** (after logout / new phone): same screen — enter code → `POST /api/family/members` lists first names + roles → `POST /api/family/join` with `member_id` re-uses the same member (no duplicates, history kept). Demo family code is blocked here (use the README demo links).
- **Logout** (parent screen bottom, caregiver Settings): confirm dialog shows the family code → `POST /api/logout` deletes this device's token row and its push subscription, browser unsubscribes from push.

**Why:** elderly users can't manage passwords; SMS OTP costs money and collects phone numbers. A random device token is as strong as a long password; storing only its hash means a database leak can't be replayed. One `devices` row per phone lets several judges use the same demo member.

**Trade-off:** the family code is the shared secret — anyone holding it could already join, so picking an existing name grants nothing extra. Production would add a per-person PIN or OTP and rate-limit code lookups.

---

### 3.2 Prescription → schedule

**User sees:** "📷 पर्चे की फोटो लें" → spinner "पर्चा पढ़ रहे हैं…" (after 8 s: "नेटवर्क धीमा है — कोशिश जारी है…") → one card per medicine with the cropped handwriting, what was read, the AI confidence, flags and editable fields → "पक्का करें".

**Step by step**
1. **On the phone** (`lib/client/image.ts`): photo resized to ≤1280 px long edge, JPEG quality 0.7, re-compressed down to 0.4 until ≤300 KB (≈200 KB typical). Thumbnails 320 px, quality 0.6.
2. **Upload** `POST /api/prescription/parse` (caregiver only): server checks it's an image ≤4 MB, stores it privately at `photos/<family>/rx/<time>.jpg`, creates a `prescriptions` row with status `draft`, checks the AI quota.
3. **AI transcription** (`PRESCRIPTION_PROMPT`): for each medicine line Gemini returns `name_as_written, strength, form, quantity_per_dose, dose_pattern_raw, food_relation_raw, duration_raw, crossed_out, confidence, box_2d`. Instructions: copy exactly, never interpret or add doses, null if unreadable, report crossed-out lines, ignore letterhead/ads/vitals/advice, never include patient or doctor names. Raw result saved in `prescriptions.ai_output`.
4. **Deterministic interpretation** (`lib/prescription.ts`, `lib/dosePattern.ts`):
   - numeric patterns `1-0-1`, `1+0+1`, `1x0x1`, Devanagari `१-०-१`, 4-part `1-1-1-1`, fractions `½-0-½` → slots and quantity;
   - abbreviations/words → slots: OD/रोज/सुबह → morning (*flagged "choose time"*); BD/BID/दो बार → morning+night; TDS/TID/तीन बार → +afternoon; QID → +evening; HS/सोते समय → night; SOS/PRN/ज़रूरत → as-needed (no reminders);
   - food: AC/before food/खाने से पहले/खाली पेट → before; PC/after food/खाने के बाद → after; with food → with;
   - duration: `x 5 days`, `5 दिन`, `2 weeks`, `1 month`, clinical shorthand `5/7` (days), `1/52` (weeks), `1/12` (months); "continue/लगातार" → ongoing;
   - **repair:** if the AI put "1-0-1" in the quantity field, it is treated as the pattern and not as an amount;
   - the "Tab./Cap./Syp." prefix is dropped from the display name.
5. **Flags ("कृपया जाँचें")** with human-readable reasons: AI confidence < 0.75 · crossed out · pattern missing/unrecognised · once-daily (time not given) · different amount per time · name not found / partial / suggested. "Duration not written" is informational (treated as ongoing).
6. **Name verification** (section 3.3) — fast DB lookups (~0.5 s), then the background AI "second look".
7. **Confirmation screen:** each card shows the **crop of that line** (from `box_2d`, `CropImage` computes CSS background size/position), "लिखा है: 'Tab. Telvas - H' · रोज · AI 85%" (the AI's own confidence — explained in simple words below), the flags, verification status, and editable name / strength / amount / form / सुबह-दोपहर-शाम-रात toggles / food / days / SOS. Lines can be removed or added manually.
8. **"दवा कब से शुरू करें?" (when to start)** — one choice for the whole prescription, changeable per medicine: **अगली खुराक से** (default: from the next dose after now — earlier doses today are never created, so no false "missed" alerts), **आज रात से** (tonight's dose, then every day), **कल सुबह से** (tomorrow morning), or **दूसरा दिन चुनें** (a date up to 90 days ahead + the first dose). Every card previews its first dose — e.g. "पहली खुराक: आज रात 9 बजे" — computed with the same `resolveStart()` + `generateDoseEvents()` the server uses (`lib/schedule.ts`, `components/StartPicker.tsx`). Stored as `medicines.start_date` (course length counts from it) and `medicines.start_at` (no dose is scheduled before it).
9. **Confirm** `POST /api/medicines`: every non-SOS line must have ≥1 time; rows saved with `source = prescription_ai`, `confirmed_by_caregiver = true`, the chosen start, `end_date = start + days − 1` (a 5-day course starting on the 24th ends on the 28th); prescription → `confirmed`; schedule generated (3.9).

**Measured:** confirmation screen in ~3–6 s; real messy prescriptions (upside-down, crossed-out lines) produced flags on every uncertain line — nothing was scheduled from a guess.

---

#### What does "AI 80%" or "AI 85%" under a medicine mean? (in simple words)

Think of a person reading a doctor's messy handwriting aloud and adding, *"I'm about 85% sure I read this line right."* That is exactly what this number is.

- When the AI reads each line of the prescription, we ask it to also say **how sure it is that it read the whole line correctly**: the name, the dose pattern (like 1-0-1), the food instruction and the number of days.
- It answers with a number between 0 and 1 (for example 0.85). We show it as a percentage: **"AI 85%"**.
- It is **one score for the whole line**, not just for the name.

**What the app does with it**

| AI's confidence | What happens |
|---|---|
| **Below 75%** | The line gets the yellow **"कृपया जाँचें"** (please check) badge with the reason **"AI को पक्का नहीं"** (AI is not sure). |
| **75% or more** | The line *can* pass without a flag, **but only if everything else is also fine**: the name is found in the list of real medicines, the dose pattern is understood, and the line is not crossed out. |

**Why we never trust this number alone**

- It is the AI's **own guess about itself**, not a measured accuracy. AI models are often over-confident, especially on messy handwriting.
- Real example from our own testing: the AI read "Ace DEE" and said **80%**, but no medicine called "Ace DEE" exists. The closest real one is **"Acedee SP"**. The confidence looked fine; the name check caught the problem.
- That is why every line goes through **three separate checks**: the AI's confidence, our dose-pattern rules, and the real-medicine list. And finally **a person confirms** before anything is scheduled.

**Not the same as the AI's suggestion.** When a name is not found, the AI takes a second look and may suggest a real name ("क्या यह Glycomet है?"). That suggestion has its own confidence, which is not shown: we only display a suggestion if the AI is at least **70%** sure **and** the name is one of the real medicines we offered it.

---

### 3.3 Medicine-name verification (~1.8 lakh real brands)

**Source data:** the public **Indian Medicine Dataset** (github.com/junioralive/Indian-Medicine-Dataset, **MIT licence**): 2,53,973 products. `scripts/build-brands.py` collapses products to brands (words before the first number or form word: "Glycomet 500 Tablet SR" → "Glycomet") → **1,79,937 brands**, each with its most common composition and an "active" flag. `scripts/load-brands.ts` loads them into Postgres table `med_brands` with a `pg_trgm` GIN index and the function `match_brands(q, lim)`.

**Per prescription line** (`lib/verifyNames.ts → checkName`)
1. Clean the name (drop Tab/Cap/Syp, strengths, bare numbers, CR/SR/MD/DS…), make a key: lowercase letters+digits (`"Telvas - H"` → `telvash`).
2. **Exact match** on the full key (≥3 chars), else on the first word if it is distinctive (≥5 chars).
   - Full match → green **"✓ भारतीय दवा सूची में मिली: Telvas H — Telmisartan + Hydrochlorothiazide"**; composition fills the generic name; the 98-item sample catalogue then supplies the Hindi name (टेल्मिसार्टन).
   - First-word match only (e.g. "Pantaloc RAFT" → Pantaloc) → amber **"आंशिक मेल — पूरा नाम जाँचें"**; it **never** fills in the generic. (Found when "Ace DEE" partly matched the brand "Ace" = paracetamol.)
3. **Not found → look-alike candidates:**
   - `pg_trgm` returns brands with trigram similarity **≥ 0.3** (`%` operator default), up to **40**, ordered by similarity, active first, shorter first;
   - `rankCandidates()` re-ranks with `ocrDistance()` — an edit distance where common handwriting/OCR confusions are cheap (0.5 instead of 1): `rn↔m`, `cl↔d`, `vv↔w`, `l↔1↔i`, `o↔0`, `n↔m↔h`, `s↔5`, `z↔2`, `g↔9/q`, `b↔6`, `t↔f`, `u↔v`, `a↔o↔e`, `c↔e`;
   - keep candidates whose distance ÷ longer length **≤ 0.5**, sort by distance → active brand → similarity, keep the **top 5**. ("Glycornet" → Glycomet first; plain trigram had ranked "GLYCOR" first.)
4. **AI second look (background):** `POST /api/prescription/{id}/recheck` downloads the stored photo and asks Gemini (`NAME_RECHECK_PROMPT`, minimal thinking) for each unverified line: *"which of these 5 real names is actually written here, or none?"* Code accepts only a name **from the offered list** with confidence **≥ 0.7** → shown as **"AI ने दोबारा देखकर सुझाव दिया: X — [हाँ, यही है] [नहीं]"**. Otherwise the look-alike chips are shown ("पर्चे से मिलता हो तभी चुनें").
5. Nothing is replaced automatically — two brands one letter apart can be different drugs.

**Results on real prescriptions:** verified Telvas H, Rabzo L ("Rabzol"), Deriphyllin M, Pantaloc; for illegible names the AI honestly answered "none" and look-alikes (e.g. Acedee SP for "Ace DEE") were offered.

---

### 3.4 Adding a strip: photo (AI) or manual

**User sees:** three cards — 📷 *फोटो से पढ़ें* (AI reads the expiry), 🎤 *खुद डालें* (pick, type or speak — works offline), 📄 *पत्ती कटी है? दुकान का बिल*.

**Option A — photo** (`POST /api/strip/read`, `lib/strip.ts → decideStrip`)
1. 1–2 photos (front for name, back for date) + thumbnail; tip: "पत्ती का वह हिस्सा दिखाएँ जहाँ EXP लिखा है". Caregiver photos are stored (`save=1`); quick checks are not.
2. Gemini (`STRIP_PROMPT`) returns `readable, multiple_items, name_read, strength, form, batch, expiry_raw, mfg_raw, shelf_life_raw, expiry_confidence, name_confidence, expiry_box_2d, date_area_cut_off` — copying characters exactly; *"if any digit is unclear return expiry_raw = null"*; never computing expiry.
3. Code decides, in order: AI failed → fallback · not readable → "फोटो साफ़ नहीं है" · several packs → "एक बार में एक ही पत्ती" · no expiry but MFG + shelf life → compute · no date & cut off → "तारीख वाला हिस्सा कट गया है…" · parser ambiguous → fallback with suggestion · confidence < **0.8** → fallback with suggestion · expiry not after MFG → fallback.
4. **Success screen:** crop of the expiry text, status chip, sentence ("यह दवा मार्च 2027 के अंत तक ठीक है।", spoken), "हमने पढ़ा: EXP. 03/2027 → मार्च 2027 के अंत तक", name (+Hindi), sourced risk text when relevant → "✓ सही है" / "✏️ बदलें".
5. **Every failure has a way forward** — the manual screen opens pre-filled with the photo still visible. After 8 s a "देर हो रही है — खुद डालें" escape appears.

**Expiry parser** (`lib/expiry.ts → parseExpiry`, pure, 50+ tests): strips labels (EXP, EXP., Expiry, Use before, Best before, BB, समाप्ति, एक्सपायरी); converts Devanagari digits and Hindi month names; tries, most specific first: `YYYY-MM-DD` · `DD/MM/YYYY|YY` · `15 MAR 2027` / `MAR 2027` / `MAR-27` / `MAR'27` / `MAR27` / `मार्च 2027` · `YYYY-MM` · `MM/YYYY` · `MM/YY` (checks both MM/YY and YY/MM; both plausible → ambiguous) · glued `0327` (accepted but marked ambiguous). **Month-only dates mean "until the last day of that month"** (`03/2027` → 2027-03-31) — always shown explicitly as "मार्च 2027 के अंत तक". Sanity: year within today −5 … +10 years (so `11/12` is rejected rather than guessed). **MFG + shelf life:** MFG month + N months − 1 → end of that month (MFG 04/2025 + 24 months → 03/2027).

**Option B — manual** (`components/ExpiryInput.tsx`, works offline)
- **Pick:** month + year selectors (year: this year −2 … +6), month-only by default.
- **Type:** `03/27`, `MAR 2027`, `31/03/2027`… parsed in the browser by the same `parseExpiry()`; ambiguous → warning; always "क्या आपका मतलब मार्च 2027 है?" before saving.
- **Speak:** on-device speech recognition (`hi-IN`) → local `parseSpokenDate()` (Hindi number words इक्कीस…छत्तीस, "दो हज़ार सत्ताईस", Hinglish "teen sattaais", English "march twenty seven", "zero three twenty seven") → if that fails, Gemini date normalisation → always confirmed by the user.

**Saving** (`POST /api/strip`): stores `expiry_date` (normalised), `expiry_raw_text`, **`expiry_source`** (`photo_ai` / `manual_picker` / `manual_typed` / `manual_voice` / `qr` / `bill` / `batch_match`, or null = unknown), confidence, crop box, batch, photo paths; optional link to a scheduled medicine (auto-suggested by name). If offline, the JSON entry is queued and synced later. Expiry alerts are evaluated immediately.

---

### 3.5 QR codes on packs
`lib/client/qr.ts`, `lib/qr.ts`

- When a strip photo is taken, the phone tries **jsQR** locally (no network, no AI; loaded only on strip screens): whole photo, then a zoomed centre crop (60%), both colour polarities.
- `parseQrPayload()` understands **GS1** (`(01)GTIN(17)YYMMDD(10)BATCH`, also the raw form with `]d2` prefix and invisible separators; `DD = 00` = end of month), **URLs** with `exp=/expiry=/ed=` and `batch=/bno=/lot=` parameters, and **free text** with an "EXP"/"B.No" label. Unknown formats → nothing.
- Shown as a separate source ("🔳 पैक के QR कोड में लिखा है: …"). **Agrees** with the AI → "✓ मेल खाता है"; **differs** → red warning, no one-tap button, the human must look. Saved with `expiry_source = qr`.

---

### 3.6 Cut strips (chemist sold a few tablets; the EXP print is missing)

The app never guesses; four honest ways out:
1. **📄 Chemist's bill** (`POST /api/bill/read`, `lib/bill.ts`): Indian pharmacy bills usually print *Batch* and *Exp* per item. Gemini (`BILL_PROMPT`) returns `document_type` and rows (`name, batch, expiry_raw, quantity, confidence`) — never names, phone numbers, GSTIN or prices. Code parses each expiry, sets status, matches the generic, flags rows with confidence < **0.8** or unreadable/ambiguous dates. The user taps "यह वाली" on the right row (`expiry_source = bill`). **The bill photo is not stored.** If the photo is actually a prescription or a strip, the app says so and offers the right screen.
2. **🔗 Same-batch match:** the batch number (B.No) is printed repeatedly along the foil, so a cut piece usually shows it. One batch has one expiry, so if another strip in the box has the same batch (normalised: spaces/dashes/case ignored, ≥3 chars) and a known date, the app suggests it, showing the other strip's name so the human can check (`expiry_source = batch_match`).
3. **📦 Box photo** — boxes carry the full date.
4. **❓ "पता नहीं"** — saved with no date → status **unknown**, never shown as OK; the parent's card says "इस पत्ती की तारीख नहीं पता — परिवार से पूछें"; the box shows "📅 एक्सपायरी तारीख डालें" to add it later (`PATCH /api/strip/{id}`).

---

### 3.7 Medicine box
`app/caregiver/box/page.tsx`, `GET /api/box`

- One card per scheduled medicine: name (+Hindi), times, food, end date, source ("डॉक्टर के पर्चे से (आपने पक्का किया)" with a link to the original prescription photo, or "हाथ से जोड़ी"), "Stop" (deactivates and deletes future pending doses).
- Each strip: thumbnail, status chip (🟢 OK > 30 days · 🟡 ≤ 30 days · 🔴 expired · ⚪ unknown), EXP date and days left, **source of the date** with the raw text, sourced risk text if expired, "remove strip".
- **"⭐ पहले यह इस्तेमाल करें"** when several strips of one medicine exist: the earliest-expiring non-expired strip (also used as the parent's reminder photo).
- "No valid strip left — buy a new strip" when all strips of a scheduled medicine are expired/unknown.
- Unlinked strips with a suggested link to a scheduled medicine (by generic name).

---

### 3.8 Check a strip (quick check)
`/check`, same pipeline as 3.4 with nothing stored for the parent. The result is shown big and **spoken in Hindi** ("यह दवा मार्च 2027 तक ठीक है।" / "यह दवा एक्सपायर हो चुकी है। इसे न लें।" / "तारीख साफ़ नहीं दिखी। दुकानदार से पूछें या खुद पढ़ें।"). A caregiver can add the checked strip to the box in one tap. Use case: the parent at the chemist, before buying.

---

### 3.9 Scheduler and reminders
`lib/schedule.ts`, `lib/doses.ts`, `lib/tick.ts`, `lib/notify.ts`, `lib/push.ts`, `public/sw.js`

- **Dose events:** `ensureSchedule()` turns active, non-SOS medicines × their slots × **3 days** (today + 2) into `dose_events` rows at the parent's clock times, converted from IST (UTC+05:30) to exact instants. Unique `(medicine_id, scheduled_at)` makes regeneration idempotent; the daily cron extends the window; changing slot times deletes future un-notified pending doses and regenerates.
- **Tick** (`/api/cron/tick`, every minute from cron-job.org; secret accepted as header, Bearer or `?secret=`): for each family on real time —
  1. **Due reminders:** pending, un-notified doses whose time (or snooze time) has come and are ≤ **3 h** old are *claimed* with a conditional update (`set notified_at = now where notified_at is null`). Only rows actually claimed get a reminder, so overlapping cron calls never double-send.
  2. **Reminder:** one Web Push per slot (all medicines due at 8:00 together): title "दवा का समय 💊", body from templates ("सुबह 8 बजे: मेटफॉर्मिन 500 mg — 1 गोली, खाने के बाद"), TTL 1 h, urgency high, URL `/parent/dose/<id>`. Dead subscriptions (404/410) are deleted.
  3. **Missed:** pending doses past the missed window (**30 min**, **1 min** in demo fast mode) are claimed as `missed`; caregivers are alerted only if the miss is ≤ **6 h** old (no alert storms after downtime).
- **Service worker** shows the notification (vibrate, require interaction) and on tap opens the dose screen with `?speak=1`.
- If push is denied, the parent screen polls `/api/today` every 60 s while open, and the caregiver dashboard says "Reminders off".

---

### 3.10 Parent "Today" / dose screen and responses
`components/ParentToday.tsx`, `GET /api/today`, `POST /api/dose/{id}/respond`

**Screen:** teal greeting band ("नमस्ते 🙏 / रामेश्वर जी", date in Hindi) → **the dose due now first**: saffron rail and pulsing "अभी लें", per medicine the real strip photo, Hindi name with strength, chips "1 गोली" / "खाने के बाद", tag "डॉक्टर के पर्चे से" or "परिवार ने डाला", expiry state of that strip → **✓ ले ली** (96 px tall, biggest element), ⏰ बाद में, ✗ नहीं ली, 🎤 बोलकर बताएँ → expired-strip banners with sourced text → 📷 पत्ती जाँचें → today's other doses → expiring-soon notes → notifications card → "इस फ़ोन से लॉग आउट".

**Speaking:** when a slot becomes due (or opened from a notification) the phone vibrates and speaks a template sentence with `speechSynthesis` (`hi-IN`, rate 0.9): "रामेश्वर जी, सुबह की दवा का समय हो गया है। मेटफॉर्मिन 500 mg, 1 गोली, खाने के बाद। … दवा लेने के बाद हरा बटन दबाएँ।" If autoplay is blocked, a pulsing "🔊 सुनें" appears; if there is no Hindi voice, the phone vibrates and the big text remains.

**Responses:**
- A response applies to the **whole slot** (all medicines due at that time) — one tap for the elderly user.
- **बाद में** = snooze 15 min (re-notified later). **नहीं ली** = recorded and the caregiver is told. A late "ले ली" after a miss is still accepted.
- **Voice:** on-device recognition → `matchIntent()` (Hindi/Hinglish/English keyword lists, checked in order "अभी नहीं" → not-taken → later → taken, with word boundaries so "ha" doesn't match "what") → only if no keyword matches, Gemini classifies; **only "taken" with confidence ≥ 0.7 counts**; anything else → "माफ़ कीजिए, समझ नहीं आया। ऊपर वाला हरा बटन दबाएँ।" — never assumes taken. Without speech recognition, a 4-second clip is recorded and sent to Gemini.
- **Offline:** responses go into an IndexedDB outbox ("✓ सेव हो गया (इंटरनेट आने पर भेज देंगे)") and are sent by Background Sync (Android) or on the `online` event.

---

### 3.11 Missed-dose alerts
When the tick claims a dose as missed (3.9), `raiseAlert()` writes an `alerts` row with dedupe key `missed:<scheduled_at>` (each miss alerts once) and every caregiver gets a push: "⚠️ रामेश्वर ने रात 9 बजे की दवा (मेटफॉर्मिन 500, एटोरवास्टेटिन 10) अभी तक नहीं ली है।" A parent's explicit "नहीं ली" is reported to caregivers immediately (alert kind `not_taken`, once per dose time). Alerts are listed on the dashboard with time.

---

### 3.12 Expiry warnings and the sourced risk table
`lib/daily.ts`, `lib/risk.ts`, `data/riskTable.json`

- **When:** daily cron (07:00 IST) and immediately after a strip is saved or dated.
- **Statuses:** expired if today > expiry; "soon" if ≤ **30 days** left; the expiry day itself is still valid ("आज आखिरी दिन"); unknown is never OK.
- **Alerts (once each):** `soon:<strip>` → "मेटफॉर्मिन की पत्ती 12 दिन में एक्सपायर होगी। नई ले आइए।"; `expired:<strip>` → caregiver push + red banner on the parent's screen; `nostrip:<medicine>` when all strips are expired/unknown → "नई पत्ती खरीदें".
- **Risk text is never AI-written:** quoted from the **US FDA** consumer page "Don't Be Tempted to Use Expired Medicines" (public domain), Hindi translation verified by a team member (`verified_by`), two categories: *antibiotic* (sub-potent antibiotics can fail and cause resistance) and *general*. Categories without a source URL are never shown; fallback: "हमें पक्का नहीं पता। कृपया फार्मासिस्ट या डॉक्टर से पूछें।" Every warning ends with "दवा बदलने से पहले डॉक्टर/फार्मासिस्ट से पूछें।" and shows the source link. (No official Indian consumer page on expired medicines could be found to cite — stated in the README.)

---

### 3.13 Weekly summary
`lib/weekly.ts`

- Last 7 IST days counted **per slot instance** (all pills at 8:00 on Tuesday = one dose), because families think in "missed Tuesday night".
- Cell status: ✓ all taken · ½ some taken · ✗ missed/not taken · · upcoming (excluded from totals).
- Template sentence: "इस हफ्ते रामेश्वर जी ने 10/12 खुराक लीं। 2 छूटीं: शनि सुबह, सोम रात।" — dashboard card with a 7-column grid, and every **Sunday** the daily cron sends it as a push (dedupe `weekly:<date>`).

---

### 3.14 Caregiver dashboard
`app/caregiver/page.tsx`, `GET /api/caregiver/dashboard`

Demo banner (if demo) → "connect parent's phone" card with the family code and "📤 लिंक भेजें" (Web Share API; otherwise copies the link) → two tiles: **7-day adherence %** with a bar (green ≥ 90%, amber ≥ 70%, red below) and **parent's phone** (reminders on/off) → today's doses as compact rows (coloured rail, time, medicines, status) → weekly grid → four tiles (scan prescription, add strip, check strip, medicine box) → alerts list → notifications card. Bottom navigation: होम · पर्चा · पत्ती · डिब्बा · सेटिंग. Refreshes every 30 s.

---

### 3.15 Settings, notifications card, logout
- **Settings:** parent's four clock times (saving regenerates future doses), family code and join link, privacy note, logout.
- **Notifications card** (`components/PushCard.tsx`, both roles): states — *ask* ("याद दिलाना चालू करें") · *on* (green bar + "टेस्ट भेजें" → `POST /api/push/test`) · *blocked* (Hindi steps: 🔒 → Permissions → Notifications → Allow; or app icon → App info → Notifications) · *error* (message + detail) · *unsupported* (iPhone: add to Home Screen first). The service-worker wait is bounded (8 s) so it never hangs silently. On every load the subscription is re-attached to the logged-in member (a phone used for both roles belongs to whoever logged in last). Each subscription stores the site address it was made on; subscribing on the current site removes that member's subscriptions from older addresses (otherwise an old deployment's service worker shows every reminder twice).

---

### 3.16 Demo controls
`/demo?key=…`, `POST /api/demo/simulate`, `POST /api/demo/reset`, `POST /api/demo/login`

- The demo family (code 246810, synthetic data) can run on a **virtual clock** (`families.virtual_now`). "08:00 / 14:00 / 21:00" set the clock to that time today, make that slot fresh again and run **the same `runTick()`** as the real cron; "+31 min" / "+2 min" advance; "Fast mode" makes the missed window 1 min; "Real time" returns to the real clock; "📊 Send weekly summary now"; "↺ Reset" restores the data.
- **Seed:** parent रामेश्वर (hi), caregiver Amit (en); Metformin 500 1-0-1 after food, Amlodipine 5 1-0-0, Atorvastatin 10 at night, Paracetamol 650 SOS; strips OK (+8 months), expiring in 12 days, expired last month; 6 days of synthetic history with two misses.
- Protected by `DEMO_KEY`; judges use the README test links.

---

### 3.17 Languages and voice
- **Hindi and English** everywhere (UI, reminders, spoken sentences, alerts); Hinglish accepted in all voice/text input. All sentences are templates in `lib/i18n.ts` (`t(lang, key, vars)`), never generated by the AI. Tamil/Bengali/Marathi were not shipped without a native speaker to check them.
- **Speech in:** browser Web Speech API (`hi-IN`/`en-IN`, on-device on Android Chrome); fallback: 4-second recording → Gemini.
- **Speech out:** `speechSynthesis`, picks a `hi-IN` voice (or any `hi*`), slightly slower rate; no Hindi voice → vibration + large text.
- Language/role are read from `localStorage` through `useSyncExternalStore` hooks (`useLang`, `useRole`) so the server render and first client render match (no hydration rebuild on cheap phones).

---

### 3.18 Offline, PWA and low-end phones
- **Installable PWA:** `app/manifest.ts`, icons generated by a dependency-free PNG writer.
- **Service worker** (`public/sw.js`, hand-written): app pages network-first with cached fallback; static assets cache-first; `/api/today`, `/api/box`, `/api/me` network-first with last good copy offline; push handling; Background Sync of the outbox.
- **Outbox** (`lib/client/outbox.ts`): IndexedDB store of queued POSTs (dose responses, manual strip entries); flushed in order, server rejections (4xx) dropped, network failures retried later.
- **Weight:** system fonts (Devanagari renders natively), Tailwind, inline SVG icons (no icon library), photos compressed on-device, lazy-loaded thumbnails. Measured: parent screen **≈198 KB** gzipped JS+CSS, 2 KB HTML; cached after first visit.
- **Elderly UI:** base font 18 px, dose names 30 px, primary buttons ≥ 56 px (the "ले ली" button 96 px), icons always with words, one main action per screen, colour never the only signal, line-height 1.5 for Devanagari.

---

## 4. The AI layer
`lib/gemini.ts → callGemini()`, prompts in `lib/prompts.ts`, schemas in `lib/schemas.ts`

| Call | Prompt | Thinking level | Output schema |
|---|---|---|---|
| Prescription | `PRESCRIPTION_PROMPT` | LOW | `PrescriptionResult` |
| Strip / box | `STRIP_PROMPT` | LOW | `StripResult` |
| Chemist bill | `BILL_PROMPT` | LOW | `BillResult` |
| Name second look | `NAME_RECHECK_PROMPT` | MINIMAL | `NameRecheck` |
| Voice intent (fallback) | `VOICE_INTENT_PROMPT` | MINIMAL | `VoiceIntent` |
| Spoken date (fallback) | `SPOKEN_DATE_PROMPT` | MINIMAL | `SpokenDate` |

- **Model choice by measurement (24 Dec):** 2.5 models closed to new keys; 3.5 Flash often 503 "high demand" or ~24 s; 3.8 Flash timed out; **3.5 Flash-Lite answered in ~1–4 s** and read test images correctly → primary, 3.5 Flash as fallback. Both set by env (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`).
- **Every call:** temperature 0 · JSON output constrained by a JSON schema generated from the zod schema · zod validation of the reply (one retry if malformed) · 20 s timeout per attempt · attempts: primary → primary after 1 s → fallback model (on 429/5xx/timeout) · retries without a thinking setting if a model rejects it · **never throws** (callers always get `{ok, data, error, latency_ms, model}` and fall back to manual) · logged to `ai_logs` (kind, model, latency, ok, confidence, error).
- **Quota:** 30 AI calls/hour per family (300 for the shared demo family), counted from `ai_logs`; above it every flow falls back to manual.
- **Data:** only synthetic or redacted images are used in testing — free-tier data may be used by Google.

---

## 5. Data model
`supabase/schema.sql` (idempotent; RLS enabled on every table with **no policies**, so browser keys can read nothing; only `service_role` is granted access)

| Table | One row = | Key columns / constraints |
|---|---|---|
| `families` | a household | `code` (unique, 6 digits), `is_demo`, `virtual_now`, `fast_mode` |
| `members` | parent or caregiver | `role`, `display_name` (first name only), `language`, `slot_times` (jsonb) |
| `devices` | a logged-in phone | `token_hash` (PK, SHA-256), `member_id` |
| `push_subscriptions` | a browser that allowed notifications | `endpoint` (unique), `keys` |
| `prescriptions` | an uploaded prescription | `image_path`, `ai_output` (validated JSON), `status` draft/confirmed |
| `medicines` | a medicine the parent takes | `slots[]`, `food_relation`, `as_needed`, `start_date`, `start_at`, `end_date`, `source`, `confirmed_by_caregiver`, `bbox`, `active` |
| `stock_items` | a physical strip/box | `expiry_date`, `expiry_raw_text`, `expiry_source` (check constraint), `expiry_confidence`, `batch`, `image_paths`, `thumb_path` |
| `dose_events` | one dose at one time | `scheduled_at`, `snooze_until`, `status`, `notified_at`, `responded_at`, `response_source`; **unique (medicine_id, scheduled_at)** |
| `alerts` | one caregiver alert | `kind`, `payload`; **unique (family_id, dedupe_key)** |
| `ai_logs` | one AI call | `kind`, `model`, `latency_ms`, `ok`, `confidence`, `error` |
| `med_brands` | one real Indian brand | `key` (PK), `display`, `composition`, `active`; GIN trigram index; function `match_brands(q, lim)` |

Storage: private bucket `photos`, paths scoped `<family-id>/rx|strip|demo/...`, served via 1-hour signed URLs; the server rejects paths outside the caller's family.

---

## 6. API reference

| Method & path | Purpose | Auth |
|---|---|---|
| `POST /api/family` | create family + caregiver + parent → code, token | — |
| `POST /api/family/members` | first names + roles for a code (re-login) | family code |
| `POST /api/family/join` | log in as parent / existing caregiver / new caregiver | family code |
| `GET /api/me` | me, family, members, push status | token |
| `PATCH /api/member/settings` | slot times, language, name | token (caregiver for others) |
| `POST /api/logout` | delete device token + push subscription | token |
| `POST /api/push/subscribe` · `POST /api/push/test` | save subscription · send a test | token |
| `POST /api/prescription/parse` | photo → AI read → interpretation → name lookup | caregiver |
| `GET /api/prescription/{id}` | reload a draft | caregiver |
| `POST /api/prescription/{id}/recheck` | AI second look at unknown names | caregiver |
| `POST /api/medicines` · `DELETE /api/medicines/{id}` | confirm medicines + schedule · stop a medicine | caregiver |
| `POST /api/strip/read` | strip photo(s) → decision (+ batch match) | token |
| `POST /api/strip` · `PATCH/DELETE /api/strip/{id}` | save strip (JSON or multipart) · link/date/remove | token · caregiver |
| `POST /api/bill/read` | chemist bill → per-item batch + expiry | token |
| `POST /api/voice/understand` | dose intent / spoken date (fallback) | token |
| `GET /api/today` | parent's slots, speech sentence, banners | token |
| `POST /api/dose/{id}/respond` | taken / later / not_taken for the slot | token |
| `GET /api/box` · `GET /api/caregiver/dashboard` | medicine box · dashboard + weekly | token · caregiver |
| `POST/GET /api/cron/tick` · `GET /api/cron/daily` | per-minute scheduler · daily job | `CRON_SECRET` |
| `POST /api/demo/login` · `/simulate` · `/reset` | demo controls | `DEMO_KEY` |

All handlers are wrapped by `handle()`: known errors become JSON with a status code; unexpected errors return `server_error` without internals. Bodies are validated with zod.

---

## 7. All thresholds and numbers

| What | Value | Why |
|---|---|---|
| Prescription line flagged if AI confidence below | **0.75** | handwriting is hard; flag generously |
| Strip expiry accepted only if confidence ≥ | **0.80** | a wrong date is silent and dangerous |
| Bill row needs a check if confidence below | **0.80** | same reason |
| Voice "taken" counted only if confidence ≥ | **0.70** | a wrong intent is caught by the missed alert anyway |
| Name second-look suggestion shown if confidence ≥ | **0.70** | only from offered real names |
| Brand exact match: full key / first-word key | **≥ 3 / ≥ 5 characters** | short first words ("Ace") are not distinctive |
| Trigram candidate fetch | similarity **≥ 0.3**, up to **40** | pg_trgm default; generous recall before re-ranking |
| Candidate kept if OCR-aware distance ÷ longer length | **≤ 0.5** | beyond that it isn't a plausible misreading |
| Candidates shown | **top 5** | fits a phone screen; easier choice for AI and human |
| Cheap (handwriting) substitutions | cost **0.5** (others 1) | "rn"↔"m", "l"↔"1", "o"↔"0"… |
| Sample-catalogue fuzzy match | score **≤ 0.25**, ≥ 4 letters, same first letter | "Glycornet" 0.18 accepted, "Uroxomy" 0.29 rejected |
| Expiring soon | **≤ 30 days** | time to buy a strip in a small town |
| Expiry plausible range | **today −5 … +10 years** | rejects impossible readings like 11/12 |
| Missed window | **30 min** (demo fast mode **1 min**) | not nagging, but same-morning action |
| Snooze | **15 min** | |
| Reminder look-back / alert look-back | **3 h / 6 h** | no stale reminders or alert storms after downtime |
| Schedule horizon | **3 days** (today + 2), extended daily | |
| Medicine start | next dose (default) / tonight / tomorrow / a date ≤ **90 days** ahead | doses never fall before the chosen start |
| Photo upload | **≤ 1280 px, JPEG 0.7, ≤ 300 KB** (server limit 4 MB) | readable for AI, fast on 2G |
| Thumbnail | **320 px, JPEG 0.6** | |
| AI timeout / attempts | **20 s**; primary → primary (+1 s) → fallback | |
| AI quota | **30/hour/family**, demo **300** | protect the free tier |
| Signed photo URLs | **1 hour** | |
| Slow-network escape | after **8 s** | "खुद डालें" |
| Parent screen polling / caregiver refresh | **60 s / 30 s** | |
| Push TTL | **1 hour**, urgency high | |
| Default times | 08:00 / 14:00 / 18:00 / 21:00 IST | |

---

## 8. Security and privacy
- No passwords, no OTPs, no Aadhaar, bank details or phone numbers; first names only.
- Device tokens stored as SHA-256 hashes; logout deletes the device row and push subscription.
- All database access server-side with the secret key; RLS on with no policies; the anon/authenticated roles have no grants.
- Every query is scoped to the caller's `family_id`; uploaded paths are checked against the family folder.
- Photos in a private bucket, 1-hour signed URLs. Prescription and caregiver strip photos are kept (they are the evidence shown back to the user and the parent's recognition photo); quick-check and bill photos are not stored. *Known gap:* stored files are not yet deleted when a medicine/strip/family is removed.
- Cron and demo endpoints require secrets (timing-safe comparison).
- Images are processed by Google Gemini (free tier may use data for product improvement) → only synthetic or redacted real prescriptions were used; real test photos are git-ignored.

---

## 9. Testing and evaluation
- **179 unit tests** (Vitest) on the deterministic brain: dose patterns (numeric, abbreviations, Hindi, Devanagari digits, fractions, field mix-ups), expiry formats (MM/YY, MON-YY, DD/MM/YYYY, glued digits, Hindi months, leap years, sanity range, ambiguity), MFG + shelf life, spoken dates, schedule and IST conversion, voice keywords, QR payloads (GS1/URL/text), bill processing, brand ranking (OCR distance), sample-catalogue matching.
- **End-to-end smoke test** (`scripts/smoke.mjs`, 17 checks) against the live site: prescription read, three strips (clear / cut / expired), voice intents, spoken date, simulate 08:00 → reminder → taken, 21:00 + 31 min → missed alert, dashboard, box, create + join a family.
- **Eval script** (`npm run eval`) for labelled test images (`test-assets/expected.json`) — field accuracy and latency.
- **Real prescriptions** (two, family; names/vitals blacked out before sending to the AI): very messy, one upside-down, crossed-out lines — every uncertain line flagged, crossed-out lines detected, real brands verified (Telvas H, Rabzo L, Deriphyllin M); bugs found and fixed from these (letterhead read as medicine, loose name matching, partial-match identity).
- **Visual checks** with a headless Chrome at phone size; React hydration error found and fixed; no console errors.
- **Measured latency (live):** prescription ≈ 2–6 s to the confirmation screen (+ 3–4 s background second look); strip ≈ 1.5–4 s.

---

## 10. What is real, what is sample, known limitations
- **Real:** AI reading of prescriptions, strips and bills; name verification against ~1.8 lakh brands; expiry parsing; schedules; Web Push reminders (verified on a real Android phone); Hindi voice in/out; missed-dose and expiry alerts; weekly summary; QR decoding; offline queue; per-minute scheduler.
- **Sample / synthetic:** test prescriptions and images, the demo family and its history, the 98-medicine Hindi-name catalogue (`is_sample_data: true`).
- **Third-party data:** brand list from the MIT-licensed Indian Medicine Dataset (a community snapshot, not an official registry); risk text from the US FDA (public domain).
- **Limitations:** Web Push on iPhone needs the PWA installed to the Home Screen; one parent per family; a phone's browser holds one login at a time; AI accuracy numbers come from small test sets, not a clinical study; the brand list may miss new brands; stored photos are not yet cleaned up on deletion; Hindi + English only.
- **Deliberately not built (safety):** dose recommendations or changes, drug-interaction checks, diagnosis or symptom advice.
