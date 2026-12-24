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

const fuse = new Fuse(CATALOG, {
  keys: [
    { name: "brands", weight: 0.6 },
    { name: "generic", weight: 0.4 },
  ],
  includeScore: true,
  threshold: 0.35, // 0 = exact, 1 = anything
  ignoreLocation: true,
  minMatchCharLength: 3,
});

/** Strip prefixes like "Tab.", "Cap", "Syp" and strengths before matching. */
export function cleanName(name: string): string {
  return name
    .replace(/\b(tab|tabs|tablet|cap|caps|capsule|syp|syr|syrup|inj|injection|oint|gel|drops?)\b\.?/gi, " ")
    .replace(/\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s+\-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface CatalogMatch {
  item: CatalogItem;
  score: number; // 0 best .. 1 worst
}

export function matchMedicine(name: string | null | undefined): CatalogMatch | null {
  if (!name) return null;
  const q = cleanName(name);
  if (q.length < 3) return null;
  const [best] = fuse.search(q, { limit: 1 });
  if (!best || best.score === undefined) return null;
  return { item: best.item, score: best.score };
}

export function searchCatalog(q: string, limit = 8): CatalogItem[] {
  if (q.trim().length < 2) return [];
  return fuse.search(cleanName(q) || q, { limit }).map((r) => r.item);
}
