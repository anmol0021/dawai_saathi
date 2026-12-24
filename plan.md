# Dawai Saathi — Plan of Action (solo, 24 h)

> Source of truth for *what* to build: `spec.md`. This file is *how and when*.
> Window: **Thu 24 Dec 10:00 IST → Fri 25 Dec 10:00 IST**. Submit by **09:30** (30 min buffer).
> Decisions taken at kickoff (24 Dec 10:00):
> - Solo build. Claude Code writes code; Anmol does account setup, test photos, phone testing, video, pitch.
> - **Phase 1 first, end to end, deployed.** Phase 2 is a stretch, done in priority order (see §4).
> - Extra languages (ta/bn/mr) only if a native speaker can check them; otherwise Hindi + English only (honest-AI reason).
> - `riskTable.json`: Claude finds official sources and quotes/paraphrases them with URLs; **Anmol verifies and signs `verified_by`** before demo.
> - `eli5.md` and `viva.md` are written alongside the code, not at the end.

---

## 1. Timeline (IST)

| Time | Claude (code) | Anmol (manual) | Done when |
|---|---|---|---|
| 10:00–11:00 | Scaffold Next.js 16 + Tailwind, schema SQL, env template, deterministic modules `dosePattern.ts`, `expiry.ts`, `schedule.ts` + unit tests. First commit + push | §3 steps A, B, C (Gemini key, Supabase, GitHub push auth). Start step E (Meta app + templates — approval is slow) | Tests green, repo pushed |
| 11:00–13:00 | Gemini wrapper (structured output, zod, retry, timeout, `ai_logs`), `/api/prescription/parse` + confirm, `/api/strip/read` + `expiry.ts` wiring | Step D (Vercel deploy). Write 3–5 **synthetic** prescriptions by hand, photograph 6–8 strips → `test-assets/` | Prescription photo → JSON works locally |
| 13:00–15:30 | Family setup + device-token auth, caregiver screens: scan prescription → confirm → schedule; add strip (Option A photo / Option B picker-type-voice); medicine box | Test on your phone over the Vercel URL | Caregiver flow works end to end on phone |
| 15:30–18:00 | Parent Today + dose screen (big strip photo, Hindi TTS, ले ली / बाद में / नहीं ली, mic), Web Push (VAPID), `/api/cron/tick`, missed-dose alert, demo controls + seed/reset | Step F (cron-job.org). Allow notifications on 2 phones | Simulate 08:00 → push arrives → tap ले ली → caregiver sees ✓ |
| 18:00–21:00 | WhatsApp: webhook verify + signature, JOIN flow, outgoing reminder (image + buttons / template), caregiver alert, incoming button/text/voice, strip photo check | Step E finish (webhook URL, test phones joined) | WhatsApp reminder + reply + missed alert work on real phones |
| 21:00–23:00 | Expiry warnings + risk table (sourced), Check-a-strip (PWA), service worker + offline queue, Slow-3G pass, elderly-UI polish | Verify risk table text + sources, sign `verified_by` | **Phase 1 complete & deployed** |
| 23:00–03:00 | Phase 2 stretch in order (§4). Eval script over `test-assets/` | Label `test-assets/expected.json`, messy-input testing (Hinglish speech, bad photos) | Eval numbers in README |
| 03:00–05:00 | Bug fixes only. **Feature freeze 05:00** | Sleep 2 h if possible | |
| 05:00–08:00 | README per spec §18, finalise `eli5.md`, `viva.md` | Record 2-min demo video (script: spec §14) | |
| 08:00–09:30 | Final deploy, verify live link on 2 phones, final commit | Read viva.md, rehearse pitch | **Submit by 09:30** |

Commit small and often (every working step). No commits after 10:00 on 25 Dec.

