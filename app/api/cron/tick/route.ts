import { handle, requireCronSecret } from "@/lib/auth";
import { runTick } from "@/lib/tick";

export const maxDuration = 60;

/** Every minute from cron-job.org (header x-cron-secret). Idempotent. */
export const POST = handle(async (req: Request) => {
  requireCronSecret(req);
  return Response.json(await runTick());
});

export const GET = POST;
