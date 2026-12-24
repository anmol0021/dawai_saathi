import { Suspense } from "react";
import { ParentToday } from "@/components/ParentToday";

/** Opened from a push notification: same Today screen, focused on that dose's slot. */
export default async function DosePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <ParentToday focusDoseId={id} />
    </Suspense>
  );
}