## 2. Architecture choices (summary; full reasoning in eli5.md)
- Next.js 16 App Router (TypeScript) on Vercel Hobby, route handlers as the API, `after()` for WhatsApp background work.
- Supabase Free (Postgres + private Storage bucket `photos`), service key **server-only**, RLS on with no policies.
- Gemini (free tier) for vision + audio, `temperature 0`, JSON schema output, zod validation. **AI reads, code decides.**
- Web Push (VAPID) + WhatsApp Cloud API test number for reminders; cron-job.org (every minute) + Vercel cron (daily).
- Browser Web Speech API for STT, `speechSynthesis` for TTS, Gemini audio as fallback.

## 3. Your manual steps (do in this order)

All values go into `D:\ai_for_bharat\.env.local` (never committed). Claude already filled the generated secrets there.

### A. Gemini key (2 min)
1. Paste your key into `.env.local` → `GEMINI_API_KEY=`.

### B. Supabase (10 min)
1. https://supabase.com → Sign in with GitHub → **New project**. Name `dawai-saathi`, region **South Asia (Mumbai)**, set a DB password (save it). Free plan.
2. When ready: **Project Settings → API Keys** → copy the **Secret key** (`sb_secret_…`; or the legacy `service_role` key) → `SUPABASE_SERVICE_ROLE_KEY=`. Copy **Project URL** (`https://xxxx.supabase.co`, shown under Project Settings → Data API or on the home page) → `SUPABASE_URL=`.
3. Click **Connect** (top bar) → **Session pooler** → copy the URI, replace `[YOUR-PASSWORD]` → `SUPABASE_DB_URL=`. (Claude uses this only to run the schema migration from a script.)
4. Tell Claude "supabase done" → Claude runs the migration and creates the `photos` bucket.

### C. GitHub push (1 min)
- When Claude runs `git push`, a Git Credential Manager browser window may pop up → sign in to GitHub → authorise. That's it.

### D. Vercel (10 min, after first push)
1. https://vercel.com → Sign up with GitHub (Hobby).
2. **Add New → Project → Import** `anmol0021/dawai_saathi`. Framework auto-detects Next.js.
3. **Environment Variables**: paste every line of `.env.local` (Vercel accepts a pasted `.env` block). Set `NEXT_PUBLIC_APP_URL` to the final `https://<name>.vercel.app` URL.
4. Deploy → send Claude the URL. Every later `git push` auto-deploys.

### E. Meta WhatsApp Cloud API — free test number (30–40 min, start early)
1. https://developers.facebook.com → log in with Facebook → register as a developer if asked (verify phone).
2. **My Apps → Create App** → name `Dawai Saathi` → use case **"Connect with customers through WhatsApp"** (if not offered: *Other → Business*) → pick/create a business portfolio → Create. **Do not add a payment method.**
3. Left menu **WhatsApp → API Setup**:
   - Copy **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID=`, the test number itself (E.164, e.g. `+15551234567`) → `WHATSAPP_BOT_NUMBER=`, and **WhatsApp Business Account ID** (keep for reference).
   - **To → Manage phone number list → Add** your phone(s) (max 5). Each gets a WhatsApp code → verify. Use one as "parent", one as "caregiver" (a family member's phone, or a second SIM). Put them in `DEMO_PARENT_WA=` / `DEMO_CAREGIVER_WA=` (format `+9198xxxxxxxx`).
   - Click **Send message** (hello_world) to confirm delivery.
4. **App settings → Basic → App secret → Show** → `WHATSAPP_APP_SECRET=`.
5. **Permanent token** (temp token dies in ~24 h): https://business.facebook.com → **Settings** → **Users → System users → Add** (name `dawai-bot`, role **Admin**) → **Assign assets**: Apps → Dawai Saathi → *Full control*; WhatsApp accounts → your test WABA → *Full control* → **Generate token** → app Dawai Saathi → expiry **Never** → permissions `whatsapp_business_messaging`, `whatsapp_business_management` → copy → `WHATSAPP_TOKEN=`.
6. In API Setup, note the Graph API version shown in sample code (e.g. `v23.0`) → `WHATSAPP_API_VERSION=`.
7. **Templates** (submit now; approval can take minutes–hours): https://business.facebook.com/wa/manage/message-templates → **Create template** → Category **Utility**. Sample values are required for each `{{n}}`.

   | Name | Language | Body | Buttons (Quick reply) | Samples |
   |---|---|---|---|---|
   | `dose_reminder_hi` | Hindi | `नमस्ते {{1}} जी, {{2}} की दवा का समय हो गया है: {{3}}। दवा लेने के बाद नीचे बटन दबाएँ।` | `ले ली` · `बाद में` · `नहीं ली` | रामेश्वर / सुबह 8 बजे / मेटफॉर्मिन 500 |
   | `dose_reminder_en` | English | `Hello {{1}}, it is time for your {{2}} medicine: {{3}}. Please tap a button below after taking it.` | `Taken` · `Later` · `Not taken` | Rameshwar / 8 AM / Metformin 500 |
   | `missed_dose_alert_hi` | Hindi | `सूचना: {{1}} ने {{2}} की दवा ({{3}}) अभी तक नहीं ली है। कृपया उनसे बात करें।` | — | पापा / सुबह 8 बजे / मेटफॉर्मिन |
   | `missed_dose_alert_en` | English | `Alert: {{1}} has not taken the {{2}} medicine ({{3}}) yet. Please check on them.` | — | Papa / 8 AM / Metformin |
   | `expiry_alert_hi` | Hindi | `दवा की जानकारी: {{1}} की पत्ती {{2}}। कृपया ऐप में देखें।` | — | मेटफॉर्मिन / 12 दिन में एक्सपायर होगी |
   | `expiry_alert_en` | English | `Medicine update: the {{1}} strip {{2}}. Please check the app.` | — | Metformin / expires in 12 days |
8. **Webhook** (after step D): **WhatsApp → Configuration → Webhook → Edit** → Callback URL `https://<app>.vercel.app/api/whatsapp/webhook`, Verify token = value of `WHATSAPP_VERIFY_TOKEN` in `.env.local` → **Verify and save** → Webhook fields → **Subscribe `messages`**.

