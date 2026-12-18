import { Suspense } from "react";
import ShareClient from "./ShareClient";

export function generateStaticParams() {
  return Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1) }));
}

export default function SharePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md rounded-2xl border border-white/[0.09] bg-surface p-10 text-center text-sm text-secondary">
          Loading share kit
        </div>
      }
    >
      <ShareClient />
    </Suspense>
  );
}
