# Dawai Saathi — Viva / Q&A preparation

> Short, honest answers. If a judge asks something not here, use the same pattern: **what we do → why → what we deliberately don't do**.
> Details and diagrams: `eli5.md`. File paths are given so you can open the code live.

---

## A. Problem & user

**1. Who exactly is your user?**
Two people. The **parent**: 60–80, small town, Hindi-speaking, may not read well, cheap Android, patchy data — they only listen and tap. The **caregiver**: son/daughter in another city, comfortable with a smartphone — does the one-time setup and gets alerts.

**2. What is the problem in one sentence?**
"An elderly parent living alone in a small town struggles to take the right medicine at the right time and cannot read the tiny, faded expiry dates on medicine strips, which risks their health and leaves their children worrying from far away."

**3. Why does it matter?**
Older people often take several medicines a day. Missed or doubled doses and expired strips are common and silent. The child far away has no visibility. Expiry dates are tiny, embossed on foil and in formats like `03/27`, hard even for young eyes.

**4. Did you talk to real users?**
Be honest: say what you actually did (e.g. "based on our own grandparents / family"). Don't claim surveys you didn't do.

**5. Why not just use ChatGPT?**
(1) It doesn't remember a medicine box and schedule over weeks. (2) It never speaks first — reminders must arrive on their own. (3) It doesn't involve a second person (missed-dose alert to the child). (4) We're grounded: doses only from the prescription, risk text only from a sourced table, uncertain readings confirmed by a human. (5) The parent would never open ChatGPT — no typing, Hindi voice, strip photos.

**6. Why not a pill-reminder app from the Play Store?**
They're English, text-heavy, need typing, don't read expiry dates, don't read prescriptions, and rarely alert a family member. Ours is Hindi-first, voice-first, photo-first and works on WhatsApp.

**7. Why both a PWA and WhatsApp? / Is WhatsApp working?**
The plan was both: WhatsApp is where elderly users already are, the PWA gives rich screens, offline and push. **Honest status: the WhatsApp bot is code-complete but not live.** Meta refused to let our new Facebook account create the business account the free test number needs. We tested the bot with simulated, signed webhooks (`scripts/wa-sim.mjs`) and say so in the README instead of faking it. The hackathon needs one of voice / WhatsApp-SMS / offline / low-end — we deliver voice, offline and a light app. WhatsApp is still used for *sharing* the join link (phone share sheet, free).

---

## B. Product & demo

**8. Walk me through the core flow.**
Caregiver: scan prescription → confirm → add strips (photo or manual) → done. Parent: phone rings at 8:00 (Web Push) → sees strip photo + hears Hindi → taps "ले ली" or says it → caregiver dashboard turns green. If no response in 30 min → caregiver gets a push alert and it shows on the dashboard.

**9. How can judges test it without waiting for 8 AM?**
Demo controls (`/demo`): "Simulate 08:00", "+31 min", fast mode, reset. They run the **same scheduler code** (`runTick` in `lib/tick.ts`) on a per-family virtual clock (`families.virtual_now`). Real families use real time via the per-minute cron.

**10. What happens if the parent says "haan le li bhai"?**
`matchIntent()` in `lib/intent.ts` matches "le li" → taken. No AI call needed. If no keyword matches, Gemini classifies; only `taken` with confidence ≥ 0.7 counts; otherwise "समझ नहीं आया, हरा बटन दबाएँ". We never assume taken.

**11. Why does one "ले ली" mark all medicines in that slot?**
That's how people take pills — together at 8 AM. One tap is easier for elderly users. (If needed, per-medicine marking is a small change.)

**11b. A parent only has morning and night medicines — what goes in the afternoon time?**
Nothing special. The slot times only define *when* "morning/afternoon/night" is for this parent. Doses are generated only for the slots each medicine uses (`generateDoseEvents` in `lib/schedule.ts`), so no afternoon medicine means no afternoon reminder. The default 14:00 just stays unused until a medicine needs it.

**12. What if the parent takes the dose late, after it's marked missed?**
Tapping "ले ली" still works; `respondToSlot` accepts `taken` for a `missed` dose and records the real response time.

