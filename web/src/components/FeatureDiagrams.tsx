"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  MotionValue,
} from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { CONTRACT_ID, encodeMuxedContractAddress } from "@/lib/stellar";
import { DeckGoldDriftLines } from "@/components/AmbientBackdrop";

const FALLBACK_CONTRACT =
  "CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ";

const TOTAL_CARDS = 6;

function AnimatedFrame({ children }: { children: React.ReactNode }) {
  const [replayKey, setReplayKey] = useState(0);

  return (
    <div
      onMouseEnter={() => setReplayKey((k) => k + 1)}
      className="rounded-2xl border border-white/[0.08] bg-[#0A0A0D] p-5 transition-colors duration-200 hover:border-white/[0.16] sm:p-7"
    >
      <div key={replayKey} className="overflow-hidden">
        {children}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-2.5 font-mono text-[11px] text-muted">
        <span>Live protocol mechanism</span>
        <span>Hover to replay</span>
      </div>
    </div>
  );
}

interface DeckCardProps {
  id: string;
  index: number;
  progress: MotionValue<number>;
  stepLabel: string;
  title: string;
  description: React.ReactNode;
  actionTitle: string;
  actionSub: string;
  actionHref: string;
  controls?: React.ReactNode;
  visual: React.ReactNode;
}

/**
 * Single sticky card inside the 6-card stacking deck.
 * Layout: top-left copy + controls, right animated mechanism, bottom-right inset action tab.
 * Scroll behavior: pins cleanly as the next card glides up over it while subtly scaling back.
 */
function DeckCard({
  id,
  index,
  progress,
  stepLabel,
  title,
  description,
  actionTitle,
  actionSub,
  actionHref,
  controls,
  visual,
}: DeckCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const isLast = index === TOTAL_CARDS - 1;
  const start = index / TOTAL_CARDS;
  const targetScale = 1 - (TOTAL_CARDS - 1 - index) * 0.022;
  const targetDim = Math.min(0.32, (TOTAL_CARDS - 1 - index) * 0.065);

  const scale = useTransform(progress, [start, 1], [1, targetScale]);
  const dimOpacity = useTransform(progress, [start, 1], [0, targetDim]);

  // Incrementing sticky top offset makes every earlier card peek cleanly above the active card.
  const stickyTopPx = 82 + index * 18;

  return (
    <motion.article
      id={id}
      style={
        prefersReducedMotion
          ? { zIndex: index + 1 }
          : {
              top: `${stickyTopPx}px`,
              zIndex: index + 1,
              scale,
              transformOrigin: "top center",
            }
      }
      className="relative flex min-h-[540px] flex-col justify-between overflow-hidden rounded-[24px] border border-white/[0.13] bg-surface shadow-[0_-10px_40px_-12px_rgba(0,0,0,0.85),0_28px_72px_-24px_rgba(0,0,0,0.92)] lg:sticky lg:min-h-[600px]"
    >
      {/* Subtle depth veil when covered by newer cards in the deck */}
      {!prefersReducedMotion && !isLast && (
        <motion.div
          aria-hidden="true"
          style={{ opacity: dimOpacity }}
          className="pointer-events-none absolute inset-0 z-20 bg-black"
        />
      )}

      {/* Main Card Body: Top-Left Copy & Controls | Right Live Animation */}
      <div className="relative z-10 grid flex-1 items-start gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-14 lg:pb-24">
        <div className="min-w-0 lg:col-span-6">
          <div className="flex items-center gap-3 font-mono text-xs text-muted">
            <span className="text-white">
              0{index + 1} / 0{TOTAL_CARDS}
            </span>
            <span className="text-white/20">·</span>
            <span>{stepLabel}</span>
          </div>

          <h2 className="mt-4 font-serif text-3xl font-normal tracking-[-0.03em] text-white sm:text-4xl lg:text-[44px] lg:leading-[1.08]">
            {title}
          </h2>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-secondary sm:text-base">
            {description}
          </p>

          {controls && <div className="mt-6">{controls}</div>}
        </div>

        <div className="min-w-0 self-center lg:col-span-6">{visual}</div>
      </div>

      {/* Bottom-Right Architectural Corner Action Tab */}
      <div className="relative z-10 flex justify-end border-t border-white/[0.08] bg-elevated lg:absolute lg:bottom-0 lg:right-0 lg:rounded-tl-2xl lg:border-l">
        <Link
          href={actionHref}
          prefetch={false}
          className="group flex w-full items-center justify-between gap-5 px-5 py-3.5 transition-colors duration-150 hover:bg-white/[0.04] lg:w-auto"
        >
          <div className="text-left">
            <div className="text-sm font-medium text-white">{actionTitle}</div>
            <div className="font-mono text-xs text-muted">{actionSub}</div>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-black transition-transform duration-150 group-hover:-translate-y-0.5">
            <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
          </span>
        </Link>
      </div>
    </motion.article>
  );
}

