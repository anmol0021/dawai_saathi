# Dawai Saathi — 2-minute demo script (video + live pitch)

**Setup before recording**
- Phone A = **parent** (logged in via parent test link, notifications allowed, PWA added to home screen, volume up).
- Laptop / Phone B = **caregiver** (caregiver test link) + a tab with **Demo controls**.
- Press **↺ Reset demo family** once. Keep a synthetic prescription and 2 strips on the table (one expired, one cut).
- Screen-record phone A (Android: quick settings → Screen record, with audio).

| Time | Show | Say (Hindi/English, keep it natural) |
|---|---|---|
| 0:00–0:15 | Problem sentence on screen / grandparent's medicine box | "My grandfather lives alone and takes 4 medicines. He forgets doses, and he can't read the tiny expiry date on the foil — once he took an expired strip. We're far away and only find out later." |
| 0:15–0:40 | Caregiver: **पर्चा** → photo of the hand-written (synthetic) prescription → confirmation cards with the cropped lines; one yellow **"कृपया जाँचें"** card → fix it → **पक्का करें** | "AI reads the prescription, but it only *copies* what's written. Our code turns 1-0-1 into morning and night. When the AI isn't sure, it asks instead of guessing — the son confirms." |
| 0:40–1:05 | **पत्ती जोड़ें** → photo of a good strip → crop + "हमने पढ़ा: EXP 03/2027 → मार्च 2027 के अंत तक ✓". Then the **cut strip** → automatic fallback → **🎤 बोलें** "मार्च सत्ताईस" → "क्या आपका मतलब मार्च 2027 है?" → हाँ | "It shows exactly what it read — that's the source. A cut strip? It doesn't guess; it falls back, and you can just say the date." |
| 1:05–1:30 | Demo controls → **08:00** → **phone A rings** → tap notification → big strip photo, Hindi voice speaks → parent says **"ले ली"** → "✓ दर्ज हो गया" → caregiver dashboard turns green | "At 8 o'clock Papa's phone rings. He doesn't need to read — he sees the actual strip and hears it in Hindi. He just says 'le li'." |
| 1:30–1:45 | **21:00** → **+31 min** → caregiver gets the missed-dose push. Show red **expired Atorvastatin** card with FDA source line | "If he doesn't respond, I'm alerted. Expired strip? A red warning with its source — written by humans, never by the AI." |
| 1:45–2:00 | Turn on airplane mode on phone A → tap **ले ली** → "इंटरनेट आने पर भेज देंगे". Weekly grid on dashboard. Close on the app icon | "Works on a cheap phone, slow or no internet, in Hindi, by voice. AI reads, code decides, humans confirm. Built for my own family." |

**If something fails live:** the demo controls re-run any step; every AI step has a manual path — say so, it's a feature ("graceful degradation").

**Judge Q&A:** see `viva.md`. Be upfront: WhatsApp bot is code-complete but not live (Meta blocked our new Facebook account) — we chose not to fake it.