**13. What does the parent see if the strip is expired?**
A red banner on Today and on the dose card: "यह पत्ती एक्सपायर हो चुकी है — इसे न लें। नई पत्ती से लें।", plus the FDA-sourced risk text, the source link, and "डॉक्टर/फार्मासिस्ट से पूछें". The caregiver gets an alert.

**14. Can the parent check a strip at the chemist?**
Yes, "पत्ती जाँचें" on the PWA (the WhatsApp version is built but not live). The answer is spoken: "यह दवा मार्च 2027 तक ठीक है।"

---

**14a. Chemists often sell a cut piece of a strip without the expiry. What then?**
We never guess. Four ways: (1) photo of the **chemist's bill** — Indian pharmacy bills usually print batch and expiry per item; AI reads the rows, our parser decodes the dates, the user picks the row (bill photo not stored); (2) **same-batch match** — the batch number repeats along the foil and one batch has one expiry, so if another strip of that batch is in the box we suggest its date for confirmation; (3) box photo; (4) "don't know" → saved as *unknown*, never shown as OK, with an "add date later" button. Tested end to end on synthetic images.

**14a2. Can't two different medicines share a batch number?**
In theory, across manufacturers. That's why it's only a *suggestion* showing the other strip's name ("same batch as GLYCOMET 500") — the human confirms the names match.

**14b. Do you read the QR codes on medicine packs?**
Yes, on the phone with jsQR — no AI, no network. We parse GS1 `(17)` expiry and `(10)` batch, URLs with `exp=`/`batch=`, or "EXP" text (`lib/qr.ts`, 9 unit tests). The QR is a *second, independent source*: if it agrees with the AI's reading we say so; if not, we warn and make the human look. Not every strip has a QR yet, so it's a bonus, never required.

**14c. What does the weekly summary show and why per "slot"?**
Last 7 days, one box per medicine time (all pills at 8:00 count as one), plus a template sentence like "10/12 खुराक लीं। 2 छूटीं: शनि सुबह, सोम रात।" Families think in "missed Tuesday night", not per pill. Sent every Sunday as an alert too.

## C. AI — how it's used

**15. Where exactly is AI used?**
Four places, all "reading/understanding": (1) prescription photo → medicine lines (Gemini vision), (2) strip/box photo → printed name, batch, expiry text (vision), (3) voice reply → intent (fallback only), (4) spoken date → month/year (fallback only). Every decision afterwards is deterministic code.

