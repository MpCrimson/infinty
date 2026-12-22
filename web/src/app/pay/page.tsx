import { Suspense } from "react";
import CheckoutClient from "./[id]/CheckoutClient";

export default function QueryCheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md rounded-2xl border border-white/[0.08] bg-surface p-10 text-center text-sm text-secondary">
          Loading checkout
        </div>
      }
    >
      <CheckoutClient />
    </Suspense>
  );
}
