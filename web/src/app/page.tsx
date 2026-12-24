"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { FeatureStorySections } from "@/components/FeatureDiagrams";
import { InfinityBackgroundPathsLayer } from "@/components/ui/background-paths";
import { AsciiInfinityLogo } from "@/components/AsciiInfinityLogo";
import BeamWordmarkFooter from "@/components/ui/beam-wordmark-footer";

export default function LandingPage() {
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

      {/* LIGHT BEAM WORDMARK FOOTER */}
      <BeamWordmarkFooter
        brand="Refract"
        wordmark="Refract"
        company="Refract"
        year={2026}
        logo={
          <div className="flex items-center gap-2.5">
            <AsciiInfinityLogo />
            <span className="font-serif text-lg font-normal tracking-[-0.02em] text-white">
              Refract
            </span>
          </div>
        }
        socials={[]}
        credits={[]}
        columns={[
          {
            title: "App",
            links: [
              { label: "Create split", href: "/create" },
              { label: "My splits", href: "/splits" },
              { label: "Split checkout", href: "/pay/1" },
              { label: "Waterfall checkout", href: "/pay/4" },
            ],
          },
          {
            title: "Protocol",
            links: [
              { label: "Documentation", href: "/docs" },
              { label: "On-chain proof", href: "/proof" },
            ],
          },
        ]}
        background="#050507"
        ink="#ffffff"
        muted="#8e8e98"
        accent="#e4e4e7"
        wordTop="#323238"
        wordFoot="#08080a"
        fontSans="var(--font-inter), ui-sans-serif, system-ui, sans-serif"
        wordFont="var(--font-lora), Georgia, serif"
        wordWeight={400}
        cut={0.08}
      />
    </div>
  );
}
