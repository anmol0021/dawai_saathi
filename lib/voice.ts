import "server-only";
import { callGemini } from "./gemini";
import { matchIntent, type DoseIntent } from "./intent";
import { SPOKEN_DATE_PROMPT, VOICE_INTENT_PROMPT } from "./prompts";
import { SpokenDate, VoiceIntent } from "./schemas";
import { parseSpokenDate } from "./expiry";
import { endOfMonth, makeDate, isValidDay } from "./ist";

export const INTENT_CONFIDENCE_MIN = 0.7;

export interface IntentResult {
  intent: DoseIntent | "unclear";
  transcript: string | null;
  confidence: number;
  via: "keyword" | "ai" | "none";
}

/** Local keywords first; AI only as fallback; only a confident "taken" counts as taken. */
export async function understandDoseReply(opts: { transcript?: string | null; audio?: { bytes: Buffer; mime: string } | null; familyId?: string }): Promise<IntentResult> {
  const local = matchIntent(opts.transcript);
  if (local) return { intent: local, transcript: opts.transcript ?? null, confidence: 1, via: "keyword" };
  if (!opts.transcript && !opts.audio) return { intent: "unclear", transcript: null, confidence: 0, via: "none" };

  const parts = opts.audio
    ? [{ inlineData: { data: opts.audio.bytes.toString("base64"), mimeType: opts.audio.mime.split(";")[0] } }]
    : [{ text: `Transcript: "${opts.transcript}"` }];
  const ai = await callGemini({ kind: "voice_intent", schema: VoiceIntent, prompt: VOICE_INTENT_PROMPT, parts, familyId: opts.familyId, confidenceOf: (d) => d.confidence });
  if (!ai.ok || !ai.data) return { intent: "unclear", transcript: opts.transcript ?? null, confidence: 0, via: "none" };
  // The AI's transcript may itself contain a clear keyword
  const fromTranscript = matchIntent(ai.data.transcript);
  if (fromTranscript) return { intent: fromTranscript, transcript: ai.data.transcript, confidence: 1, via: "keyword" };
  const intent = ai.data.confidence >= INTENT_CONFIDENCE_MIN ? ai.data.intent : "unclear";
  return { intent, transcript: ai.data.transcript, confidence: ai.data.confidence, via: "ai" };
}

export interface DateResult {
  year: number | null;
  month: number | null;
  day: number | null;
  date: string | null;
  transcript: string | null;
  confidence: number;
  via: "parser" | "ai" | "none";
}

/** Spoken expiry date: local parser first, AI fallback. Always shown to the user for confirmation. */
export async function understandSpokenDate(opts: { transcript?: string | null; audio?: { bytes: Buffer; mime: string } | null; familyId?: string; today: string }): Promise<DateResult> {
  if (opts.transcript) {
    const p = parseSpokenDate(opts.transcript, opts.today);
    if (p.date && !p.ambiguous) return { year: p.year, month: p.month, day: p.day, date: p.date, transcript: opts.transcript, confidence: p.confidence, via: "parser" };
  }
  if (!opts.transcript && !opts.audio) return { year: null, month: null, day: null, date: null, transcript: null, confidence: 0, via: "none" };
  const parts = opts.audio
    ? [{ inlineData: { data: opts.audio.bytes.toString("base64"), mimeType: opts.audio.mime.split(";")[0] } }]
    : [{ text: `Transcript: "${opts.transcript}"` }];
  const ai = await callGemini({ kind: "date_normalise", schema: SpokenDate, prompt: SPOKEN_DATE_PROMPT, parts, familyId: opts.familyId, confidenceOf: (d) => d.confidence });
  if (!ai.ok || !ai.data || !ai.data.month || !ai.data.year)
    return { year: null, month: null, day: null, date: null, transcript: ai.data?.transcript ?? opts.transcript ?? null, confidence: 0, via: "none" };
  const { year, month } = ai.data;
  const day = ai.data.day && isValidDay(year, month, ai.data.day) ? ai.data.day : null;
  return { year, month, day, date: day ? makeDate(year, month, day) : endOfMonth(year, month), transcript: ai.data.transcript, confidence: ai.data.confidence, via: "ai" };
}
