// Small text normalisation helpers shared by the deterministic parsers.

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Convert Devanagari digits (०-९) to ASCII digits. */
export function asciiDigits(s: string): string {
  return s.replace(/[०-९]/g, (c) => String(DEVANAGARI_DIGITS.indexOf(c)));
}

/** Unicode fractions → ASCII ("½" → "1/2"). */
export function asciiFractions(s: string): string {
  return s.replace(/½/g, "1/2").replace(/¼/g, "1/4").replace(/¾/g, "3/4");
}

/** Lowercase, unify dashes/nukta variants, collapse whitespace. */
export function normalise(s: string): string {
  return asciiFractions(asciiDigits(s))
    .normalize("NFC")
    .replace(/[–—−]/g, "-")
    .replace(/\u093C/g, "") // drop nukta so ज़ == ज, फ़ == फ
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
