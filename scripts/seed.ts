// Creates (or resets) the synthetic demo family. Usage: npm run seed
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const { ensureDemoFamily, resetDemoFamily } = await import("../lib/seed");
  const id = await ensureDemoFamily();
  await resetDemoFamily(id);
  console.log("demo family ready:", id, "(code 246810)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
