import "server-only";
import { GoogleGenAI, type Part } from "@google/genai";
import { z } from "zod";
import { db } from "./supabase";

export type AiKind = "prescription" | "strip" | "voice_intent" | "date_normalise" | "name_recheck";

export interface AiResult<T> {
  ok: boolean;
  data: T | null;
  error: "not_configured" | "rate_limited" | "timeout" | "invalid_output" | "api_error" | null;
  latency_ms: number;
  model: string;
}

let ai: GoogleGenAI | null = null;
const client = () => (ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! }));
export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function imagePart(bytes: Buffer, mimeType = "image/jpeg"): Part {
  return { inlineData: { data: bytes.toString("base64"), mimeType } };
}

function statusOf(e: unknown): number | undefined {
  const err = e as { status?: number; code?: number; message?: string };
  if (typeof err?.status === "number") return err.status;
  if (typeof err?.code === "number") return err.code;
  const m = String(err?.message ?? "").match(/\b(429|500|502|503|504)\b/);
  return m ? Number(m[1]) : undefined;
}

// Thinking budget per task: reading handwriting benefits from a little reasoning; yes/no intent doesn't.
const THINKING: Record<AiKind, string> = {
  prescription: process.env.GEMINI_THINKING_PRESCRIPTION || "LOW",
  strip: process.env.GEMINI_THINKING_STRIP || "LOW",
  voice_intent: "MINIMAL",
  date_normalise: "MINIMAL",
  name_recheck: "MINIMAL", // constrained choice among given names: no long reasoning needed
};

export const geminiFallbackModel = () => process.env.GEMINI_FALLBACK_MODEL || "";

/**
 * One structured Gemini call: temperature 0, JSON schema output, zod validation,
 * 20 s timeout per attempt, backoff on 429/5xx (1 s, then switch to the fallback model),
 * one retry on invalid output. Never throws — callers always get a result and can fall back
 * to the manual path.
 */
export async function callGemini<S extends z.ZodType>(opts: {
  kind: AiKind;
  schema: S;
  prompt: string;
  parts?: Part[];
  familyId?: string | null;
  confidenceOf?: (d: z.infer<S>) => number | null;
}): Promise<AiResult<z.infer<S>>> {
  const models = [geminiModel(), geminiFallbackModel()].filter((m, i, a) => m && a.indexOf(m) === i);
  let model = models[0];
  const started = Date.now();
  const finish = async (res: Omit<AiResult<z.infer<S>>, "latency_ms" | "model">, detail?: string) => {
    const out = { ...res, latency_ms: Date.now() - started, model };
    try {
      await db().from("ai_logs").insert({
        family_id: opts.familyId ?? null,
        kind: opts.kind,
        model,
        latency_ms: out.latency_ms,
        ok: out.ok,
        confidence: out.data && opts.confidenceOf ? opts.confidenceOf(out.data) : null,
        error: out.error ? `${out.error}${detail ? `: ${detail.slice(0, 300)}` : ""}` : null,
      });
    } catch {
      /* logging must never break the user flow */
    }
    return out;
  };

  if (!geminiConfigured()) return finish({ ok: false, data: null, error: "not_configured" });

  const jsonSchema = z.toJSONSchema(opts.schema, { target: "draft-7" });
  // Plan of attempts: primary, primary after 1 s, then each fallback model once.
  const plan: { model: string; wait: number }[] = [
    { model: models[0], wait: 0 },
    { model: models[0], wait: 1000 },
    ...models.slice(1).map((m) => ({ model: m, wait: 0 })),
  ];
  let invalidRetries = 1;
  let useThinking = true;
  let lastDetail = "";
  let lastStatus: number | undefined;
  let lastTimeout = false;

  for (let i = 0; i < plan.length; i++) {
    model = plan[i].model;
    if (plan[i].wait) await sleep(plan[i].wait);
    try {
      const resp = await client().models.generateContent({
        model,
        contents: [{ role: "user", parts: [...(opts.parts ?? []), { text: opts.prompt }] }],
        config: {
          temperature: 0,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchema,
          ...(useThinking ? { thinkingConfig: { thinkingLevel: THINKING[opts.kind] as never } } : {}),
          httpOptions: { timeout: 20_000 },
        },
      });
      const text = resp.text ?? "";
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
      const v = opts.schema.safeParse(parsed);
      if (v.success) return finish({ ok: true, data: v.data, error: null });
      lastDetail = text.slice(0, 200);
      if (invalidRetries-- > 0) {
        i--; // same model once more
        continue;
      }
      return finish({ ok: false, data: null, error: "invalid_output" }, lastDetail);
    } catch (e) {
      lastStatus = statusOf(e);
      lastDetail = String((e as Error)?.message ?? e);
      // Some models reject a thinking level: retry the same model without it
      if (lastStatus === 400 && /thinking/i.test(lastDetail) && useThinking) {
        useThinking = false;
        i--;
        continue;
      }
      lastTimeout = /timeout|aborted|deadline/i.test(lastDetail);
      const retryable = lastStatus === 429 || (lastStatus !== undefined && lastStatus >= 500) || lastTimeout;
      if (!retryable) break;
    }
  }
  const error = lastStatus === 429 ? "rate_limited" : lastTimeout ? "timeout" : "api_error";
  return finish({ ok: false, data: null, error }, lastDetail);
}

/**
 * Per-family AI quota to protect the free tier: 30 calls/hour for a real family; the shared demo
 * family (used by many judges at once) gets 300. Above it, every flow falls back to manual entry.
 */
export async function aiQuotaOk(familyId: string, limit?: number): Promise<boolean> {
  if (limit === undefined) {
    const { data: fam } = await db().from("families").select("is_demo").eq("id", familyId).maybeSingle();
    limit = fam?.is_demo ? Number(process.env.AI_CALLS_PER_HOUR_DEMO ?? 300) : Number(process.env.AI_CALLS_PER_HOUR ?? 30);
  }
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db()
    .from("ai_logs")
    .select("id", { count: "exact", head: true })
    .eq("family_id", familyId)
    .gte("created_at", since);
  return (count ?? 0) < limit;
}