**16. Which model and why?**
Gemini 3.5 Flash-Lite on the free tier, with 3.5 Flash as an automatic fallback. We chose by measurement on day 1: older 2.5 models were closed to new keys, 3.5 Flash often answered 503 "high demand" or took ~24 s, and Flash-Lite answered in 1–4 s and read our test images correctly. It reads images and Indian scripts, accepts audio (WhatsApp voice notes), and supports JSON-schema output. Paid APIs break our free-only constraint; open models need a GPU server. Model ids are env vars (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`).

**17. How do you stop the AI from hallucinating?**
(1) The prompt says copy exactly, return null if unsure, never compute or guess. (2) `temperature: 0`. (3) JSON schema output + zod validation; off-shape → retry once → manual fallback. (4) Confidence thresholds (0.75 prescription line, 0.8 expiry, 0.7 voice). (5) A human confirms every prescription and every strip. (6) The AI's free text is **never** shown to the parent; only structured fields through our templates. (7) Medical wording comes from a sourced table, not the AI.

**18. Isn't the AI's "confidence" itself unreliable?**
Yes, self-reported confidence isn't perfectly calibrated — so it's only one of several gates. Our parser also checks plausibility (month 1–12, year within −5/+10 years, expiry after MFG, ambiguous formats), and a human always confirms. The eval set tells us how often low-confidence readings were actually wrong.

**19. Show me the prompt.**
`lib/prompts.ts`. Key lines: "Copy characters exactly. Do not convert or reformat dates. Do not guess missing digits; if any digit is unclear return expiry_raw = null. Do not compute whether it is expired."

**20. Why ask the AI for the raw text instead of the date?**
So our tested parser makes the interpretation (end-of-month rule, MM/YY vs YY/MM, sanity checks) the same way every time, and we can show the user exactly what was read ("हमने पढ़ा: EXP 03/2027") — that's the source of the answer.

**21. What is the bounding box for?**
Gemini returns `[ymin, xmin, ymax, xmax]` (0–1000) for each prescription line and for the expiry text. We crop that region on screen (`CropImage` in `components/ui.tsx`) so the human sees the evidence next to the reading.

**22. How do you handle handwriting in Hindi or mixed script?**
The prompt explicitly says the prescription may be Hindi, English or mixed, rotated or blurry, and `dosePattern.ts` understands Hindi phrases ("दिन में दो बार", "सोते समय", "खाने के बाद") and Devanagari digits (`१-०-१`).

**23. What about latency?**
Every AI call is logged to `ai_logs` with `latency_ms`. Photos are compressed to ~200 KB on the phone first. The UI shows "पढ़ रहे हैं…" and after 8 s offers "खुद डालें" (enter yourself). Timeout is 20 s. (Quote the measured average from the eval in the README.)

**23a. Did you test on real prescriptions?**
Yes — two real family prescriptions (names and vitals blacked out before sending to the AI; the photos are never committed to the public repo). Both were very messy, one upside-down, one with lines crossed out with an X. Results: the AI read them in 3–9 s; it flagged the crossed-out lines (we added a `crossed_out` field after seeing this), and our code sent almost every line to the caregiver with a specific reason ("dose pattern not found", "name not in list", "AI not sure"). Nothing was silently scheduled with a guessed dose. It also caught two of our bugs: the AI listed a pharma ad printed on the notepad as a medicine (fixed in the prompt), and loose fuzzy matching mapped an unknown name to the wrong generic (fixed: exact brand match first, strict fuzzy cut-off, tests).

**23a2. How do you know a medicine name the AI read is real?**
We check it against ~1.8 lakh real Indian brands (public MIT-licensed dataset in Postgres). Found → green ✓ with the composition. Not found → `pg_trgm` fetches similar real names, an OCR-aware edit distance re-ranks them ("Glycornet" → Glycomet), and a second AI call re-reads that line's handwriting to choose one of *those* names or none. Only a name from our list can be suggested, and the caregiver must tap to accept. On real prescriptions it verified Telvas-H, Rabzo L, Deriphyllin M; for unreadable names it honestly said "none" and showed look-alikes.

**23a3. Couldn't the closest real name be a different drug?**
Yes — that's exactly why it's never applied automatically. Two brands can differ by one letter and be different medicines. We show the suggestion with its composition, the cropped handwriting, and require a human tap; partial (first-word) matches never fill in the generic. We found and fixed a case where "Ace DEE" partly matched "Ace" (paracetamol).

**23b. Why a "Lite" model for medical reading — isn't that risky?**
Accuracy comes from the system, not the model size: the AI only transcribes, our parser checks plausibility, thresholds send doubtful readings to a human, and a human confirms every save. We picked the model that is fast and *available* (a model that returns 503 during the demo is worse than a smaller one). If Flash-Lite fails or is busy, the call falls back to 3.5 Flash automatically. The eval numbers are what decide, not the name.

**24. What about cost if this scaled?**
Today it's ₹0 (free tiers). At scale, the expensive part is vision calls, which only happen when adding a prescription or strip — a few per month per family, not per dose. Reminders and parsing are plain code. Voice intent uses on-device keyword matching first, so most replies cost nothing. Check current Gemini pricing before quoting a number.

**25. What if Gemini is down or rate-limited?**
`callGemini` backs off (1 s, 3 s) and then returns an error instead of throwing. Every AI path has a manual path: confirm/type medicines, pick/type/speak dates, buttons for replies. Reminders don't use AI at all.

**26. Why not run OCR (Tesseract) instead of an LLM?**
Expiry text is embossed on shiny foil, curved, low contrast, and prescriptions are handwritten. Classic OCR does poorly there and doesn't know which text is the expiry vs batch vs MRP. A vision LLM reads and labels fields in one step. We still keep the *interpretation* in our own code.

**27. How did you evaluate accuracy?**
`scripts/eval.ts` runs our synthetic prescriptions and strip photos against hand-labelled `expected.json` and prints field accuracy and average latency. (Quote the numbers from the README. Be clear it's a small, synthetic set.)

---

## D. Honest AI & safety

**28. How do you show where an answer comes from?**
Prescription lines show the cropped line from the photo. Strip dates show the cropped expiry text and "हमने पढ़ा: …". Doses carry "डॉक्टर के पर्चे से" or "परिवार ने डाला". The box shows each strip's source (AI from photo / picked / typed / spoken). Risk messages show the source title and link (US FDA).

**29. When does the app say "I'm not sure"?**
Low confidence, ambiguous date, unreadable photo, unknown expiry ("तारीख नहीं पता" — never treated as OK), unclear voice ("समझ नहीं आया"), no sourced risk entry ("हमें पक्का नहीं पता। कृपया फार्मासिस्ट या डॉक्टर से पूछें।").

**30. Why don't you check drug interactions or suggest doses?**
Deliberate safety decision. We can't guarantee accuracy, and a wrong answer in Hindi harms people who can't verify it. We only remind what the doctor wrote and what the family confirmed.

**31. Where does the expiry risk text come from?**
`data/riskTable.json`, quoted from the US FDA consumer page "Don't Be Tempted to Use Expired Medicines" (public domain): "Expired medical products can be less effective or risky due to a change in chemical composition or a decrease in strength… If your medicine has expired, do not use it." Hindi is our translation, verified by a team member (`verified_by`). Entries without a source URL are never shown.

**32. Why a US source for India?**
We looked for an official Indian consumer page on expired medicines (CDSCO consumer section, NHP) and couldn't find one we could read and cite. The chemistry of expiry is the same. We say this in the README rather than invent a source. If a CDSCO page is found, it's one JSON entry to add.

**33. Is "end of month" correct for MM/YYYY expiry?**
It's the common interpretation for month-only expiry dates, and we show it explicitly ("मार्च 2027 के अंत तक") so the user can see our assumption, instead of silently picking a day.

**34. What about medicines that must be refrigerated, like insulin?**
We don't have a sourced, verified category for them yet, so they fall back to the general FDA text plus "ask your pharmacist". We'd rather say less than say something unverified.

**35. What data do you store? Any Aadhaar/OTP/bank?**
No. First names, medicine names, strip photos, dose times, and optionally a WhatsApp number (demo: only our own team phones). All test prescriptions are synthetic. Free-tier Gemini data may be used by Google to improve products, which is another reason we only use synthetic data.

---

## E. Architecture & engineering

**36. Draw the architecture.**
PWA (Next.js) + WhatsApp → Next.js API routes on Vercel → Gemini for reading; deterministic modules for deciding; Supabase Postgres + private storage; cron-job.org every minute → `/api/cron/tick`; Vercel daily cron → `/api/cron/daily`; Web Push to phones. (Diagram in `eli5.md` §3.)

**37. Why Next.js?**
One TypeScript codebase for frontend and backend, server-only code keeps API keys off the phone, free hosting on Vercel with git-push deploys.

**38. Why Supabase over Firebase?**
Real Postgres constraints. `unique(medicine_id, scheduled_at)` makes schedule generation idempotent; `unique(wa_message_id)` de-duplicates WhatsApp retries; `unique(family_id, dedupe_key)` ensures each alert fires once. Plus free file storage for photos.

**39. How does the scheduler work?**
`ensureSchedule()` turns confirmed medicines × slot times × 3 days into `dose_events` (upsert, ignore duplicates). Every minute `runTick()` (a) claims due, un-notified doses and sends reminders, (b) claims overdue pending doses as missed and alerts caregivers. The daily cron extends the 3-day window.

**40. What does "claims" mean? Why is it idempotent?**
We update with a condition — `set notified_at=now where id in (…) and notified_at is null` — and only act on rows the database says we actually changed. If two cron calls overlap, the second gets zero rows back and sends nothing.

**41. Why cron-job.org and not Vercel cron?**
Vercel Hobby cron runs at most once per day — fine for the daily expiry scan, useless for per-minute reminders. cron-job.org is free and calls every minute with our secret header. GitHub Actions cron is at least 5-minute and often delayed.

**42. What if the cron is down?**
Reminders for doses up to 3 h old are still sent when it recovers; misses older than 6 h are recorded silently (no alert flood). The parent app also polls `/api/today` every minute while open and shows what's due. Demo controls don't depend on cron.

**43. Why pre-generate dose events instead of computing on the fly?**
We need memory: was this dose notified? answered? missed? alerted? A row per dose stores that state and makes the dashboard and adherence % trivial.

**44. How do you handle time zones?**
Everything is IST (UTC+5:30, no DST). Calendar dates are `YYYY-MM-DD` strings; `istToInstant()` converts "2026-12-24 + 08:00 IST" to the exact UTC instant. Unit tests cover 08:00 IST = 02:30 UTC and late-night UTC = next day IST.

**45. How is the WhatsApp webhook secured?**
We verify `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with the app secret) with a timing-safe compare, reject otherwise, answer 200 immediately and process in `after()`. Meta retries are de-duplicated by message id. Unknown numbers get only join instructions.

