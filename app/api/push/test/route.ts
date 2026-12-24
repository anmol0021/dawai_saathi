import { handle, requireMember } from "@/lib/auth";
import { sendPush } from "@/lib/push";
import { asLang, t } from "@/lib/i18n";

/** Send a test notification to the calling member's own devices. */
export const POST = handle(async (req: Request) => {
  const me = await requireMember(req);
  const lang = asLang(me.language);
  const r = await sendPush([me.id], {
    title: t(lang, "app_name"),
    body: lang === "hi" ? "✅ सूचना ठीक से काम कर रही है।" : "✅ Notifications are working.",
    url: `/${me.role}`,
    tag: "test",
    lang,
  });
  return Response.json(r);
});
