import "server-only";
import type { Part } from "@google/genai";
import { db } from "./supabase";
import { brandKey, rankCandidates, type BrandCandidate } from "./brandRank";
import { cleanName, matchMedicine } from "./catalog";
import { callGemini } from "./gemini";
import { NAME_RECHECK_PROMPT } from "./prompts";
import { NameRecheck } from "./schemas";
import type { ProcessedLine } from "./prescription";

export const RECHECK_CONFIDENCE_MIN = 0.7;

export interface NameCheck {
  found: BrandCandidate | null;
  partial: boolean; // matched only the first word ("Pantaloc RAFT" → "Pantaloc")
  candidates: BrandCandidate[];
}

/** Is this name a real Indian brand? If not, which real brands are spelled like it? */
export async function checkName(name: string): Promise<NameCheck> {
  const q = cleanName(name);
  const full = brandKey(q);
  const first = brandKey(q.split(" ")[0] ?? "");
  // first-word-only matches need a distinctive word (≥5 chars): "Ace DEE" must not match the brand "Ace"
  const keys = [...new Set([full.length >= 3 ? full : "", first.length >= 5 ? first : ""].filter(Boolean))];
  if (keys.length === 0) return { found: null, partial: false, candidates: [] };
  const { data: exact } = await db().from("med_brands").select("key, display, composition, active").in("key", keys);
  const fullHit = (exact ?? []).find((e) => e.key === full);
  const hit = fullHit ?? (exact ?? [])[0];
  if (hit) return { found: hit, partial: !fullHit, candidates: [] };
  // fetch generously by trigram, then re-rank with OCR-aware distance
  const { data: similar } = await db().rpc("match_brands", { q: full, lim: 40 });
  return { found: null, partial: false, candidates: rankCandidates(full, (similar ?? []) as BrandCandidate[], 5) };
}

const genericFromComposition = (c: string | null | undefined) => (c ? c.split("+")[0].trim() : null);

/**
 * Check every AI-read name against ~180k real brands. Found → mark verified (and fill the generic
 * from the composition). Not found → retrieve real look-alikes and let the AI re-read the
 * handwriting to pick one of them (or none). The pick is only a SUGGESTION; a human must accept it.
 */
export async function verifyPrescriptionNames(
  lines: ProcessedLine[],
  image?: Part,
  familyId?: string | null,
): Promise<ProcessedLine[]> {
  const checks = await Promise.all(lines.map((l) => checkName(l.name_as_written).catch(() => ({ found: null, partial: false, candidates: [] }) as NameCheck)));
  const out = lines.map((l, i) => {
    const c = checks[i];
    const reasons = l.reasons.filter((r) => r !== "name_unverified");
    if (c.found) {
      // a partial (first-word) match is shown as a hint only — it never fills in the medicine's identity
      const generic = c.partial ? l.generic_name : (l.generic_name ?? genericFromComposition(c.found.composition));
      return {
        ...l,
        verified: { display: c.found.display, composition: c.found.composition, active: c.found.active, partial: c.partial },
        generic_name: generic,
        name_hi: c.partial ? l.name_hi : (l.name_hi ?? matchMedicine(generic)?.item.name_hi ?? null),
        reasons: c.partial ? [...reasons, "name_partial"] : reasons,
      };
    }
    return {
      ...l,
      reasons: [...reasons, "name_not_found"],
      verified: null,
      candidates: c.candidates.map((x) => ({ display: x.display, composition: x.composition })),
    };
  });

  if (image) await recheckNames(out, image, familyId);
  // Names never decide alone: keep the line flagged unless everything else is fine and the name was found
  return out.map((l) => ({
    ...l,
    needs_confirmation: l.reasons.some((r) => r !== "duration_missing"),
  }));
}

/** Lines that are worth a second look: not found, but with real look-alike candidates. */
export const recheckRequests = (lines: ProcessedLine[]) =>
  lines
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => !l.verified && (l.candidates?.length ?? 0) > 0)
    .map(({ l, i }) => ({ line: i, read_as: l.name_as_written, box_2d: l.bbox, candidates: l.candidates!.map((c) => c.display) }));

/**
 * Second look (one AI call for all such lines): re-read each line's handwriting and pick ONE of the
 * real candidates, or none. Only candidates we offered are accepted — the AI cannot invent a name.
 * Mutates `lines` by adding `suggestion`.
 */
export async function recheckNames(lines: ProcessedLine[], image: Part, familyId?: string | null) {
  const ask = recheckRequests(lines);
  if (!ask.length) return lines;
  const ai = await callGemini({ kind: "name_recheck", schema: NameRecheck, prompt: NAME_RECHECK_PROMPT(ask), parts: [image], familyId });
  for (const a of ai.data?.answers ?? []) {
    const l = lines[a.line];
    if (!l || !a.choice || a.confidence < RECHECK_CONFIDENCE_MIN) continue;
    const cand = l.candidates?.find((c) => c.display.toLowerCase() === a.choice!.toLowerCase());
    if (!cand) continue;
    l.suggestion = { display: cand.display, composition: cand.composition, confidence: a.confidence };
    l.reasons = [...l.reasons.filter((r) => r !== "name_not_found"), "name_suggested"];
  }
  return lines;
}
