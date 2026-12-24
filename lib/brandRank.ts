// Pure ranking of real brand candidates for a name the AI may have misread.
// Edit distance where common handwriting/OCR confusions are cheap ("rn"↔"m", "l"↔"1"...).

const CHEAP_SUBS: Record<string, string[]> = {
  l: ["1", "i"], "1": ["l", "i"], i: ["l", "1", "j"], o: ["0", "a"], "0": ["o"], a: ["o", "e"], e: ["a", "c"],
  c: ["e"], u: ["v"], v: ["u"], n: ["m", "h"], m: ["n"], h: ["n"], s: ["5"], "5": ["s"], z: ["2"], "2": ["z"],
  g: ["9", "q"], q: ["g"], b: ["6"], "6": ["b"], t: ["f"], f: ["t"],
};
// multi-letter confusions: written ↔ read
const PAIRS: [string, string][] = [["m", "rn"], ["d", "cl"], ["w", "vv"], ["m", "nn"]];

const subCost = (a: string, b: string) => (a === b ? 0 : CHEAP_SUBS[a]?.includes(b) ? 0.5 : 1);

/** Weighted edit distance between two normalised keys (letters+digits). */
export function ocrDistance(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      let best = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + subCost(a[i - 1], b[j - 1]));
      for (const [x, y] of PAIRS) {
        // a has x where b has y (or the other way round)
        if (a.slice(i - x.length, i) === x && b.slice(j - y.length, j) === y && i >= x.length && j >= y.length)
          best = Math.min(best, d[i - x.length][j - y.length] + 0.5);
        if (a.slice(i - y.length, i) === y && b.slice(j - x.length, j) === x && i >= y.length && j >= x.length)
          best = Math.min(best, d[i - y.length][j - x.length] + 0.5);
      }
      d[i][j] = best;
    }
  }
  return d[n][m];
}

export interface BrandCandidate {
  key: string;
  display: string;
  composition: string | null;
  active: boolean;
  sim?: number; // trigram similarity from the database
}

/** Re-rank trigram candidates by OCR-aware distance (relative to length), then by active brand. */
export function rankCandidates(readKey: string, cands: BrandCandidate[], limit = 5): (BrandCandidate & { dist: number })[] {
  return cands
    .map((c) => ({ ...c, dist: ocrDistance(readKey, c.key) / Math.max(readKey.length, c.key.length) }))
    .filter((c) => c.dist <= 0.5) // too different to be a misreading
    .sort((x, y) => x.dist - y.dist || Number(y.active) - Number(x.active) || (y.sim ?? 0) - (x.sim ?? 0))
    .slice(0, limit);
}

export const brandKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
