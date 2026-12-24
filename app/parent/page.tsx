import { Suspense } from "react";
import { ParentToday } from "@/components/ParentToday";

export default function ParentPage() {
  return (
    <Suspense>
      <ParentToday />
    </Suspense>
  );
}
