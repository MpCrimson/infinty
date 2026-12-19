"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, ExternalLink } from "lucide-react";
import { CONTRACT_ID, stellarExpertContractUrl } from "@/lib/stellar";
import { FeatureStorySections } from "@/components/FeatureDiagrams";
import { InfinityBackgroundPathsLayer } from "@/components/ui/background-paths";
import { useWallet } from "@/components/WalletContext";

export default function LandingPage() {
  const { testnetMode } = useWallet();
  return (
    <div className="relative bg-transparent text-white">
      {/* HERO: FULL-BLEED OVER WHITISH-BLACK AURORA + 3-ACT INFINITY FLOWING RIBBONS */}
      <section className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-transparent text-white">
        {/* 3-Act Animated SVG Ribbons: Forward Pass -> Return Pass -> Slow Living Traffic */}
        <InfinityBackgroundPathsLayer />

        {/* Center Steady Editorial Lora Headline (Isolated GPU Layer — Zero Flicker) */}
        <div
          className="relative z-10 flex flex-1 items-center justify-center px-4 pb-12 pt-24 sm:px-6"
          style={{ isolation: "isolate", transform: "translateZ(0)" }}
        >
          <div className="mx-auto max-w-5xl text-center">
            <h1 className="font-serif text-5xl font-normal leading-[1.08] tracking-[-0.03em] text-white sm:text-6xl md:text-7xl lg:text-[76px]">
              <span className="block">One contract that</span>
              <span className="block text-white/80">splits infinitely</span>
            </h1>

            <p className="mx-auto mt-6 max-w-lg text-sm leading-relaxed text-secondary sm:text-base">
              Free memo-less Stellar{" "}
              <span className="font-mono text-white">W...</span> addresses for
              automatic percentage splits and investor waterfalls on Protocol 30
            </p>

            {/* One primary action + one secondary action (Pure Black & White) */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/create"
                prefetch={false}
                className="craft-btn inline-flex h-12 items-center gap-3 rounded-full bg-white pl-6 pr-2 text-sm font-medium text-black hover:bg-white/90"
              >
                <span>Create a payment split</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-white">
                  <ArrowRight strokeWidth={1.5} className="h-4 w-4" />
                </span>
              </Link>
              <Link
                href="/pay/1"
                prefetch={false}
                className="craft-btn inline-flex h-12 items-center gap-3 rounded-full border border-white/25 bg-black/55 pl-6 pr-2 text-sm font-medium text-white backdrop-blur-sm hover:border-white/55 hover:bg-black/75"
              >
                <span>Open live checkout</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white">
                  <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SEQUENTIAL FEATURE SECTIONS */}
      <FeatureStorySections />

      {/* QUIET ON-CHAIN VERIFICATION STRIP */}
      <section className="relative bg-transparent">
        <div className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 border-t border-white/[0.08] pt-12 text-white sm:flex-row sm:items-center">
            <div>
              <h2 className="font-serif text-2xl font-normal tracking-[-0.02em] text-white sm:text-3xl">
                {testnetMode
                  ? "Immutable, asset-pinned, and verified on Stellar Testnet"
                  : "Immutable, asset-pinned, and verified on Stellar"}
              </h2>
              <p className="mt-2 text-sm text-secondary">
                Zero database · 18/18 adversarial Rust security tests passing ·
                Rules lock permanently on creation
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/docs#proof"
                prefetch={false}
                className="craft-btn inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-white/15 px-5 text-xs font-medium text-white hover:border-white/40"
              >
                <span>Read docs &amp; proof</span>
                <ArrowUpRight strokeWidth={1.5} className="h-3.5 w-3.5" />
              </Link>
              {testnetMode && CONTRACT_ID && (
                <a
                  href={stellarExpertContractUrl(CONTRACT_ID)}
                  target="_blank"
                  rel="noreferrer"
                  className="craft-btn inline-flex h-11 shrink-0 items-center gap-2.5 rounded-full border border-white/15 bg-black/40 pl-5 pr-2 font-mono text-xs text-white hover:border-white/35"
                >
                  <span>
                    {CONTRACT_ID.slice(0, 6)}...{CONTRACT_ID.slice(-4)}
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-black">
                    <ExternalLink strokeWidth={1.5} className="h-3.5 w-3.5" />
                  </span>
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* QUIET EDITORIAL FOOTER */}
      <footer className="border-t border-white/[0.08] bg-black/45 text-white backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-muted sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 text-white">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white text-black">
              <LandingLogoMark />
            </span>
            <span className="font-serif text-base text-white">MuxRoute</span>
            <span className="text-muted">
              · Stellar Protocol 30 CAP-84 Router
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/create"
              prefetch={false}
              className="transition-colors duration-150 hover:text-white"
            >
              Create split
            </Link>
            <Link
              href="/splits"
              prefetch={false}
              className="transition-colors duration-150 hover:text-white"
            >
              My splits
            </Link>
            <Link
              href="/docs"
              prefetch={false}
              className="transition-colors duration-150 hover:text-white"
            >
              Docs
            </Link>
            <Link
              href="/proof"
              prefetch={false}
              className="transition-colors duration-150 hover:text-white"
            >
              Proof
            </Link>
            <Link
              href="/pay/1"
              prefetch={false}
              className="transition-colors duration-150 hover:text-white"
            >
              Split demo
            </Link>
            <Link
              href="/pay/4"
              prefetch={false}
              className="transition-colors duration-150 hover:text-white"
            >
              Waterfall demo
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function LandingLogoMark() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7h6l4 10h6" />
      <path d="M4 17h6l4-10h6" />
      <path d="M18 5l2 2-2 2" />
      <path d="M18 15l2 2-2 2" />
    </svg>
  );
}