**46. What's the 24-hour window?**
WhatsApp only allows free-form business messages within 24 h of the user's last message. Inside it we send strip photo + interactive buttons; outside it we send a pre-approved utility template with quick-reply buttons whose payload carries the dose id. Each reply re-opens the window.

**47. Why isn't WhatsApp live?**
Meta blocks new Facebook accounts from creating a business account ("Your Facebook account is too new"), and even the free test number needs one. We had 24 hours and no older account. Activating later needs no code change — create the Meta app from an established account and set 5 env vars. Even then, the free test number reaches only 5 verified phones; production needs a verified business number and paid templates.

**47b. How do you know the bot works if it isn't live?**
`scripts/wa-sim.mjs` sends signed fake Meta webhooks to a local server: webhook handshake, wrong signature → 401, `JOIN` links the number, "haan le li" marks the doses taken, the "later" button snoozes 15 min, and a Meta retry with the same message id is stored once. What is *not* tested: real delivery, template approval, media download from Meta.

**48. How does authentication work?**
No passwords. Random 24-byte token per device in localStorage; server stores SHA-256 hash in `devices`; every API call sends `Authorization: Bearer`. Roles (parent/caregiver) are checked per route (`requireMember(req, "caregiver")`). Every query is filtered by the member's `family_id`.

