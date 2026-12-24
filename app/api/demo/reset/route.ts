import { handle, requireDemoKey } from "@/lib/auth";
import { ensureDemoFamily, resetDemoFamily } from "@/lib/seed";

export const maxDuration = 60;

export const POST = handle(async (req: Request) => {
  const body = await req.json().catch(() => ({}));
  requireDemoKey(req, body.key);
  const id = await ensureDemoFamily();
  await resetDemoFamily(id);
  return Response.json({ ok: true });
});
