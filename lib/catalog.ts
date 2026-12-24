import Fuse from "fuse.js";
import catalog from "@/data/medicineCatalog.json";

export interface CatalogItem {
  generic: string;
  brands: string[];
  name_hi: string;
  form: string;
  strengths: string[];
  class: string;
}

export const CATALOG: CatalogItem[] = catalog.items as CatalogItem[];

/** Only accept fuzzy matches this close (0 = identical). Tuned on real prescriptions:
 *  "Glycornet"→Metformin scores 0.18 (accept), "Uroxomy"→Levothyroxine 0.29 (reject). */
export const FUZZY_MAX_SCORE = 0.25;

const fuse = new Fuse(CATALOG, {
  keys: [
    { name: "brands", weight: 0.6 },
    { name: "generic", weight: 0.4 },
  ],
  includeScore: true,
  threshold: 0.6, // search loosely, then apply our own stricter cut-off below
  ignoreLocation: true,
  ignoreFieldNorm: true,
  minMatchCharLength: 3,
});

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Strip prefixes like "Tab.", "Cap", "Syp", strengths, bare numbers and release suffixes before matching. */
export function cleanName(name: string): string {
  return name
    .replace(/\b(tab|tabs|tablet|cap|caps|capsule|syp|syr|syrup|inj|injection|oint|gel|drops?)\b\.?/gi, " ")
    .replace(/\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)\b/gi, " ")
    .replace(/(^|\s)\d+(\.\d+)?(?=\s|$)/g, " ") // "Dolo 650" → "Dolo"
    .replace(/\b(cr|sr|er|xl|xr|od|md|ds|dt|mr|forte|plus)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s+\-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Exact lookup: normalised brand / generic → item. "Telvas-H" → "telvash".
const EXACT = new Map<string, CatalogItem>();
for (const item of CATALOG) {
  for (const b of item.brands) EXACT.set(norm(b), item);
  EXACT.set(norm(item.generic), item);
}

export interface CatalogMatch {
  item: CatalogItem;
  score: number; // 0 best .. FUZZY_MAX_SCORE
  exact: boolean;
}

export function matchMedicine(name: string | null | undefined): CatalogMatch | null {
  if (!name) return null;
  const q = cleanName(name);
  if (q.length < 3) return null;
  // 1) exact brand/generic: whole cleaned name, then the first word ("Glycomet XR" → "glycomet")
  for (const key of [norm(q), norm(q.split(" ")[0])]) {
    const hit = key.length >= 3 ? EXACT.get(key) : undefined;
    if (hit) return { item: hit, score: 0, exact: true };
  }
  // 2) strict fuzzy (tolerates AI typos like "Glycornet"): long enough, close enough, same first letter
  if (norm(q).length < 4) return null;
  const [best] = fuse.search(q, { limit: 1 });
  if (!best || best.score === undefined || best.score > FUZZY_MAX_SCORE) return null;
  const first = norm(q)[0];
  const names = [...best.item.brands, best.item.generic].map(norm);
  if (!names.some((n) => n[0] === first)) return null;
  return { item: best.item, score: best.score, exact: false };
}

export function searchCatalog(q: string, limit = 8): CatalogItem[] {
  if (q.trim().length < 2) return [];
  return fuse.search(cleanName(q) || q, { limit }).map((r) => r.item);
}
