// Local, deterministic intent matching for the parent's reply ("ले ली", "baad mein", "nahi li").
// Runs in the browser and on the server before any AI call. Unknown → null (then AI, then "unclear").
import { normalise } from "./text";

export type DoseIntent = "taken" | "later" | "not_taken";

// Order matters: negatives first ("nahi li" contains "li"), then later, then taken.
const NOT_TAKEN = [
  "नहीं ली", "नहीं लिया", "नहीं खाई", "नहीं खाया", "नही ली", "नही लिया", "भूल गया", "भूल गई",
  "nahi li", "nahin li", "nahi liya", "nahi khayi", "nahi khaya", "nhi li", "nahi", "nahin", "nhi",
  "not taken", "didn't take", "did not take", "not yet", "no", "forgot",
];
const LATER = [
  "बाद में", "थोड़ी देर", "थोडी देर", "अभी नहीं", "रुको", "बाद मे",
  "baad mein", "baad me", "bad me", "thodi der", "abhi nahi", "later", "remind me", "after some time", "snooze",
];
const NOT_NOW = ["अभी नहीं", "अभी नही", "abhi nahi", "abhi nahin", "not now"];
const TAKEN = [
  "ले ली", "ले लिया", "खा ली", "खा लिया", "हो गया", "हो गई", "ले ली है", "ले चुका", "ले चुकी", "खा चुका", "खा चुकी", "हाँ", "हां", "ली है",
  "le li", "le liya", "kha li", "kha liya", "ho gaya", "ho gayi", "haan", "han", "ha", "le chuka", "le chuki",
  "taken", "took", "done", "yes", "ok", "okay", "i took", "have taken",
];

function containsPhrase(text: string, phrase: string): boolean {
  const p = normalise(phrase);
  if (/^[a-z' ]+$/.test(p)) return new RegExp(`(^|[^a-z])${p.replace(/'/g, "'?")}($|[^a-z])`).test(text);
  return text.includes(p);
}

export function matchIntent(input: string | null | undefined): DoseIntent | null {
  if (!input) return null;
  const s = normalise(input).replace(/[.,!?।]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  // "अभी नहीं" (not now) means later, even though it contains a negative word
  if (NOT_NOW.some((p) => containsPhrase(s, p))) return "later";
  if (NOT_TAKEN.some((p) => containsPhrase(s, p))) return "not_taken";
  if (LATER.some((p) => containsPhrase(s, p))) return "later";
  if (TAKEN.some((p) => containsPhrase(s, p))) return "taken";
  return null;
}
