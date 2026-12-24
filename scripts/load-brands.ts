// Loads the brand index TSV (from scripts/build-brands.py) into Supabase.
// Usage: npx tsx scripts/load-brands.ts <brands.tsv>
import { config } from "dotenv";
import { readFileSync } from "node:fs";
import postgres from "postgres";

config({ path: ".env.local" });

function encodePassword(url: string): string {
  const m = url.match(/^(postgres(?:ql)?:\/\/[^:/]+:)(.*)@([^@]+)$/);
  return m ? `${m[1]}${encodeURIComponent(decodeURIComponent(m[2]))}@${m[3]}` : url;
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: load-brands.ts <brands.tsv>");
  const rows = readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [key, display, composition, active] = l.split("\t");
      return { key, display, composition: composition || null, active: active === "1" };
    });
  const sql = postgres(encodePassword(process.env.SUPABASE_DB_URL!), { ssl: "require", max: 1, onnotice: () => {} });
  const CHUNK = 5000;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    await sql`insert into med_brands ${sql(part, "key", "display", "composition", "active")}
      on conflict (key) do update set display = excluded.display, composition = excluded.composition, active = excluded.active`;
    process.stdout.write(`\r${Math.min(i + CHUNK, rows.length)}/${rows.length}`);
  }
  const [{ count }] = await sql`select count(*)::int as count from med_brands`;
  console.log(`\nmed_brands rows: ${count}`);
  const test = await sql`select * from match_brands('glycornet', 3)`;
  console.log("match_brands('glycornet'):", test.map((t) => `${t.display} (${Number(t.sim).toFixed(2)})`).join(", "));
  await sql.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
