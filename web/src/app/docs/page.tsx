import type { Metadata } from "next";
import Link from "next/link";
import { ProofSection } from "@/components/ProofSection";

export const metadata: Metadata = {
  title: "Docs & Proof — MuxRoute",
  description:
    "Architecture, smart contract API, security invariants, and verifiable Stellar Protocol 30 Testnet proof for MuxRoute.",
};

const ENTRYPOINTS = [
  {
    fn: "create_route(owner, token, kind: Split | Waterfall, min_amount, deadline_ts) -> u64",
    desc: "Registers an immutable 1-10 recipient percentage split (10,000 bps) or priority waterfall pinned to one token SAC and returns its mux_id for W... encoding.",
  },
  {
    fn: "deposit_to_muxed(from, to: MuxedAddress, amount)",
    desc: "Path A (100% trustless): verifies to.address() == current contract, parses to.id() natively in Rust, checks exact received delta, and routes funds atomically.",
  },
  {
    fn: "deposit_and_route(from, mux_id, amount)",
    desc: "Path A companion entrypoint accepting an explicit u64 mux_id with identical atomic routing and fee-on-transfer protection.",
  },
  {
    fn: "sweep_muxed(tx_hash, event_index, tx_ledger, tx_ts, mux_id, from, amount, expiry_ts, sig)",
    desc: "Path B: routes direct external W... transfers within 30 days using an Ed25519 attestation verified against canonical Stellar RPC events.",
  },
  {
    fn: "refund_stray(tx_hash, event_index, tx_ledger, token, mux_id, from, amount, expiry_ts, sig)",
    desc: "Bounces funds sent to unused W... IDs, wrong tokens, or pre-creation ledgers back to the original sender within 30 days.",
  },
  {
    fn: "claim(recipient, token) -> i128",
    desc: "Lets any recipient withdraw funds held in the Push-DoS fallback Claimable vault once their trustline is active.",
  },
  {
    fn: "get_route(mux_id) / get_route_count() / get_claimable(addr, token) / is_event_swept(tx_hash, token, event_index)",
    desc: "Read-only contract inspection entrypoints queried directly by the frontend and verifier over Stellar RPC.",
  },
];

