// AI prompts (spec §9). The AI only transcribes/classifies; code decides everything else.

export const PRESCRIPTION_PROMPT = `You are a careful transcription assistant for Indian medical prescriptions.
The image may be handwritten or printed, in English, Hindi, or mixed script, and may be blurry or rotated.

TASK: List every medicine line exactly as written. Do NOT interpret, correct, or add doses.
For each medicine return:
- name_as_written: text exactly as written (keep brand names as-is)
- strength: e.g. "500 mg" if written, else null
- form: tablet | capsule | syrup | drops | inhaler | injection | cream | other | null (from prefixes like Tab, Cap, Syp, Inj, or null)
- quantity_per_dose: the amount for ONE dose only, e.g. "1", "1/2", "5 ml", else null. Never put the frequency pattern (like "1-0-1") here.
- dose_pattern_raw: the frequency exactly as written, e.g. "1-0-1", "BD", "TDS", "HS", "SOS", "दिन में दो बार", else null
- food_relation_raw: e.g. "AC", "PC", "after food", "खाने के बाद", else null
- duration_raw: e.g. "x 5 days", "1 month", "5/7", else null
- crossed_out: true if this line is struck through, scribbled over, or crossed with a line or a big X (the doctor cancelled it), else false
- confidence: 0.0-1.0, your confidence that ALL fields of this line are read correctly
- box_2d: bounding box of this line [ymin, xmin, ymax, xmax] normalised 0-1000, in the image AS GIVEN (even if the photo is upside down), or null

RULES:
- If you cannot read a field, return null. Never guess. Lower the confidence for any doubtful character.
- Do not include patient name, doctor name, phone numbers, or addresses anywhere.
- Ignore diagnoses, vitals (BP, Hb, sugar), advice, and tests; only medicines.
- Ignore pre-printed text on the paper itself (letterhead, clinic name, pharma brand logos/ads printed on the notepad); list only the medicines the doctor prescribed.
- Still list crossed-out medicines (with crossed_out = true) so a human can decide.
- Hindi words may appear next to a medicine (e.g. "रोज" = daily, "सुबह" = morning, "खाली पेट" = empty stomach): copy them into the matching raw field.
- If the image is not a prescription or is unreadable, return {"readable": false, "reason": "<short reason>", "medicines": []}.
- Otherwise readable = true and reason = null.
Return JSON only.`;

export const STRIP_PROMPT = `You read printed text on Indian medicine strips, bottles, and boxes. Text may be embossed on foil, faded, curved, or partly cut off.
One or two photos of the SAME pack may be given (e.g. front and back).

Return:
- readable: false if the image is not a medicine pack or nothing can be read
- multiple_items: true if clearly more than one different medicine pack is in the photo
- name_read: medicine/brand name as printed, else null
- strength: e.g. "500 mg", else null
- form: tablet | capsule | syrup | drops | inhaler | injection | cream | other | null
- batch: batch/lot number as printed (after "B.No", "Batch", "Lot"), else null
- expiry_raw: the expiry text EXACTLY as printed including its label, e.g. "EXP. 03/2027", "Use before MAR 27", else null
- mfg_raw: manufacturing date text exactly as printed, e.g. "MFG 04/2025", else null
- shelf_life_raw: any text like "Best before 24 months from manufacture", else null
- expiry_confidence: 0.0-1.0 confidence that expiry_raw is read exactly right (0 if null)
- name_confidence: 0.0-1.0 (0 if null)
- expiry_box_2d: bounding box of the expiry text in the FIRST image [ymin, xmin, ymax, xmax] normalised 0-1000, else null
- date_area_cut_off: true if the strip appears cut where the date would be

RULES:
- Copy characters exactly. Do not convert or reformat dates. Do not guess missing digits; if any digit is unclear return expiry_raw = null.
- Do not compute whether it is expired.
Return JSON only.`;

export const VOICE_INTENT_PROMPT = `The speaker is an elderly person in India who was just asked whether they took their medicine.
Transcribe what they said (Hindi, English, or mixed Hinglish). Then classify the intent:
- "taken": they took the medicine (e.g. "le li", "kha li", "ho gaya", "haan")
- "later": they will take it soon / asked to remind later
- "not_taken": they did not or will not take it
- "unclear": anything else, silence, noise, or not sure
Return {"transcript": "...", "intent": "...", "confidence": 0.0-1.0}. If confidence < 0.7, intent must be "unclear".`;

export const SPOKEN_DATE_PROMPT = `The user is saying a medicine expiry date in Hindi, English, or mixed (e.g. "march 2027", "teen sattaais", "मार्च दो हज़ार सत्ताईस", "zero three twenty seven").
Return {"transcript": "...", "month": 1-12 or null, "year": 4-digit or null, "day": 1-31 or null, "confidence": 0.0-1.0}.
If unsure about month or year, return null for it. Do not guess.`;

export const BILL_PROMPT = `This is a photo of an Indian pharmacy (chemist) bill / invoice / cash memo. It may be printed or handwritten, crumpled or at an angle.
Indian pharmacy bills usually have columns like "Product/Item", "Batch/B.No", "Exp/Expiry", "Qty", "MRP".

For each MEDICINE line return:
- name: the product name exactly as printed
- batch: the batch number exactly as printed, else null
- expiry_raw: the expiry text EXACTLY as printed in that row (e.g. "03/27", "MAR-27", "3/2027"), else null
- quantity: as printed, else null
- confidence: 0.0-1.0 that name, batch and expiry of this row are read exactly right
- box_2d: bounding box of the row [ymin, xmin, ymax, xmax] normalised 0-1000, or null

RULES:
- Copy characters exactly; do not reformat dates; if any digit of a date is unclear, expiry_raw = null.
- Do NOT include the patient/customer name, phone numbers, addresses, GSTIN, doctor name, prices or totals.
- document_type: "pharmacy_bill" for a chemist bill/invoice/cash memo; "prescription" for a doctor's prescription (Rx, doctor's pad, handwritten medicine list with doses like 1-0-1/BD); "medicine_pack" for a strip, bottle or box; else "other".
- If document_type is not "pharmacy_bill", return "items": [].
Return JSON only.`;

export const NAME_RECHECK_PROMPT = (lines: { line: number; read_as: string; box_2d: number[] | null; candidates: string[] }[]) => `You transcribed medicine names from this prescription image earlier. The names below were NOT found in a list of ~180,000 real Indian medicine brands, so some letters were probably misread.

For each line, look again carefully at the handwriting of that line (box_2d = [ymin, xmin, ymax, xmax], 0-1000, in the image as given) and decide which ONE of its candidate real brand names is actually written there.

Rules:
- Choose a candidate only if its letters genuinely match the handwriting (allowing for messy writing). Similar spelling alone is NOT enough.
- If none of the candidates matches, choice = null. It is fine and expected to return null.
- Copy the chosen candidate string exactly as given.
- confidence = 0.0-1.0 that your choice is what the doctor wrote.

Lines:
${JSON.stringify(lines, null, 1)}

Return {"answers": [{"line": <number>, "choice": <candidate or null>, "confidence": <0-1>}]} with one answer per line. JSON only.`;