**48b. No passwords — how does someone log back in after logging out or on a new phone?**
With the 6-digit family code: start screen → "पहले से परिवार है? लॉग इन करें" → code → tap your own name. Logout shows the code before confirming. Trade-off we accept: the code is the family's shared secret — anyone holding it could already join the family, so letting them pick an existing name grants nothing extra. Production would add a per-member PIN or a WhatsApp/SMS OTP for caregivers, and rate-limit code lookups.

**48c. What does logout actually do?**
Deletes this device's token hash and its push subscription on the server and unsubscribes the browser — so no reminders reach a logged-out phone (verified: the old token returns 401 afterwards).

**49. Isn't localStorage token theft a risk?**
Same risk class as any session cookie on a shared phone. Mitigations: tokens are random and can be revoked by deleting the device row; no sensitive personal data is stored; production would add expiry/rotation and an httpOnly cookie.

**50. How do you protect the free AI quota?**
Per-family rate limit: max 30 AI calls per hour (counted from `ai_logs`). Demo endpoints need `DEMO_KEY`. Cron needs `CRON_SECRET`.

**51. How are photos stored?**
Private Supabase bucket; paths are scoped to `family_id/…`; the server checks that paths belong to the caller's family; the app gets 1-hour signed URLs. Images are compressed to ≤ 300 KB and thumbnails ~30 KB on the phone before upload.