export default function DocsPage() {
  return (
    <article className="space-y-12 text-white">
      {/* Header + Jump Anchors */}
      <header className="space-y-4">
        <h1 className="font-serif text-4xl font-normal tracking-[-0.03em] text-white sm:text-5xl">
          MuxRoute documentation
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-secondary sm:text-base">
          Technical reference and on-chain proof for MuxRoute — a single
          Soroban smart contract on Stellar Protocol 30 that issues unlimited
          free, memo-less <code className="font-mono text-white">W...</code>{" "}
          payment addresses for automatic percentage splits and investor
          waterfalls.
        </p>

        <nav
          aria-label="Documentation sections"
          className="flex flex-wrap items-center gap-2 pt-2 text-xs"
        >
          {[
            { href: "#overview", label: "Overview" },
            { href: "#paths", label: "Path A & Path B" },
            { href: "#api", label: "Contract API" },
            { href: "#security", label: "Security & limits" },
            { href: "#proof", label: "On-chain proof" },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-secondary transition-colors hover:border-white/40 hover:text-white"
            >
              {item.label}
            </a>
          ))}
          <Link
            href="/proof"
            prefetch={false}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-secondary transition-colors hover:border-white/40 hover:text-white"
          >
            Standalone /proof
          </Link>
        </nav>
      </header>

      {/* 1. Overview */}
      <section id="overview" className="space-y-4 border-t border-white/10 pt-10">
        <h2 className="font-serif text-3xl font-normal tracking-[-0.03em] text-white">
          What MuxRoute does
        </h2>
        <p className="max-w-3xl text-sm leading-relaxed text-secondary sm:text-base">
          Before Stellar Protocol 30 (CAP-84), splitting revenue across teams,
          creators, or investors required either deploying a separate smart
          contract per split or asking payers to type an error-prone Memo.
          MuxRoute deploys one self-tested Soroban contract (18 adversarial Rust
          tests) and encodes each route ID directly inside a native Protocol 30
          muxed contract address (
          <code className="font-mono text-white">W...</code>).
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <h3 className="text-sm font-medium text-white">Zero-memo W... IDs</h3>
            <p className="mt-2 text-xs leading-relaxed text-secondary">
              Unlimited virtual deposit addresses backed by one contract with
              zero per-route deployment rent.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <h3 className="text-sm font-medium text-white">
              Splits &amp; waterfalls
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-secondary">
              Route incoming XLM or USDC by fixed percentages (1-10 wallets,
              10,000 bps) or fill a priority cap before splitting overflow.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <h3 className="text-sm font-medium text-white">
              Database-free &amp; atomic
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-secondary">
              All routing rules live permanently in Soroban Persistent storage;
              Path A holds zero balance between transactions while Path B holds
              direct sends briefly until swept or refunded within 30 days.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Path A vs Path B */}
      <section id="paths" className="space-y-4 border-t border-white/10 pt-10">
        <h2 className="font-serif text-3xl font-normal tracking-[-0.03em] text-white">
          Two settlement paths
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-surface p-6">
            <h3 className="text-base font-medium text-white">
              Path A — 1-click atomic checkout (deposit_to_muxed)
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              100% trustless. The payer invokes{" "}
              <code className="font-mono text-xs text-white">
                deposit_to_muxed
              </code>{" "}
              passing a native CAP-84{" "}
              <code className="font-mono text-xs text-white">MuxedAddress</code>.
              Rust verifies the target contract matches itself, extracts{" "}
              <code className="font-mono text-xs text-white">to.id()</code>,
              pulls funds, and distributes every share in the same ledger (~5s).
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-6">
            <h3 className="text-base font-medium text-white">
              Path B — Direct W... sweep &amp; stray refund
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              Works for wallets that send straight to a{" "}
              <code className="font-mono text-xs text-white">W...</code> address
              without invoking the contract. Because Stellar SAC{" "}
              <code className="font-mono text-xs text-white">transfer()</code>{" "}
              has no receive hook,{" "}
              <code className="font-mono text-xs text-white">
                /api/verify-muxed
              </code>{" "}
              reads canonical RPC events and signs an Ed25519 attestation so{" "}
              <code className="font-mono text-xs text-white">sweep_muxed</code>{" "}
              or{" "}
              <code className="font-mono text-xs text-white">refund_stray</code>{" "}
              can settle or bounce funds safely.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Contract API */}
      <section id="api" className="space-y-4 border-t border-white/10 pt-10">
        <h2 className="font-serif text-3xl font-normal tracking-[-0.03em] text-white">
          Soroban contract entrypoints
        </h2>
        <div className="divide-y divide-white/[0.08] rounded-2xl border border-white/10 bg-surface">
          {ENTRYPOINTS.map((ep) => (
            <div key={ep.fn} className="px-5 py-4">
              <code className="block font-mono text-xs text-white break-all sm:text-sm">
                {ep.fn}
              </code>
              <p className="mt-1.5 text-xs leading-relaxed text-secondary sm:text-sm">
                {ep.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Security & Honest Limitations */}
      <section id="security" className="space-y-4 border-t border-white/10 pt-10">
        <h2 className="font-serif text-3xl font-normal tracking-[-0.03em] text-white">
          Security invariants and limitations
        </h2>
        <ul className="space-y-2.5 text-sm leading-relaxed text-secondary">
          <li>
            <strong className="font-medium text-white">
              Atomic deployment &amp; immutable rules:
            </strong>{" "}
            Admin and attester keys are set inside{" "}
            <code className="font-mono text-xs text-white">__constructor</code>.
            Routes lock permanently at creation with one pinned token SAC.
          </li>
          <li>
            <strong className="font-medium text-white">
              Push-DoS immunity &amp; solvency isolation:
            </strong>{" "}
            Failed recipient transfers credit{" "}
            <code className="font-mono text-xs text-white">Claimable</code> and
            increment{" "}
            <code className="font-mono text-xs text-white">TotalClaimable</code>.
            Sweeps strictly enforce{" "}
            <code className="font-mono text-xs text-white">
              amount &lt;= balance - TotalClaimable
            </code>
            .
          </li>
          <li>
            <strong className="font-medium text-white">
              Replay &amp; snipe defense:
            </strong>{" "}
            Sweeps track{" "}
            <code className="font-mono text-xs text-white">
              (tx_hash, token, event_index)
            </code>
            , bind network ID into every signature, and enforce{" "}
            <code className="font-mono text-xs text-white">
              tx_ledger &gt; route.created_ledger
            </code>
            .
          </li>
          <li>
            <strong className="font-medium text-white">
              Transparent limitations:
            </strong>{" "}
            Live on Stellar Testnet only. Static previews (such as GitHub Pages)
            support Path A, route creation, and live RPC inspection; Path B
            attestations via{" "}
            <code className="font-mono text-xs text-white">
              /api/verify-muxed
            </code>{" "}
            require a Node.js host (localhost or Vercel).
          </li>
        </ul>
      </section>

      {/* 5. Embedded Verifiable Proof Section (#proof) */}
      <ProofSection />
    </article>
  );
}
