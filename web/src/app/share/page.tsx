import { Suspense } from "react";
import ShareClient from "./[id]/ShareClient";

export default function QuerySharePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md rounded-2xl border border-white/[0.08] bg-surface p-10 text-center text-sm text-secondary">
          Loading share page
        </div>
      }
    >
      <ShareClient />
    </Suspense>
  );
}