**52. Why is the parent-facing text never AI-generated?**
Templates in `lib/i18n.ts` with placeholders (`{name}`, `{slot}`, `{time}`) — predictable, reviewed, translatable, and impossible to inject advice into.

---

## F. Built for Bharat: language, voice, low-end phones, offline

**53. Which languages?**
Hindi and English fully (UI, reminders, voice, WhatsApp). Hinglish input is accepted everywhere. We did not ship Tamil/Bengali/Marathi without a native speaker to check them — bad translations would break our own honest-AI promise.

**54. How does voice work on a cheap phone?**
Speech recognition: the browser's Web Speech API with `hi-IN` (on Android Chrome it uses Google's on-device/OS recogniser — free). Speech output: `speechSynthesis` with the phone's Hindi voice. If no Hindi voice → large text + vibration. If recognition is unavailable → record 4 s and let Gemini understand it.

**55. How does it work offline?**
Service worker (`public/sw.js`) caches the app shell and the last `/api/today` response, so the Today screen opens offline. Dose responses and manual strip entries go into an IndexedDB outbox and are sent when back online (Background Sync on Android, or the `online` event). Manual expiry entry (picker/typed) is pure client-side code.

**56. How light is it?**
Measured on the live site: the parent screen is 192 KB gzipped JS+CSS and 2 KB HTML, cached by the service worker after the first visit. System fonts (no web-font download; Devanagari renders natively), Tailwind CSS, no chart or UI libraries on parent screens, photos compressed on device, lazy-loaded thumbnails. Target: usable on Chrome DevTools Slow 3G with 4× CPU throttle.

**57. Elderly-friendly UI decisions?**
Base font 18 px, primary buttons 28–36 px text, touch targets ≥ 56 px, one primary action per screen, icons + words (never icon only), high contrast, no swipe-only gestures, Hindi first, the actual strip photo instead of a medicine name to read.