export function FeatureStorySections() {
  const deckRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: deckRef,
    offset: ["start start", "end end"],
  });

  // Card 01 interactive W-address generator state
  const [previewId, setPreviewId] = useState("1042");
  const computedW = useMemo(() => {
    const cid = CONTRACT_ID || FALLBACK_CONTRACT;
    const digits = previewId.replace(/[^0-9]/g, "");
    const safeId = digits ? BigInt(digits.slice(0, 15)) : 1n;
    try {
      return encodeMuxedContractAddress(cid, safeId);
    } catch {
      return encodeMuxedContractAddress(FALLBACK_CONTRACT, 1n);
    }
  }, [previewId]);
  const sharedPrefix = computedW.slice(0, 56);
  const uniqueSuffix = computedW.slice(56);

  // Card 03 interactive Percentage Split simulator state
  const [splitAmount, setSplitAmount] = useState(100);
  const splitArtist = splitAmount * 0.8;
  const splitProducer = splitAmount * 0.15;
  const splitPlatform = splitAmount * 0.05;

  // Card 04 interactive Investor Waterfall simulator state
  const WF_CAP = 500;
  const [wfAmount, setWfAmount] = useState(600);
  const wfPrio = Math.min(wfAmount, WF_CAP);
  const wfOverflow = Math.max(0, wfAmount - WF_CAP);
  const wfArtist = wfOverflow * 0.8;
  const wfStudio = wfOverflow * 0.2;
  const wfCapReached = wfOverflow > 0;

  return (
    <section
      ref={deckRef}
      aria-label="Protocol features"
      className="relative py-12 sm:py-20"
    >
      {/* Seamless monochrome continuation from Hero (transparent at top seam -> subtle tonal shift lower down) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          backgroundImage:
            "linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0) 34%, rgba(255, 255, 255, 0.04) 68%, rgba(255, 255, 255, 0.02) 88%, rgba(0, 0, 0, 0) 100%)",
        }}
      />

      {/* Second half of deck background: trackless random left-to-right gold filaments */}
      <DeckGoldDriftLines />

      <div className="relative z-10 mx-auto max-w-[1320px] space-y-10 px-4 pb-10 sm:px-6 lg:space-y-[26vh] lg:px-8 lg:pb-16">
        {/* 01 — One Contract, Unlimited W... Addresses */}
        <DeckCard
          id="addresses"
          index={0}
          progress={scrollYProgress}
          stepLabel="Protocol 30 CAP-84"
          title="One contract, millions of deposit addresses"
          description={
            <>
              MuxRoute deploys once on Stellar Protocol 30 and assigns every
              route a free, unique{" "}
              <span className="font-mono text-white">W...</span> address. Each
              address embeds its route ID inside the key with zero contract
              deploy fees and zero memos for payers to forget.
            </>
          }
          actionTitle="Inspect live W-addresses"
          actionSub="muxroute / splits"
          actionHref="/splits"
          controls={
            <div className="rounded-xl border border-white/[0.08] bg-[#0A0A0D] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-secondary">
                  Preview any virtual address ID
                </span>
                <div className="flex items-center gap-1.5">
                  {["1", "42", "1042", "1000000"].map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPreviewId(id)}
                      className={`craft-btn rounded-md border px-2 py-1 font-mono text-xs tabular-nums ${
                        previewId === id
                          ? "border-white bg-white font-medium text-black"
                          : "border-white/10 bg-surface text-secondary hover:border-white/25 hover:text-white"
                      }`}
                    >
                      #{id}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <label htmlFor="preview-mux-id" className="sr-only">
                  Route ID
                </label>
                <span className="font-mono text-xs text-muted">ID #</span>
                <input
                  id="preview-mux-id"
                  type="text"
                  inputMode="numeric"
                  value={previewId}
                  onChange={(e) =>
                    setPreviewId(
                      e.target.value.replace(/[^0-9]/g, "").slice(0, 12)
                    )
                  }
                  className="w-28 rounded-lg border border-white/15 bg-surface px-3 py-1 font-mono text-xs tabular-nums text-white focus:border-white focus:outline-none"
                />
                <span className="font-mono text-xs text-muted">
                  Real CAP-84 key
                </span>
              </div>

              <div className="mt-3 break-all rounded-lg border border-white/[0.08] bg-surface px-3 py-2 font-mono text-xs leading-relaxed">
                <span className="text-muted">{sharedPrefix}</span>
                <span className="rounded bg-white/15 px-1 font-medium text-white">
                  {uniqueSuffix}
                </span>
              </div>
            </div>
          }
          visual={
            <AnimatedFrame>
              <svg
                viewBox="0 0 380 180"
                className="h-64 w-full sm:h-72 lg:h-[360px]"
                role="img"
                aria-label="Animation showing multiple unique CAP-84 W-addresses converging into one Soroban contract without memos"
              >
                {[
                  { y: 18, id: "W...#1", sub: "Split" },
                  { y: 74, id: "W...#42", sub: "Waterfall" },
                  { y: 130, id: "W...#1042", sub: "Invoice" },
                ].map((addr) => (
                  <g key={addr.id}>
                    <rect
                      x="8"
                      y={addr.y}
                      width="134"
                      height="34"
                      rx="6"
                      fill="#141418"
                      stroke="#FFFFFF"
                      strokeOpacity="0.12"
                    />
                    <text
                      x="18"
                      y={addr.y + 21}
                      fontSize="10.5"
                      fontWeight="500"
                      fill="#FFFFFF"
                      fontFamily="var(--font-mono), monospace"
                    >
                      {addr.id}
                    </text>
                    <text
                      x="132"
                      y={addr.y + 21}
                      textAnchor="end"
                      fontSize="9"
                      fill="#A1A1AA"
                      fontFamily="var(--font-sans), sans-serif"
                    >
                      {addr.sub}
                    </text>
                  </g>
                ))}

                <path
                  d="M 142 35 C 178 35, 182 91, 214 91"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.5"
                  strokeWidth="1.5"
                  className="anim-flow-wire"
                />
                <line
                  x1="142"
                  y1="91"
                  x2="214"
                  y2="91"
                  stroke="#FDDA24"
                  strokeWidth="1.8"
                  className="anim-flow-wire"
                />
                <path
                  d="M 142 147 C 178 147, 182 91, 214 91"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.5"
                  strokeWidth="1.5"
                  className="anim-flow-wire"
                />

                <rect
                  x="214"
                  y="45"
                  width="158"
                  height="92"
                  rx="10"
                  fill="#17171B"
                  stroke="#FFFFFF"
                  strokeOpacity="0.16"
                />
                <text
                  x="293"
                  y="74"
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="500"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  1 Soroban Contract
                </text>
                <text
                  x="293"
                  y="94"
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-mono), monospace"
                >
                  to.id() parsed in Rust
                </text>
                <rect
                  x="243"
                  y="107"
                  width="100"
                  height="18"
                  rx="6"
                  fill="#FFFFFF"
                />
                <text
                  x="293"
                  y="119"
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="600"
                  fill="#000000"
                  fontFamily="var(--font-mono), monospace"
                >
                  Zero memo field
                </text>
              </svg>
            </AnimatedFrame>
          }
        />

        {/* 02 — Create Your Own Splits */}
        <DeckCard
          id="builder"
          index={1}
          progress={scrollYProgress}
          stepLabel="No-code route builder"
          title="Create your own split in seconds"
          description={
            <>
              Pick XLM or USDC, add up to 10 recipients, and set optional
              minimum payments or deadlines. Once created, the rule locks
              permanently on Stellar and gives you a hosted checkout link, QR
              code, embed snippet, and direct{" "}
              <span className="font-mono text-white">W...</span> address.
            </>
          }
          actionTitle="Create your split"
          actionSub="muxroute / create"
          actionHref="/create"
          visual={
            <AnimatedFrame>
              <svg
                viewBox="0 0 380 180"
                className="h-64 w-full sm:h-72 lg:h-[360px]"
                role="img"
                aria-label="Animation showing adding recipients, locking immutable rules on-chain, and receiving a shareable link, QR code, and W-address"
              >
                <rect
                  x="8"
                  y="24"
                  width="112"
                  height="132"
                  rx="8"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.12"
                />
                <text
                  x="20"
                  y="44"
                  fontSize="9"
                  fontWeight="500"
                  fill="#A1A1AA"
                  fontFamily="var(--font-mono), monospace"
                >
                  1. Build
                </text>
                {[
                  { y: 58, label: "Artist", pct: "80%", w: 68, fill: "#FFFFFF" },
                  { y: 90, label: "Producer", pct: "15%", w: 28, fill: "#A1A1AA" },
                  { y: 122, label: "Platform", pct: "5%", w: 14, fill: "#52525B" },
                ].map((r) => (
                  <g key={r.label}>
                    <text
                      x="20"
                      y={r.y}
                      fontSize="8.5"
                      fill="#FFFFFF"
                      fontFamily="var(--font-sans), sans-serif"
                    >
                      {r.label}
                    </text>
                    <text
                      x="108"
                      y={r.y}
                      textAnchor="end"
                      fontSize="8.5"
                      fontWeight="500"
                      fill="#A1A1AA"
                      fontFamily="var(--font-mono), monospace"
                    >
                      {r.pct}
                    </text>
                    <rect
                      x="20"
                      y={r.y + 6}
                      width="88"
                      height="5"
                      rx="2.5"
                      fill="#232329"
                    />
                    <rect
                      x="20"
                      y={r.y + 6}
                      width={r.w}
                      height="5"
                      rx="2.5"
                      fill={r.fill}
                      className="anim-bar-fill"
                    />
                  </g>
                ))}

                <line
                  x1="120"
                  y1="90"
                  x2="152"
                  y2="90"
                  stroke="#FDDA24"
                  strokeWidth="1.6"
                  className="anim-flow-wire"
                />

                <rect
                  x="152"
                  y="54"
                  width="76"
                  height="72"
                  rx="8"
                  fill="#17171B"
                  stroke="#FFFFFF"
                  strokeOpacity="0.18"
                />
                <text
                  x="190"
                  y="83"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="600"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  2. Lock
                </text>
                <text
                  x="190"
                  y="99"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  On-chain
                </text>
                <text
                  x="190"
                  y="112"
                  textAnchor="middle"
                  fontSize="7.5"
                  fill="#71717A"
                  fontFamily="var(--font-mono), monospace"
                >
                  ~5 sec
                </text>

                <line
                  x1="228"
                  y1="90"
                  x2="256"
                  y2="90"
                  stroke="#FDDA24"
                  strokeWidth="1.6"
                  className="anim-flow-wire"
                />

                <rect
                  x="256"
                  y="24"
                  width="116"
                  height="132"
                  rx="8"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.14"
                />
                <text
                  x="268"
                  y="44"
                  fontSize="9"
                  fontWeight="500"
                  fill="#A1A1AA"
                  fontFamily="var(--font-mono), monospace"
                >
                  3. Share
                </text>

                <rect
                  x="268"
                  y="54"
                  width="92"
                  height="22"
                  rx="5"
                  fill="#0A0A0D"
                  stroke="#FFFFFF"
                  strokeOpacity="0.1"
                />
                <text
                  x="314"
                  y="68"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  /pay/4 link
                </text>

                <rect
                  x="268"
                  y="84"
                  width="92"
                  height="22"
                  rx="5"
                  fill="#0A0A0D"
                  stroke="#FFFFFF"
                  strokeOpacity="0.1"
                />
                <text
                  x="314"
                  y="98"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  WCA6...Q4I2
                </text>

                <rect
                  x="268"
                  y="114"
                  width="92"
                  height="26"
                  rx="6"
                  fill="#FFFFFF"
                />
                <text
                  x="314"
                  y="130"
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="600"
                  fill="#000000"
                  fontFamily="var(--font-mono), monospace"
                >
                  QR + Embed
                </text>
              </svg>
            </AnimatedFrame>
          }
        />

        {/* 03 — Fixed Percentage Split */}
        <DeckCard
          id="split"
          index={2}
          progress={scrollYProgress}
          stepLabel="Fixed percentage split"
          title="Every dollar splits immediately by fixed shares"
          description="Built for teams, creators, agencies, and revenue shares. Every incoming payment divides atomically in one transaction according to locked basis-point percentages from dollar one."
          actionTitle="Open Split checkout (#1)"
          actionSub="muxroute / pay / 1"
          actionHref="/pay/1"
          controls={
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-secondary">Simulate payment</span>
              {[100, 500, 1000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSplitAmount(v)}
                  className={`craft-btn rounded-lg border px-3 py-1.5 font-mono text-xs tabular-nums ${
                    splitAmount === v
                      ? "border-white bg-white font-medium text-black"
                      : "border-white/10 bg-[#0A0A0D] text-secondary hover:border-white/25 hover:text-white"
                  }`}
                >
                  ${v}
                </button>
              ))}
            </div>
          }
          visual={
            <AnimatedFrame>
              <svg
                viewBox="0 0 380 180"
                className="h-64 w-full sm:h-72 lg:h-[360px]"
                role="img"
                aria-label="Animation showing incoming payment splitting immediately across 80%, 15%, and 5% recipients"
              >
                <rect
                  x="8"
                  y="66"
                  width="68"
                  height="48"
                  rx="8"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.14"
                />
                <text
                  x="42"
                  y="88"
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="600"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  ${splitAmount}
                </text>
                <text
                  x="42"
                  y="104"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#A1A1AA"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Payer
                </text>

                <line
                  x1="76"
                  y1="90"
                  x2="118"
                  y2="90"
                  stroke="#FDDA24"
                  strokeWidth="1.7"
                  className="anim-flow-wire"
                />

                <rect
                  x="118"
                  y="62"
                  width="74"
                  height="56"
                  rx="8"
                  fill="#17171B"
                  stroke="#FFFFFF"
                  strokeOpacity="0.18"
                />
                <text
                  x="155"
                  y="86"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  W...#1
                </text>
                <text
                  x="155"
                  y="103"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  Split
                </text>

                <path
                  d="M 192 90 C 216 90, 218 36, 244 36"
                  fill="none"
                  stroke="#FDDA24"
                  strokeWidth="1.7"
                  className="anim-flow-wire"
                />
                <line
                  x1="192"
                  y1="90"
                  x2="244"
                  y2="90"
                  stroke="#FFFFFF"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                  className="anim-flow-wire"
                />
                <path
                  d="M 192 90 C 216 90, 218 144, 244 144"
                  fill="none"
                  stroke="#71717A"
                  strokeWidth="1.5"
                  className="anim-flow-wire"
                />

                {[
                  {
                    y: 16,
                    label: "Artist 80%",
                    amt: `$${splitArtist.toFixed(0)}`,
                    w: 98,
                    color: "#FFFFFF",
                  },
                  {
                    y: 70,
                    label: "Producer 15%",
                    amt: `$${splitProducer.toFixed(0)}`,
                    w: 30,
                    color: "#A1A1AA",
                  },
                  {
                    y: 124,
                    label: "Platform 5%",
                    amt: `$${splitPlatform.toFixed(0)}`,
                    w: 14,
                    color: "#52525B",
                  },
                ].map((r) => (
                  <g key={r.label}>
                    <rect
                      x="244"
                      y={r.y}
                      width="128"
                      height="40"
                      rx="6"
                      fill="#141418"
                      stroke="#FFFFFF"
                      strokeOpacity="0.12"
                    />
                    <text
                      x="254"
                      y={r.y + 17}
                      fontSize="9.5"
                      fill="#A1A1AA"
                      fontFamily="var(--font-sans), sans-serif"
                    >
                      {r.label}
                    </text>
                    <text
                      x="362"
                      y={r.y + 17}
                      textAnchor="end"
                      fontSize="10.5"
                      fontWeight="500"
                      fill="#FFFFFF"
                      fontFamily="var(--font-mono), monospace"
                    >
                      {r.amt}
                    </text>
                    <rect
                      x="254"
                      y={r.y + 26}
                      width="108"
                      height="6"
                      rx="3"
                      fill="#232329"
                    />
                    <rect
                      x="254"
                      y={r.y + 26}
                      width={r.w}
                      height="6"
                      rx="3"
                      fill={r.color}
                      className="anim-bar-fill"
                    />
                  </g>
                ))}
              </svg>
            </AnimatedFrame>
          }
        />

        {/* 04 — Investor Waterfall */}
        <DeckCard
          id="waterfall"
          index={3}
          progress={scrollYProgress}
          stepLabel="Investor waterfall"
          title="Pay one priority cap first, then split the overflow"
          description="Made for investor recoupment, studio advances, and grant payback. Every deposit fills Priority 1 until the on-chain cap is reached, then the spillway opens and extra funds split automatically in the same transaction."
          actionTitle="Open Waterfall demo (#4)"
          actionSub="muxroute / pay / 4"
          actionHref="/pay/4"
          controls={
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-secondary">
                Test inflow vs $500 cap
              </span>
              {[
                { v: 300, label: "$300 (below)" },
                { v: 600, label: "$600 (crosses)" },
                { v: 1000, label: "$1000" },
              ].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setWfAmount(opt.v)}
                  className={`craft-btn rounded-lg border px-3 py-1.5 font-mono text-xs tabular-nums ${
                    wfAmount === opt.v
                      ? "border-white bg-white font-medium text-black"
                      : "border-white/10 bg-[#0A0A0D] text-secondary hover:border-white/25 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          }
          visual={
            <AnimatedFrame>
              <svg
                viewBox="0 0 380 180"
                className="h-64 w-full sm:h-72 lg:h-[360px]"
                role="img"
                aria-label="Animation showing Priority 1 cap filling to 100% first, then overflow spilling to 80% Artist and 20% Studio"
              >
                <rect
                  x="8"
                  y="66"
                  width="62"
                  height="48"
                  rx="8"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.14"
                />
                <text
                  x="39"
                  y="88"
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="600"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  ${wfAmount}
                </text>
                <text
                  x="39"
                  y="104"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#A1A1AA"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Inflow
                </text>

                <path
                  d="M 70 90 L 94 90 L 94 36 L 112 36"
                  fill="none"
                  stroke="#FDDA24"
                  strokeWidth="1.7"
                  className="anim-flow-wire"
                />

                <rect
                  x="112"
                  y="22"
                  width="98"
                  height="136"
                  rx="8"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.22"
                  strokeWidth="1.2"
                />
                <clipPath id="deckTankClip">
                  <rect x="115" y="25" width="92" height="130" rx="6" />
                </clipPath>
                <rect
                  x="115"
                  y={wfCapReached ? 52 : 88}
                  width="92"
                  height={wfCapReached ? 103 : 67}
                  fill="#FFFFFF"
                  fillOpacity="0.16"
                  clipPath="url(#deckTankClip)"
                  className="anim-waterfall-tank"
                />
                <line
                  x1="115"
                  y1="52"
                  x2="207"
                  y2="52"
                  stroke="#FFFFFF"
                  strokeOpacity="0.65"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x="161"
                  y="42"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="500"
                  fill="#E4E4E7"
                  fontFamily="var(--font-mono), monospace"
                >
                  Cap ${WF_CAP}
                </text>
                <text
                  x="161"
                  y="88"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="500"
                  fill="#FFFFFF"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Priority 1
                </text>
                <text
                  x="161"
                  y="106"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  Gets ${wfPrio}
                </text>
                <text
                  x="161"
                  y="124"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-mono), monospace"
                >
                  {wfCapReached ? "Cap filled" : "Filling cap"}
                </text>

                <path
                  d="M 210 52 C 234 52, 238 56, 256 56"
                  fill="none"
                  stroke={wfCapReached ? "#FDDA24" : "#3F3F46"}
                  strokeWidth="1.7"
                  className={wfCapReached ? "anim-waterfall-overflow" : ""}
                />
                <path
                  d="M 210 52 C 234 52, 238 126, 256 126"
                  fill="none"
                  stroke={wfCapReached ? "#FFFFFF" : "#3F3F46"}
                  strokeOpacity={wfCapReached ? 0.65 : 1}
                  strokeWidth="1.5"
                  className={wfCapReached ? "anim-waterfall-overflow" : ""}
                />
                <text
                  x="232"
                  y="36"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="500"
                  fill={wfCapReached ? "#FFFFFF" : "#71717A"}
                  fontFamily="var(--font-mono), monospace"
                >
                  +${wfOverflow}
                </text>

                <rect
                  x="256"
                  y="32"
                  width="116"
                  height="48"
                  rx="6"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.12"
                />
                <text
                  x="266"
                  y="52"
                  fontSize="9.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Overflow 80%
                </text>
                <text
                  x="266"
                  y="69"
                  fontSize="11"
                  fontWeight="500"
                  fill={wfCapReached ? "#FFFFFF" : "#71717A"}
                  fontFamily="var(--font-mono), monospace"
                >
                  Artist · ${wfArtist.toFixed(0)}
                </text>

                <rect
                  x="256"
                  y="102"
                  width="116"
                  height="48"
                  rx="6"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.12"
                />
                <text
                  x="266"
                  y="122"
                  fontSize="9.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Overflow 20%
                </text>
                <text
                  x="266"
                  y="139"
                  fontSize="11"
                  fontWeight="500"
                  fill={wfCapReached ? "#FFFFFF" : "#71717A"}
                  fontFamily="var(--font-mono), monospace"
                >
                  Studio · ${wfStudio.toFixed(0)}
                </text>
              </svg>
            </AnimatedFrame>
          }
        />

        {/* 05 — Trustline-Safe Claimable Vault */}
        <DeckCard
          id="vault"
          index={4}
          progress={scrollYProgress}
          stepLabel="Push-DoS immunity"
          title="One missing trustline never blocks everyone else"
          description={
            <>
              Sending a Stellar asset to a wallet without a trustline normally
              reverts the whole transaction. MuxRoute uses Soroban{" "}
              <span className="font-mono text-white">try_transfer</span> so
              healthy wallets get paid immediately while the blocked share parks
              safely in an on-chain Claimable vault.
            </>
          }
          actionTitle="Check claimable balances"
          actionSub="muxroute / splits"
          actionHref="/splits"
          visual={
            <AnimatedFrame>
              <svg
                viewBox="0 0 380 176"
                className="h-64 w-full sm:h-72 lg:h-[360px]"
                role="img"
                aria-label="Animation showing healthy wallets getting paid while a wallet missing a trustline has its share safely rerouted into a Claimable vault"
              >
                <rect
                  x="8"
                  y="58"
                  width="74"
                  height="56"
                  rx="8"
                  fill="#17171B"
                  stroke="#FFFFFF"
                  strokeOpacity="0.18"
                />
                <text
                  x="45"
                  y="83"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  try_xfer
                </text>
                <text
                  x="45"
                  y="99"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  Payout
                </text>

                <path
                  d="M 82 74 C 120 74, 124 38, 162 38"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.6"
                  strokeWidth="1.5"
                  className="anim-flow-wire"
                />
                <rect
                  x="162"
                  y="18"
                  width="210"
                  height="40"
                  rx="6"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.12"
                />
                <text
                  x="176"
                  y="42"
                  fontSize="10.5"
                  fill="#FFFFFF"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Wallet A &amp; B (trustline ok)
                </text>
                <text
                  x="360"
                  y="42"
                  textAnchor="end"
                  fontSize="10"
                  fontWeight="500"
                  fill="#34D399"
                  fontFamily="var(--font-mono), monospace"
                >
                  Paid
                </text>

                <path
                  d="M 82 98 L 144 98"
                  fill="none"
                  stroke="#71717A"
                  strokeWidth="1.5"
                />
                <rect
                  x="144"
                  y="78"
                  width="102"
                  height="40"
                  rx="6"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.18"
                  strokeDasharray="4 3"
                />
                <text
                  x="195"
                  y="95"
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Wallet C
                </text>
                <text
                  x="195"
                  y="109"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#F87171"
                  fontFamily="var(--font-mono), monospace"
                >
                  No trustline
                </text>

                <path
                  d="M 195 118 C 195 148, 224 144, 258 144"
                  fill="none"
                  stroke="#FDDA24"
                  strokeWidth="1.7"
                  className="anim-vault-branch"
                />
                <rect
                  x="258"
                  y="122"
                  width="114"
                  height="42"
                  rx="8"
                  fill="#FFFFFF"
                />
                <text
                  x="315"
                  y="140"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#000000"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Claimable vault
                </text>
                <text
                  x="315"
                  y="155"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#000000"
                  fontFamily="var(--font-mono), monospace"
                >
                  Claim anytime
                </text>
              </svg>
            </AnimatedFrame>
          }
        />

        {/* 06 — Stray-Payment Auto-Refund */}
        <DeckCard
          id="stray"
          index={5}
          progress={scrollYProgress}
          stepLabel="Zero stranded funds"
          title="Stray payments bounce straight back to the sender"
          description={
            <>
              If someone sends tokens to an unused{" "}
              <span className="font-mono text-white">W...</span> ID like{" "}
              <span className="font-mono text-white">#999</span> or sends the
              wrong token to an active route, anyone can call{" "}
              <span className="font-mono text-white">refund_stray()</span> to
              return 100% directly to the original sender.
            </>
          }
          actionTitle="Open stray recovery"
          actionSub="muxroute / splits"
          actionHref="/splits"
          visual={
            <AnimatedFrame>
              <svg
                viewBox="0 0 380 176"
                className="h-64 w-full sm:h-72 lg:h-[360px]"
                role="img"
                aria-label="Animation showing a mistaken payment to unused W#999 bouncing straight back to the original sender via refund_stray"
              >
                <rect
                  x="10"
                  y="62"
                  width="86"
                  height="52"
                  rx="8"
                  fill="#141418"
                  stroke="#FFFFFF"
                  strokeOpacity="0.22"
                />
                <text
                  x="53"
                  y="84"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="500"
                  fill="#FFFFFF"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Sender
                </text>
                <text
                  x="53"
                  y="101"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#34D399"
                  fontFamily="var(--font-mono), monospace"
                >
                  100% returned
                </text>

                <path
                  d="M 96 74 C 150 28, 212 28, 260 72"
                  fill="none"
                  stroke="#71717A"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <text
                  x="178"
                  y="32"
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-mono), monospace"
                >
                  Accidental send
                </text>

                <rect
                  x="260"
                  y="58"
                  width="110"
                  height="60"
                  rx="8"
                  fill="#141418"
                  stroke="#F87171"
                  strokeOpacity="0.55"
                  strokeDasharray="4 3"
                />
                <text
                  x="315"
                  y="83"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="500"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  W...#999
                </text>
                <text
                  x="315"
                  y="101"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#F87171"
                  fontFamily="var(--font-mono), monospace"
                >
                  Unused ID
                </text>

                <path
                  d="M 260 104 C 212 148, 150 148, 96 104"
                  fill="none"
                  stroke="#FDDA24"
                  strokeWidth="1.8"
                  className="anim-flow-wire"
                />
                <polygon points="96,104 107,101 104,112" fill="#FDDA24" />
                <text
                  x="178"
                  y="152"
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="500"
                  fill="#FFFFFF"
                  fontFamily="var(--font-mono), monospace"
                >
                  refund_stray() → Sender only
                </text>

                <circle
                  r="4.5"
                  fill="#FDDA24"
                  className="anim-stray-dot"
                  style={{
                    offsetPath:
                      'path("M 96 74 C 150 28, 212 28, 260 72 L 260 104 C 212 148, 150 148, 96 104")',
                  }}
                />
              </svg>
            </AnimatedFrame>
          }
        />
      </div>
    </section>
  );
}
