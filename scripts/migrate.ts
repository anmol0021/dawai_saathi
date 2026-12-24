// Applies supabase/schema.sql and creates the private "photos" bucket.
// Usage: npm run migrate   (reads .env.local)
import { config } from "dotenv";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

/** Passwords may contain '@', ':' or '#'; URL-encode the password part (between the first ':' after the scheme and the LAST '@'). */
function encodePassword(url: string): string {
  const m = url.match(/^(postgres(?:ql)?:\/\/[^:/]+:)(.*)@([^@]+)$/);
  if (!m) return url;
  const [, head, pass, tail] = m;
  return `${head}${encodeURIComponent(decodeURIComponent(pass))}@${tail}`;
}

async function main() {
  const dbUrl = process.env.SUPABASE_DB_URL;
  if (!dbUrl) throw new Error("SUPABASE_DB_URL missing in .env.local");
  const sql = postgres(encodePassword(dbUrl), { ssl: "require", max: 1, onnotice: () => {} });
  await sql.unsafe(readFileSync("supabase/schema.sql", "utf8"));
  const tables = await sql`select table_name from information_schema.tables where table_schema='public' order by 1`;
  console.log("tables:", tables.map((t) => t.table_name).join(", "));
  await sql.end();

  const sb = createClient(process.env.SUPABASE_URL!.trim().replace(/\/(rest\/v1\/?)?$/, "").replace(/\/+$/, ""), process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: buckets } = await sb.storage.listBuckets();
  if (!buckets?.some((b) => b.name === "photos")) {
    const { error } = await sb.storage.createBucket("photos", { public: false, fileSizeLimit: "5MB" });
    if (error) throw error;
    console.log("created bucket photos");
  } else console.log("bucket photos exists");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
