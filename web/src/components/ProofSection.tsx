import Link from "next/link";
import { ExternalLink } from "lucide-react";
import {
  CONTRACT_ID,
  XLM_SAC_ID,
  USDC_SAC_ID,
  stellarExpertContractUrl,
  stellarExpertTxUrl,
} from "@/lib/stellar";

const LIVE_CONTRACT =
  CONTRACT_ID || "CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ";

const WASM_HASH =
  "4e449c2bb9c65e976710f45016694195ee540cc66d69501f263a50296fcd9dd1";

const PROOF_TXS = [
  {
    label: "Contract deploy (__constructor)",
    detail: "Sets admin + Ed25519 attester atomically at deployment",
    hash: "48a28642c3575c00161467618f5164908e39f39f49b271206aba968fc0616e1c",
    routeHref: null,
  },
  {
    label: "Demo Route #1 — 80/15/5 XLM Split",
    detail: "Immutable 3-way percentage split pinned to XLM SAC",
    hash: "1b5cdd0400b6ed400691655d86312663268ea5dc42e3cf1d30fe96770d85b647",
    routeHref: "/pay/1",
  },
  {
    label: "Demo Route #2 — Waterfall (20 XLM cap -> 80/20)",
    detail: "Priority recoupment cap before automatic overflow split",
    hash: "6b409ccd0db51903bf11043e1082e3c31f4c5715ad991f84fd9ab9cc0d9ca4dd",
    routeHref: "/pay/2",
  },
  {
    label: "Demo Route #3 — 80/20 USDC Split",
    detail: "Immutable 2-way percentage split pinned to Testnet USDC SAC",
    hash: "3b59ad6579b5ca9ce65ac9b4737ead9d2355bd9385f7b1783b9510b6909e87c1",
    routeHref: "/pay/3",
  },
];

const SECURITY_TESTS = [
  "Dust rounding (remainder stroops assigned to first recipient, zero trapped balance)",
  "Waterfall priority cap + single-transaction partial/full overflow splitting",
  "Invalid route rejection (bps != 10,000, >10 recipients, duplicate or self-contract recipient)",
  "Underpayment (min_amount) and deadline expiry (deadline_ts) enforcement",
  "Push-transfer DoS immunity (failed try_transfer credits Claimable vault + TotalClaimable solvency lock)",
  "Fee-on-transfer balance delta check (bal_after - bal_before == amount)",
  "Native CAP-84 MuxedAddress verification (rejects non-muxed and foreign contract W... addresses)",
  "Ed25519 signature verification, network-ID domain separation, attester rotation, and cross-function replay prevention",
  "Multi-op / multi-token (tx_hash, token, event_index) replay isolation and same-ledger snipe rejection",
  "Stray-payment and wrong-token auto-refunds (refund_stray) plus Path B emergency pause isolation",
];

