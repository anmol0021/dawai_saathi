import "server-only";
import { GoogleGenAI, type Part } from "@google/genai";
import { z } from "zod";
import { db } from "./supabase";

export type AiKind = "prescription" | "strip" | "voice_intent" | "date_normalise";

export interface AiResult<T> {
  ok: boolean;
  data: T | null;
  error: "not_configured" | "rate_limited" | "timeout" | "invalid_output" | "api_error" | null;
  latency_ms: number;
  model: string;
}

let ai: GoogleGenAI | null = null;
const client = () => (ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! }));
export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";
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

/**
 * One structured Gemini call: temperature 0, JSON schema output, zod validation,
 * 20 s timeout, backoff on 429/5xx (1 s, 3 s), one retry on invalid output.
 * Never throws — callers always get a result and fall back to the manual path.
 */
export async function callGemini<S extends z.ZodType>(opts: {
  kind: AiKind;
  schema: S;
  prompt: string;
  parts?: Part[];
  familyId?: string | null;
  confidenceOf?: (d: z.infer<S>) => number | null;
}): Promise<AiResult<z.infer<S>>> {
  const model = geminiModel();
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
  const backoff = [1000, 3000];
  let invalidRetries = 1;
  let lastDetail = "";

  for (let attempt = 0; ; attempt++) {
    try {
      const resp = await client().models.generateContent({
        model,
        contents: [{ role: "user", parts: [...(opts.parts ?? []), { text: opts.prompt }] }],
        config: {
          temperature: 0,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchema,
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
      if (invalidRetries-- > 0) continue;
      return finish({ ok: false, data: null, error: "invalid_output" }, lastDetail);
    } catch (e) {
      const status = statusOf(e);
      lastDetail = String((e as Error)?.message ?? e);
      const isTimeout = /timeout|aborted/i.test(lastDetail);
      const retryable = status === 429 || (status !== undefined && status >= 500) || isTimeout;
      if (retryable && attempt < backoff.length) {
        await sleep(backoff[attempt]);
        continue;
      }
      const error = status === 429 ? "rate_limited" : isTimeout ? "timeout" : "api_error";
      return finish({ ok: false, data: null, error }, lastDetail);
    }
  }
}

/** Per-family AI quota to protect the free tier (default 20 calls / hour). */
export async function aiQuotaOk(familyId: string, limit = Number(process.env.AI_CALLS_PER_HOUR ?? 30)): Promise<boolean> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db()
    .from("ai_logs")
    .select("id", { count: "exact", head: true })
    .eq("family_id", familyId)
    .gte("created_at", since);
  return (count ?? 0) < limit;
}
