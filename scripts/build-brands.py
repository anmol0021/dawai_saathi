# Builds a compact brand index from the MIT-licensed "Indian Medicine Dataset"
# (github.com/junioralive/Indian-Medicine-Dataset, DATA/indian_medicine_data.csv).
# Usage: python -I scripts/build-brands.py <path/to/indian_medicine_data.csv> <out.tsv>
# Output columns: key \t display \t composition \t active   (key = brand lowercased, letters+digits only)
import csv, re, sys
from collections import Counter, defaultdict

FORM_WORDS = r"(tablets?|tab|capsules?|cap|syrups?|suspension|injection|inj|cream|ointment|gel|drops?|eye|ear|nasal|spray|inhaler|rotacaps?|respules?|powder|sachet|lotion|solution|oral|liquid|kit|soap|shampoo|granules|infusion|vial|pen|cartridge|patch|suppository|dry|mouthwash|lozenges?|jelly|paste|emulsion|elixir|linctus|serum|face|wash|bar|dusting)"

def brand_of(name: str) -> str:
    # brand = words before the first form word or first token that starts with a digit
    words = re.split(r"\s+", name.strip())
    out = []
    for w in words:
        if re.match(r"^\d", w) or re.fullmatch(FORM_WORDS, w, flags=re.I):
            break
        out.append(w)
    return " ".join(out).strip(" -") or words[0]

def key_of(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())

def generic_names(comp1: str, comp2: str) -> str:
    parts = [p for p in (comp1 or "", comp2 or "") if p.strip()]
    names = [re.sub(r"\s*\(.*?\)\s*", "", p).strip() for p in parts]
    return " + ".join(n for n in names if n)[:80]

src, dst = sys.argv[1], sys.argv[2]
display = defaultdict(Counter)
comp = defaultdict(Counter)
active = defaultdict(bool)
with open(src, encoding="utf8", errors="replace", newline="") as f:
    for r in csv.DictReader(f):
        name = (r.get("name") or "").strip()
        if not name:
            continue
        b = brand_of(name)
        k = key_of(b)
        if len(k) < 3:
            continue
        display[k][b] += 1
        comp[k][generic_names(r.get("short_composition1"), r.get("short_composition2"))] += 1
        if (r.get("Is_discontinued") or "").upper() != "TRUE":
            active[k] = True
with open(dst, "w", encoding="utf8", newline="") as out:
    for k in sorted(display):
        d = display[k].most_common(1)[0][0].replace("\t", " ")
        c = comp[k].most_common(1)[0][0].replace("\t", " ")
        out.write(f"{k}\t{d}\t{c}\t{1 if active[k] else 0}\n")
print("brands:", len(display))