### F. cron-job.org (5 min, after step D)
1. https://cron-job.org → sign up (free) → **Create cronjob**.
2. URL `https://<app>.vercel.app/api/cron/tick`, schedule **every minute**.
3. **Advanced**: method **POST**, header `x-cron-secret: <CRON_SECRET from .env.local>`. Save. Check the run history shows 200.

### G. Sarvam (stretch, S6) — only if time
- https://dashboard.sarvam.ai → sign up → API key (free credits; **never top up**) → `SARVAM_API_KEY=`.

### H. Test assets (by ~14:00)
- 3–5 **synthetic** prescriptions: handwrite on paper with fake patient/doctor names (one in Hindi, one messy, one rotated photo).
- 6–8 photos of household medicine **strips only** (no labels with your name/address): include one expired, one cut strip, one embossed-foil date, one box with MFG + "best before N months".
- Put them in `D:\ai_for_bharat\test-assets\` and tell Claude.

## 4. Phase 2 priority (stretch, after Phase 1 is deployed)
1. **S4** earliest-expiry-first ("use this strip first"): cheap, pure code.
2. **S5** weekly adherence summary (dashboard + WhatsApp).
3. **S6** Sarvam Hindi voice notes on WhatsApp (needs step G; skip if audio format issues).
4. **S2** Jan Aushadhi generic + sample price (clearly marked sample data).
5. **S3** QR decode with jsQR.
6. **S1** ta/bn/mr: only with native-speaker review.

## 5. Risk register
| Risk | Mitigation |
|---|---|
| Meta templates not approved in time | Free-form messages inside the 24 h window (every JOIN/reply opens it); Web Push always works |
| Gemini free-tier 429 / slow | Backoff + manual fallback everywhere; demo controls; rate limit per family |
| Expiry text on foil unreadable | Option B manual (picker/type/voice) always available; honest "couldn't read" |
| Push on iPhone | Needs installed PWA; demo on Android |
| Running out of time | Phase 2 is stretch; feature freeze 05:00 |
| Commit-history check | Commit every step; no code before 10:00 24 Dec |

## 6. Progress log
- 10:00 Build started. Next.js 16.5 scaffolded, git initialised, remote set.
- 10:15 Deterministic core (dosePattern, expiry, schedule, IST) + 118 tests.
- 10:25 Schema, Gemini wrapper, zod schemas, prompts, i18n, catalogue (96 sample meds), FDA-sourced risk table.
- 10:30 All API routes incl. cron tick/daily, demo simulate/reset, WhatsApp webhook bot.
- 10:36 PWA frontend (parent Today, caregiver dashboard, prescription confirm, strip A/B, box, settings, demo), service worker. Build green.
- 10:40 eli5.md, viva.md, README skeleton, eval + seed scripts. **Waiting on keys (Supabase, Gemini) to test end to end.**
- 11:05 Keys in. Migration + grants (new Supabase projects need explicit service_role grants), demo seed. Fixed multi-row insert null bug.
- 11:20 Model choice by test: gemini-2.5-* unavailable to new keys; 3.5-flash often 503 / ~24 s; **3.5-flash-lite ~1–4 s** → primary, 3.5-flash fallback. Thinking LOW for photos, MINIMAL for voice.
- 11:25 End-to-end smoke test (scripts/smoke.mjs) green on synthetic images: prescription 4/4 lines, clear/expired strips correct, cut strip falls back, voice + spoken date, simulate → reminder → taken → missed alert.
- 11:25 Removed Claude co-author trailers from history at user's request (dates preserved).
- 11:45 Deployed: https://dawai-saathi-navy.vercel.app — smoke test 17/17 green on production (prescription 1.9 s, strips 1.5–2 s, Mumbai region). Cron endpoints verified.
- 12:10 cron-job.org live (200 every minute). Cron secret now also accepted as `?secret=` (dashboard header kept failing). Parent route 192 KB gz.
- 12:15 **WhatsApp dropped (user decision):** Meta: "Facebook account too new to create a business account". Bot code kept; verified with simulated signed webhooks (scripts/wa-sim.mjs). README/eli5/viva say so honestly. Steps E/G in §3 no longer needed.
- 12:45 S3 QR decode (jsQR on phone + GS1/URL/text parser, 9 tests, verified on synthetic QR strip) and S5 weekly summary (dashboard grid + Sunday alert + demo button + synthetic past week) done.
- 13:00 **Web Push verified on a real phone** (demo 08:00 → phone rang). pitch.md: 2-min demo script without WhatsApp.
- 13:40 Real prescriptions (2, family; redacted copies sent to AI; gitignored): messy/upside-down/crossed-out → all uncertain lines flagged. Fixes: `crossed_out` field, ignore printed letterhead, "रोज" = daily, stricter name matching (exact brand → fuzzy ≤0.25 + same first letter), 19 matcher tests.
- 14:00 **Cut strips** (user's insight): chemist bill reading (/api/bill/read, not stored), same-batch expiry match, "don't know" → unknown + add-date-later in box. Tested end to end on synthetic bill/cut strip.
- 14:20 Risk table verified by Anmol. Bug: parent 'turn on reminders' silently did nothing → shared PushCard with visible states (blocked → Hindi steps to unblock, error → retry), bounded SW wait, test-notification button (/api/push/test).
- 15:00 UI restyle: warm design tokens, SVG icons + logo, parent hero dose card, caregiver overview (stat tiles, compact timeline, icon tiles), landing hero + role cards. Fixed hydration mismatch (localStorage read during render) with useLang/useRole hooks; fixed doubled strength ("Metformin 500 500 mg").
- 15:30 Logout on parent screen (+confirm with family code); logout removes device token + push subscription. Re-login with family code → pick your name (FamilyLogin on start screen and /join link) — fixes caregiver being locked out after logout.
- 16:30 Name verification (user idea): 179,937 real brands (MIT dataset) in Postgres + pg_trgm; OCR-aware re-rank; background AI re-read picks among real candidates (suggestion only). Real Rx: Telvas H, Rabzo L, Deriphyllin M verified. Fixed partial-match identity bug ("Ace" = paracetamol).
- Note: VAPID public key env var is `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (browser needs it), not `VAPID_PUBLIC_KEY` as in spec.
