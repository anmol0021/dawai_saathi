import { handle, requireCronSecret } from "@/lib/auth";
import { runDaily } from "@/lib/daily";

export const maxDuration = 60;

/** Once a day from Vercel cron (Authorization: Bearer CRON_SECRET): extend schedules, expiry scan. */
export const GET = handle(async (req: Request) => {
  requireCronSecret(req);
  return Response.json(await runDaily());
});