**58. Does it work on iPhone?**
The PWA works; Web Push on iOS only works if the PWA is installed to the home screen (Apple's rule). WhatsApp reminders work regardless.

---

## G. Data & testing

**59. How did you test?**
140+ unit tests (Vitest) for the deterministic brain: dose patterns (`1-0-1`, BD, TDS, HS, SOS, Hindi, Devanagari digits), expiry formats (MM/YY, MON YYYY, DD/MM/YYYY, glued digits, Hindi months, leap years, sanity limits), schedules, IST conversion, voice keywords. Plus the AI eval script on synthetic photos and manual end-to-end tests on real phones.

**60. What test data did you use?**
Synthetic prescriptions hand-written by us with fake names (one Hindi, one messy, one rotated), and photos of household medicine strips (no personal info). The medicine catalogue is a sample list of common Indian medicines, flagged `is_sample_data`.

**61. Where's the seed / demo data?**
`lib/seed.ts`: family code 246810, parent रामेश्वर, caregiver Amit; Metformin 1-0-1 after food, Amlodipine 1-0-0, Atorvastatin HS, Paracetamol SOS; one strip OK (+8 months), one expiring in 12 days, one expired last month.

---

## H. Hackathon rules

**62. Was all code written in the 24 hours?**
Yes. The spec (planning document) was written before; all code commits start after 10:00 AM on 24 Dec — see the commit history.

**63. Did you use AI coding tools?**
Yes, allowed by the rules (Claude Code). We understand and can explain every file — ask us about any function.

**64. What is real and what is mocked?**
Real: AI reading, schedule, push, voice, missed alerts, offline queue, per-minute cron. Built but not live: WhatsApp bot (Meta account restriction). Synthetic: prescriptions, catalogue, demo family. Not built on purpose: dose advice, interactions, diagnosis.

---

## I. Scale, business, future

**65. How would this scale to a million families?**
The per-minute tick becomes a queue (e.g. Postgres `SKIP LOCKED` or a job queue) partitioned by family; dose events indexed by `(status, scheduled_at)` already; push/WhatsApp sends are independent and retryable; AI calls happen only at setup, not per dose.

**66. How would you make money / sustain it?**
Options: free for families with a paid caregiver tier (multiple parents, weekly reports), partnerships with pharmacies/Jan Aushadhi Kendras for refill reminders, or NGO/government health programmes (ASHA workers). Production WhatsApp needs a verified business number and per-message template fees.

**67. What's next?**
Native-speaker-verified Tamil/Bengali/Marathi; Sarvam Hindi voice notes on WhatsApp; QR codes on strips (they increasingly carry batch/expiry); weekly adherence summary; refill reminders from strip count; more sourced risk categories (insulin, eye drops) from official Indian guidance.

---

## J. Tough / adversarial questions

**68. "The AI misread my expiry date. Someone could take an expired pill."**
That's exactly why the AI never decides: below 0.8 confidence, or any ambiguity, we fall back to manual; the human sees the cropped text and confirms before saving; unknown dates are never "OK". The remaining risk is a human confirming a wrong reading — we show the crop to make that hard.

**69. "What if the parent taps 'ले ली' without taking it?"**
We can't verify swallowing — no app can without a device. We make the honest state visible to the caregiver and keep the history.

**70. "Isn't 0.8 an arbitrary threshold?"**
It's a starting point; `ai_logs` + the eval set tell us how accuracy varies with confidence, and we tune it. It's in one constant (`EXPIRY_CONFIDENCE_MIN` in `lib/strip.ts`).

**71. "So your WhatsApp feature is fake?"**
It's not shown as working anywhere — the README says plainly it's code-complete but not activated, and why. We didn't use unofficial WhatsApp-Web automation because it breaks WhatsApp's terms and can get a number banned. Everything we *demo* is live.

**72. "Web Speech API sends audio to Google, doesn't it?"**
On Chrome it can use Google's speech service. We only send short replies like "ले ली", not medical records; and the keyword match happens on the device.

**73. "Why should I trust your Hindi translation of the FDA text?"**
It's marked as a translation, a team member verified it (`verified_by`), and the original English with the link is one tap away.

**74. "What if two parents live in the family?"**
Current version supports one parent per family (stated in README). It's a data-model extension: `dose_events` would carry `member_id`.

**75. "Does the free Supabase project pause?"**
Free projects pause after ~7 days of low activity; the per-minute cron keeps it active through judging.

---

## K. Explain this code (be ready to open the file)

| Ask | File / function | One-line answer |
|---|---|---|
| Dose pattern parsing | `lib/dosePattern.ts → parseDosePattern` | Regex for numeric patterns (3/4 parts, fractions, Devanagari digits), then an ordered rule table for abbreviations/Hindi; flags anything unrecognised |
| Expiry parsing | `lib/expiry.ts → parseExpiry` | Strip labels, then try formats from most to least specific; month-only → end of month; sanity range; ambiguity flag |
| MFG + shelf life | `lib/expiry.ts → expiryFromMfg` | MFG month + N months − 1 → end of that month (MFG 04/2025 + 24 → 03/2027) |
| Decision after strip read | `lib/strip.ts → decideStrip` | Ordered gates → either a confident result with status/risk/speech, or a fallback reason |
| Scheduler | `lib/tick.ts → runTick` | Claim due → remind; claim overdue → missed → alert (deduped) |
| AI wrapper | `lib/gemini.ts → callGemini` | Schema output, zod validation, retries, timeout, logging, never throws |
| Voice intent | `lib/intent.ts → matchIntent` | Normalise, check "not now" first, then negatives, then later, then taken; null if nothing |
| Auth | `lib/auth.ts → requireMember` | Hash bearer token → devices → member; role check |
| WhatsApp | `lib/waBot.ts → handleMessage` | Dedupe → JOIN → unknown number → buttons → text/voice → image (strip or prescription) |
| Offline | `public/sw.js`, `lib/client/outbox.ts` | Network-first cache for pages/today; IndexedDB outbox flushed on sync/online |
| Crop | `components/ui.tsx → CropImage` | CSS background-size/position computed from the 0–1000 box |
