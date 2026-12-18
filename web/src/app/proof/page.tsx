import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ProofSection } from "@/components/ProofSection";

export const metadata: Metadata = {
  title: "On-Chain Proof — MuxRoute",
  description:
    "Verifiable Stellar Protocol 30 Testnet contract ID, WASM hash, transaction proofs, and security audit coverage for MuxRoute.",
};

export default function ProofPage() {
  return (
    <article className="space-y-8 text-white">
      <div>
        <Link
          href="/docs"
          prefetch={false}
          className="inline-flex items-center gap-2 text-xs text-secondary transition-colors hover:text-white"
        >
          <ArrowLeft strokeWidth={1.5} className="h-3.5 w-3.5" />
          <span>Back to full documentation</span>
        </Link>
      </div>

      <ProofSection standalone />
    </article>
  );
}