export function ProofSection({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? "h1" : "h2";

  return (
    <section
      id="proof"
      aria-labelledby="proof-heading"
      className={standalone ? "space-y-10" : "space-y-8 border-t border-white/10 pt-12"}
    >
      <div>
        <Heading
          id="proof-heading"
          className={
            standalone
              ? "font-serif text-4xl font-normal tracking-[-0.03em] text-white sm:text-5xl"
              : "font-serif text-3xl font-normal tracking-[-0.03em] text-white"
          }
        >
          Verifiable on-chain proof
        </Heading>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-secondary sm:text-base">
          Every MuxRoute contract deployment, route creation, and payout is
          publicly verifiable on Stellar Protocol 30 Testnet with zero off-chain
          database.
        </p>
      </div>

      {/* Core On-Chain Identifiers */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-surface">
        <table className="w-full text-left text-sm">
          <tbody className="divide-y divide-white/[0.08]">
            <tr>
              <th className="w-48 px-5 py-3.5 font-medium text-secondary">
                Network
              </th>
              <td className="px-5 py-3.5 font-mono text-xs text-white sm:text-sm">
                Stellar Testnet (Protocol 30 Bell · CAP-84 Muxed Contract Addresses)
              </td>
            </tr>
            <tr>
              <th className="px-5 py-3.5 font-medium text-secondary">
                Contract ID
              </th>
              <td className="px-5 py-3.5 font-mono text-xs text-white break-all">
                <a
                  href={stellarExpertContractUrl(LIVE_CONTRACT)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 underline decoration-white/30 underline-offset-4 hover:decoration-white"
                >
                  <span>{LIVE_CONTRACT}</span>
                  <ExternalLink strokeWidth={1.5} className="h-3.5 w-3.5 shrink-0" />
                </a>
                <span className="ml-3 text-muted">
                  (
                  <a
                    href={`https://lab.stellar.org/r/testnet/contract/${LIVE_CONTRACT}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-white"
                  >
                    Stellar Lab
                  </a>
                  )
                </span>
              </td>
            </tr>
            <tr>
              <th className="px-5 py-3.5 font-medium text-secondary">
                WASM SHA-256
              </th>
              <td className="px-5 py-3.5 font-mono text-xs text-white break-all">
                {WASM_HASH}{" "}
                <span className="text-muted">(20,840 bytes · 14 entrypoints)</span>
              </td>
            </tr>
            <tr>
              <th className="px-5 py-3.5 font-medium text-secondary">
                Supported SACs
              </th>
              <td className="space-y-1 px-5 py-3.5 font-mono text-xs text-secondary break-all">
                <div>
                  <span className="text-white">XLM:</span> {XLM_SAC_ID}
                </div>
                <div>
                  <span className="text-white">USDC:</span> {USDC_SAC_ID}
                </div>
              </td>
            </tr>
            <tr>
              <th className="px-5 py-3.5 font-medium text-secondary">
                Rust Test Suite
              </th>
              <td className="px-5 py-3.5 text-xs text-white sm:text-sm">
                18 / 18 adversarial Soroban tests passing in{" "}
                <code className="font-mono text-xs text-secondary">
                  contracts/mux_route/src/test.rs
                </code>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Verified Testnet Transactions */}
      <div>
        <h3 className="font-serif text-xl font-normal tracking-[-0.02em] text-white">
          Testnet transaction proofs
        </h3>
        <div className="mt-4 divide-y divide-white/[0.08] rounded-2xl border border-white/10 bg-surface">
          {PROOF_TXS.map((tx) => (
            <div
              key={tx.hash}
              className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-white">{tx.label}</div>
                <div className="mt-0.5 text-xs text-secondary">{tx.detail}</div>
                <div className="mt-1 font-mono text-xs text-muted break-all">
                  {tx.hash}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {tx.routeHref && (
                  <Link
                    href={tx.routeHref}
                    prefetch={false}
                    className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/40"
                  >
                    Open checkout
                  </Link>
                )}
                <a
                  href={stellarExpertTxUrl(tx.hash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/40"
                >
                  <span>Stellar Expert</span>
                  <ExternalLink strokeWidth={1.5} className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Security Test Coverage */}
      <div>
        <h3 className="font-serif text-xl font-normal tracking-[-0.02em] text-white">
          Adversarial security checks (18 / 18 passing)
        </h3>
        <ul className="mt-4 grid gap-2.5 text-sm text-secondary sm:grid-cols-2">
          {SECURITY_TESTS.map((item) => (
            <li
              key={item}
              className="rounded-xl border border-white/[0.08] bg-surface/80 px-4 py-3 leading-relaxed"
            >
              {item}
            </li>
          ))}
        </ul>
      </div>

      {/* Machine-Readable Summary for AI Agents */}
      <div>
        <h3 className="font-serif text-xl font-normal tracking-[-0.02em] text-white">
          Machine-readable protocol manifest
        </h3>
        <pre className="mt-3 overflow-x-auto rounded-2xl border border-white/10 bg-[#0A0A0D] p-5 font-mono text-xs leading-relaxed text-secondary">
{JSON.stringify(
  {
    name: "MuxRoute",
    purpose:
      "Programmable CAP-84 muxed contract address (W...) payment router on Stellar Protocol 30",
    network: "Stellar Testnet (Protocol 30 Bell)",
    contract_id: LIVE_CONTRACT,
    wasm_sha256: WASM_HASH,
    rpc_url: "https://soroban-testnet.stellar.org",
    modes: ["percentage_split (1-10 recipients, 10000 bps)", "waterfall (priority cap + overflow split)"],
    guarantees: [
      "one contract issues unlimited free memo-less W... addresses",
      "immutable pinned-asset routes",
      "try_transfer push-DoS fallback to Claimable vault",
      "stray and wrong-token auto-refunds via refund_stray",
      "zero off-chain database",
    ],
    routes: {
      landing: "/",
      create: "/create",
      explorer: "/splits",
      checkout: "/pay/[id]",
      share: "/share/[id]",
      docs: "/docs",
      proof: "/proof",
      llms_txt: "/llms.txt",
    },
  },
  null,
  2
)}
        </pre>
      </div>
    </section>
  );
}
