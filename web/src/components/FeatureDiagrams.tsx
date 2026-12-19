"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CONTRACT_ID, encodeMuxedContractAddress } from "@/lib/stellar";
import { DeckGoldDriftLines } from "@/components/AmbientBackdrop";
import { useWallet } from "@/components/WalletContext";

const FALLBACK_CONTRACT =
  "CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ";

interface FeatureSectionProps {
  id: string;
  title: string;
  description: React.ReactNode;
  actionTitle?: string;
  actionHref?: string;
  controls?: React.ReactNode;
  visual: React.ReactNode;
}

/**
 * Open, borderless feature chapter directly on the page canvas.
 */
function FeatureSection({
  id,
  title,
  description,
  actionTitle,
  actionHref,
  controls,
  visual,
}: FeatureSectionProps) {
  return (
    <section
      id={id}
      className="relative grid items-center gap-10 py-10 sm:py-16 lg:grid-cols-12 lg:gap-14"
    >
      <div className="min-w-0 lg:col-span-5">
        <h2 className="font-serif text-3xl font-normal tracking-[-0.03em] text-white sm:text-4xl lg:text-[42px] lg:leading-[1.1]">
          {title}
        </h2>

        <p className="mt-4 max-w-xl text-sm leading-relaxed text-secondary sm:text-base">
          {description}
        </p>

        {controls && <div className="mt-6">{controls}</div>}

        {actionTitle && actionHref && (
          <div className="mt-7">
            <Link
              href={actionHref}
              prefetch={false}
              className="group inline-flex items-center gap-3 text-sm font-medium text-white transition-colors duration-150 hover:text-white/80"
            >
              <span>{actionTitle}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/5 text-white transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:border-white/45">
                <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
              </span>
            </Link>
          </div>
        )}
      </div>

      <div className="min-w-0 lg:col-span-7">{visual}</div>
    </section>
  );
}

/**
 * Reusable orbital particle that glides continuously along an SVG path.
 */
function OrbitParticle({
  pathId,
  dur,
  begin = "0s",
  r = 3,
  fill = "#FDDA24",
  glow = true,
}: {
  pathId: string;
  dur: string;
  begin?: string;
  r?: number;
  fill?: string;
  glow?: boolean;
}) {
  return (
    <circle
      r={r}
      fill={fill}
      filter={glow ? "url(#orbitalGoldGlow)" : undefined}
    >
      <animateMotion dur={dur} begin={begin} repeatCount="indefinite">
        <mpath href={`#${pathId}`} />
      </animateMotion>
    </circle>
  );
}

/**
 * Generates clean radial observatory degree ticks around (cx, cy).
 */
function buildDialTicks(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  count: number
) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const major = i % 6 === 0;
    const r1 = major ? innerR - 3 : innerR;
    return {
      x1: (cx + Math.cos(a) * r1).toFixed(1),
      y1: (cy + Math.sin(a) * r1).toFixed(1),
      x2: (cx + Math.cos(a) * outerR).toFixed(1),
      y2: (cy + Math.sin(a) * outerR).toFixed(1),
      major,
    };
  });
}

export function FeatureStorySections() {
  const { testnetMode } = useWallet();

  // Feature 1: live smart address ID preview (shown only in Testnet mode)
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

  // Feature 3: live Percentage Split simulator
  const [splitAmount, setSplitAmount] = useState(100);
  const splitArtist = splitAmount * 0.8;
  const splitProducer = splitAmount * 0.15;
  const splitPlatform = splitAmount * 0.05;

  // Feature 4: live Investor Waterfall simulator
  const WF_CAP = 500;
  const [wfAmount, setWfAmount] = useState(600);
  const wfPrio = Math.min(wfAmount, WF_CAP);
  const wfOverflow = Math.max(0, wfAmount - WF_CAP);
  const wfArtist = wfOverflow * 0.8;
  const wfStudio = wfOverflow * 0.2;
  const wfCapReached = wfOverflow > 0;
  const wfFillRatio = Math.min(1, wfAmount / WF_CAP);

  // Geometry helpers for Feature 2 & Feature 4 orbital rings
  const dialTicksF2 = useMemo(() => buildDialTicks(158, 140, 74, 80, 36), []);
  const dialTicksF4 = useMemo(() => buildDialTicks(188, 140, 72, 78, 36), []);

  const wfRingR = 56;
  const wfCircumference = 2 * Math.PI * wfRingR;
  const wfFillDash = (wfCircumference * wfFillRatio).toFixed(1);
  const wfRemainDash = (wfCircumference * (1 - wfFillRatio)).toFixed(1);

  const dialR = 58;
  const dialC = 2 * Math.PI * dialR;
  const arc80 = dialC * 0.785;
  const arc15 = dialC * 0.135;
  const arc5 = dialC * 0.045;

  return (
    <section
      aria-label="Protocol features"
      className="relative py-10 sm:py-16"
    >
      {/* Shared SVG filter definitions for subtle celestial gold halo */}
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter
            id="orbitalGoldGlow"
            x="-60%"
            y="-60%"
            width="220%"
            height="220%"
          >
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="coreBloom" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FDDA24" stopOpacity="0.22" />
            <stop offset="55%" stopColor="#FDDA24" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#FDDA24" stopOpacity="0" />
          </radialGradient>
        </defs>
      </svg>

      {/* Seamless monochrome continuation from Hero */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          backgroundImage:
            "linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0) 34%, rgba(255, 255, 255, 0.04) 68%, rgba(255, 255, 255, 0.02) 88%, rgba(0, 0, 0, 0) 100%)",
        }}
      />

      {/* Second half background: trackless random left-to-right gold filaments */}
      <DeckGoldDriftLines />

      <div className="relative z-10 mx-auto max-w-[1320px] space-y-20 px-4 pb-12 sm:space-y-28 sm:px-6 lg:px-8 lg:pb-16">
        {/* 1 — One Smart Router, Unlimited Payment Addresses */}
        <FeatureSection
          id="addresses"
          title="One smart router. Unlimited payment addresses."
          description={
            <>
              Deploy once and generate a unique payment address for every
              client, drop, or invoice. Powered by Stellar&apos;s{" "}
              <span className="font-mono text-white">W...</span> addresses, each
              address carries its own route number inside the key — zero setup
              fees and zero memos to forget.
            </>
          }
          actionTitle={testnetMode ? "Explore live addresses" : undefined}
          actionHref={testnetMode ? "/splits" : undefined}
          controls={
            testnetMode ? (
              <div className="space-y-3 border-t border-white/[0.08] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-secondary">
                    Preview any address number
                  </span>
                  <div className="flex items-center gap-1.5">
                    {["1", "42", "1042", "1000000"].map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPreviewId(id)}
                        className={`craft-btn rounded-full border px-2.5 py-1 font-mono text-xs tabular-nums ${
                          previewId === id
                            ? "border-white bg-white font-medium text-black"
                            : "border-white/15 bg-transparent text-secondary hover:border-white/40 hover:text-white"
                        }`}
                      >
                        #{id}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <label
                    htmlFor="mux-id-preview"
                    className="font-mono text-xs text-muted"
                  >
                    ID #
                  </label>
                  <input
                    id="mux-id-preview"
                    type="text"
                    inputMode="numeric"
                    value={previewId}
                    onChange={(e) =>
                      setPreviewId(e.target.value.replace(/[^0-9]/g, ""))
                    }
                    placeholder="1042"
                    className="w-28 border-b border-white/20 bg-transparent py-1 font-mono text-xs text-white focus:border-white focus:outline-none"
                  />
                  <span className="text-xs text-muted">
                    Encoded directly into the address
                  </span>
                </div>

                <div className="break-all font-mono text-[11px] leading-relaxed">
                  <span className="text-muted">{sharedPrefix}</span>
                  <span className="font-semibold text-[#FDDA24]">
                    {uniqueSuffix}
                  </span>
                </div>
              </div>
            ) : undefined
          }
          visual={
            <svg
              viewBox="0 0 480 280"
              className="h-auto w-full"
              role="img"
              aria-label="Orbital diagram showing unlimited payment addresses converging into a single smart contract with zero memos"
            >
              {/* Faint celestial guide rings */}
              <circle
                cx="300"
                cy="140"
                r="112"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.06"
                strokeDasharray="2 6"
                className="anim-orbit-ccw"
              />
              <circle
                cx="300"
                cy="140"
                r="76"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.1"
              />
              <line
                x1="180"
                y1="140"
                x2="430"
                y2="140"
                stroke="#FFFFFF"
                strokeOpacity="0.05"
              />
              <line
                x1="300"
                y1="22"
                x2="300"
                y2="258"
                stroke="#FFFFFF"
                strokeOpacity="0.05"
              />

              {/* Converging orbital trajectories */}
              <path
                id="f1-p1"
                d="M 88 52 C 166 52, 206 112, 258 134"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.22"
                strokeWidth="1.2"
              />
              <path
                id="f1-p2"
                d="M 88 112 C 168 112, 210 130, 256 138"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.45"
                strokeWidth="1.4"
              />
              <path
                id="f1-p3"
                d="M 88 172 C 168 172, 210 150, 256 142"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.22"
                strokeWidth="1.2"
              />
              <path
                id="f1-p4"
                d="M 88 232 C 166 232, 206 168, 258 146"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.32"
                strokeWidth="1.2"
              />
              <path
                id="f1-out"
                d="M 346 140 L 448 140"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.55"
                strokeWidth="1.4"
              />

              {/* Source planet nodes on left */}
              {[
                { y: 52, id: "#1", sub: "Client split", gold: false },
                { y: 112, id: "#42", sub: "Waterfall", gold: true },
                { y: 172, id: "#1042", sub: "Invoice", gold: false },
                { y: 232, id: "#∞", sub: "Any project", gold: true },
              ].map((node) => (
                <g key={node.id}>
                  <circle
                    cx="88"
                    cy={node.y}
                    r="11"
                    fill="#08080B"
                    stroke={node.gold ? "#FDDA24" : "#FFFFFF"}
                    strokeOpacity={node.gold ? 0.8 : 0.35}
                    strokeWidth="1.2"
                  />
                  <circle
                    cx="88"
                    cy={node.y}
                    r="3"
                    fill={node.gold ? "#FDDA24" : "#FFFFFF"}
                  />
                  <text
                    x="68"
                    y={node.y - 1}
                    textAnchor="end"
                    fontSize="11"
                    fontWeight="500"
                    fill="#FFFFFF"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {node.id}
                  </text>
                  <text
                    x="68"
                    y={node.y + 12}
                    textAnchor="end"
                    fontSize="9.5"
                    fill="#A1A1AA"
                    fontFamily="var(--font-sans), sans-serif"
                  >
                    {node.sub}
                  </text>
                </g>
              ))}

              {/* Flowing gold light particles */}
              <OrbitParticle pathId="f1-p1" dur="3.4s" begin="0s" r={2.6} fill="#FFFFFF" glow={false} />
              <OrbitParticle pathId="f1-p2" dur="2.8s" begin="0.4s" r={3.2} />
              <OrbitParticle pathId="f1-p2" dur="2.8s" begin="1.8s" r={2.4} />
              <OrbitParticle pathId="f1-p3" dur="3.6s" begin="1.0s" r={2.6} fill="#FFFFFF" glow={false} />
              <OrbitParticle pathId="f1-p4" dur="3.2s" begin="0.7s" r={2.8} />
              <OrbitParticle pathId="f1-out" dur="2.2s" begin="0.2s" r={3} />

              {/* Central Luminous Gravity Core: 1 Contract */}
              <circle cx="300" cy="140" r="56" fill="url(#coreBloom)" />
              <circle
                cx="300"
                cy="140"
                r="52"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.4"
                strokeWidth="1"
                strokeDasharray="6 6"
                className="anim-orbit-cw"
              />
              <circle
                cx="300"
                cy="140"
                r="42"
                fill="#07070A"
                stroke="#FFFFFF"
                strokeOpacity="0.4"
                strokeWidth="1.2"
              />
              <text
                x="300"
                y="136"
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="500"
                fill="#FFFFFF"
                fontFamily="var(--font-sans), sans-serif"
              >
                1 Contract
              </text>
              <text
                x="300"
                y="153"
                textAnchor="middle"
                fontSize="9.5"
                fill="#FDDA24"
                fontFamily="var(--font-mono), monospace"
              >
                Zero memos
              </text>

              {/* Outgoing settled ray label */}
              <circle
                cx="448"
                cy="140"
                r="4"
                fill="#FDDA24"
                filter="url(#orbitalGoldGlow)"
              />
              <text
                x="448"
                y="124"
                textAnchor="end"
                fontSize="10"
                fill="#FFFFFF"
                fontFamily="var(--font-sans), sans-serif"
              >
                Auto-routed
              </text>
              <text
                x="448"
                y="160"
                textAnchor="end"
                fontSize="9.5"
                fill="#A1A1AA"
                fontFamily="var(--font-mono), monospace"
              >
                ~5s finality
              </text>
            </svg>
          }
        />

        {/* 2 — Create Your Own Split in Seconds */}
        <FeatureSection
          id="builder"
          title="Create your own split in seconds"
          description="Pick XLM or USDC, set shares for up to 10 people, and lock the rules permanently on Stellar. You immediately get a checkout link, QR code, and direct payment address ready to share."
          actionTitle="Create your split"
          actionHref="/create"
          visual={
            <svg
              viewBox="0 0 480 280"
              className="h-auto w-full"
              role="img"
              aria-label="Orbital astrolabe dial showing 80%, 15%, and 5% shares locking on Stellar and radiating a checkout link, QR code, and payment address"
            >
              {/* Outer rotating degree dial */}
              <g className="anim-orbit-cw">
                {dialTicksF2.map((t, idx) => (
                  <line
                    key={idx}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke="#FFFFFF"
                    strokeOpacity={t.major ? 0.35 : 0.12}
                    strokeWidth={t.major ? 1.2 : 0.8}
                  />
                ))}
              </g>

              {/* Concentric share ring: 80% Gold, 15% White, 5% Muted */}
              <circle
                cx="158"
                cy="140"
                r={dialR}
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.08"
                strokeWidth="6"
              />
              {/* 80% gold arc */}
              <circle
                cx="158"
                cy="140"
                r={dialR}
                fill="none"
                stroke="#FDDA24"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={`${arc80.toFixed(1)} ${dialC.toFixed(1)}`}
                transform="rotate(-90 158 140)"
                filter="url(#orbitalGoldGlow)"
              />
              {/* 15% white arc */}
              <circle
                cx="158"
                cy="140"
                r={dialR}
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.85"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={`${arc15.toFixed(1)} ${dialC.toFixed(1)}`}
                strokeDashoffset={(-(dialC * 0.8)).toFixed(1)}
                transform="rotate(-90 158 140)"
              />
              {/* 5% silver arc */}
              <circle
                cx="158"
                cy="140"
                r={dialR}
                fill="none"
                stroke="#A1A1AA"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${arc5.toFixed(1)} ${dialC.toFixed(1)}`}
                strokeDashoffset={(-(dialC * 0.95)).toFixed(1)}
                transform="rotate(-90 158 140)"
              />

              {/* Inner Lock Pulse */}
              <circle
                cx="158"
                cy="140"
                r="42"
                fill="url(#coreBloom)"
                className="anim-orbit-pulse"
              />
              <circle
                cx="158"
                cy="140"
                r="38"
                fill="#07070A"
                stroke="#FFFFFF"
                strokeOpacity="0.22"
              />
              <text
                x="158"
                y="136"
                textAnchor="middle"
                fontSize="12"
                fontWeight="500"
                fill="#FFFFFF"
                fontFamily="var(--font-sans), sans-serif"
              >
                Locked
              </text>
              <text
                x="158"
                y="152"
                textAnchor="middle"
                fontSize="9.5"
                fill="#A1A1AA"
                fontFamily="var(--font-mono), monospace"
              >
                100% on-chain
              </text>

              {/* Share annotations around dial */}
              <text
                x="62"
                y="90"
                textAnchor="end"
                fontSize="10"
                fill="#FDDA24"
                fontFamily="var(--font-mono), monospace"
              >
                80%
              </text>
              <text
                x="62"
                y="104"
                textAnchor="end"
                fontSize="9.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Artist
              </text>

              <text
                x="62"
                y="182"
                textAnchor="end"
                fontSize="10"
                fill="#FFFFFF"
                fontFamily="var(--font-mono), monospace"
              >
                15% / 5%
              </text>
              <text
                x="62"
                y="196"
                textAnchor="end"
                fontSize="9.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Team shares
              </text>

              {/* Outgoing orbital rays to 3 instant outputs */}
              <path
                id="f2-r1"
                d="M 226 106 C 276 80, 304 68, 356 68"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.24"
                strokeWidth="1.2"
              />
              <path
                id="f2-r2"
                d="M 238 140 L 356 140"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.5"
                strokeWidth="1.4"
              />
              <path
                id="f2-r3"
                d="M 226 174 C 276 200, 304 212, 356 212"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.24"
                strokeWidth="1.2"
              />

              <OrbitParticle pathId="f2-r1" dur="2.9s" begin="0s" r={2.5} fill="#FFFFFF" glow={false} />
              <OrbitParticle pathId="f2-r2" dur="2.5s" begin="0.5s" r={3.1} />
              <OrbitParticle pathId="f2-r3" dur="3.1s" begin="1.1s" r={2.5} fill="#FFFFFF" glow={false} />

              {/* Three floating satellite outputs (zero boxes) */}
              {[
                { y: 68, title: "Checkout link", sub: "/pay/4", gold: false },
                { y: 140, title: "Smart address", sub: "WCA6...Q4I2", gold: true },
                { y: 212, title: "QR & Embed", sub: "Scan or paste", gold: false },
              ].map((out) => (
                <g key={out.title}>
                  <circle
                    cx="356"
                    cy={out.y}
                    r="11"
                    fill="#08080B"
                    stroke={out.gold ? "#FDDA24" : "#FFFFFF"}
                    strokeOpacity={out.gold ? 0.85 : 0.35}
                    strokeWidth="1.2"
                  />
                  <circle
                    cx="356"
                    cy={out.y}
                    r="3.2"
                    fill={out.gold ? "#FDDA24" : "#FFFFFF"}
                  />
                  <text
                    x="376"
                    y={out.y - 1}
                    fontSize="11.5"
                    fontWeight="500"
                    fill="#FFFFFF"
                    fontFamily="var(--font-sans), sans-serif"
                  >
                    {out.title}
                  </text>
                  <text
                    x="376"
                    y={out.y + 13}
                    fontSize="9.5"
                    fill={out.gold ? "#FDDA24" : "#A1A1AA"}
                    fontFamily="var(--font-mono), monospace"
                  >
                    {out.sub}
                  </text>
                </g>
              ))}
            </svg>
          }
        />

        {/* 3 — Fixed Percentage Split */}
        <FeatureSection
          id="split"
          title="Every dollar splits instantly by fixed shares"
          description="Set percentages that add up to 100%. Whenever someone pays, the contract divides the amount and delivers every share in one atomic transaction — no manual bookkeeping and no waiting."
          actionTitle="Try live split checkout"
          actionHref="/pay/1"
          controls={
            <div className="space-y-3 border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="split-sim-slider"
                  className="text-xs text-secondary"
                >
                  Simulate an incoming payment
                </label>
                <span className="font-mono text-sm font-medium tabular-nums text-[#FDDA24]">
                  ${splitAmount}
                </span>
              </div>
              <input
                id="split-sim-slider"
                type="range"
                min={10}
                max={1000}
                step={10}
                value={splitAmount}
                onChange={(e) => setSplitAmount(Number(e.target.value))}
                className="w-full cursor-pointer accent-white"
              />
              <div className="grid grid-cols-3 gap-4 pt-1 font-mono text-xs tabular-nums">
                <div>
                  <div className="text-[11px] text-muted">Artist · 80%</div>
                  <div className="mt-0.5 text-sm text-[#FDDA24]">
                    ${splitArtist.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">Producer · 15%</div>
                  <div className="mt-0.5 text-sm text-white">
                    ${splitProducer.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">Platform · 5%</div>
                  <div className="mt-0.5 text-sm text-secondary">
                    ${splitPlatform.toFixed(2)}
                  </div>
                </div>
              </div>
            </div>
          }
          visual={
            <svg
              viewBox="0 0 480 280"
              className="h-auto w-full"
              role="img"
              aria-label="Astronomical prism beam diagram splitting an incoming payment into 80%, 15%, and 5% curved orbital streams"
            >
              {/* Faint celestial orbit ring around prism */}
              <circle
                cx="176"
                cy="140"
                r="70"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.07"
                strokeDasharray="2 7"
                className="anim-orbit-ccw"
              />

              {/* Incoming main gold energy beam */}
              <path
                id="f3-in"
                d="M 52 140 L 144 140"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.85"
                strokeWidth="2.4"
              />

              {/* Refracted curved split streams */}
              <path
                id="f3-out1"
                d="M 206 128 C 254 88, 290 58, 356 58"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.85"
                strokeWidth="2.4"
              />
              <path
                id="f3-out2"
                d="M 210 140 C 264 140, 300 140, 356 140"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.5"
                strokeWidth="1.5"
              />
              <path
                id="f3-out3"
                d="M 206 152 C 254 192, 290 222, 356 222"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.24"
                strokeWidth="1.1"
              />

              {/* Live light particles flowing in and splitting proportionally */}
              <OrbitParticle pathId="f3-in" dur="1.8s" begin="0s" r={3.6} />
              <OrbitParticle pathId="f3-in" dur="1.8s" begin="0.9s" r={3.0} />

              <OrbitParticle pathId="f3-out1" dur="2.1s" begin="0.2s" r={3.6} />
              <OrbitParticle pathId="f3-out1" dur="2.1s" begin="0.9s" r={2.8} />
              <OrbitParticle pathId="f3-out1" dur="2.1s" begin="1.6s" r={2.4} />

              <OrbitParticle pathId="f3-out2" dur="2.5s" begin="0.4s" r={2.8} fill="#FFFFFF" glow={false} />
              <OrbitParticle pathId="f3-out2" dur="2.5s" begin="1.65s" r={2.2} fill="#FFFFFF" glow={false} />

              <OrbitParticle pathId="f3-out3" dur="3.0s" begin="0.8s" r={2.2} fill="#A1A1AA" glow={false} />

              {/* Incoming Payment Orb */}
              <circle
                cx="52"
                cy="140"
                r="24"
                fill="#07070A"
                stroke="#FDDA24"
                strokeOpacity="0.8"
                strokeWidth="1.4"
              />
              <text
                x="52"
                y="137"
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill="#FDDA24"
                fontFamily="var(--font-mono), monospace"
              >
                ${splitAmount}
              </text>
              <text
                x="52"
                y="151"
                textAnchor="middle"
                fontSize="8.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Payment
              </text>

              {/* Central Geometric Prism */}
              <circle cx="176" cy="140" r="40" fill="url(#coreBloom)" />
              <polygon
                points="176,102 214,140 176,178 138,140"
                fill="#08080C"
                stroke="#FFFFFF"
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
              <circle
                cx="176"
                cy="140"
                r="14"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.7"
                strokeWidth="1"
              />
              <text
                x="176"
                y="196"
                textAnchor="middle"
                fontSize="9.5"
                fill="#A1A1AA"
                fontFamily="var(--font-mono), monospace"
              >
                Atomic split
              </text>

              {/* Right Destination Planetary Rings */}
              {[
                {
                  y: 58,
                  name: "Artist",
                  pct: "80%",
                  amt: `$${splitArtist.toFixed(0)}`,
                  r: 17,
                  gold: true,
                },
                {
                  y: 140,
                  name: "Producer",
                  pct: "15%",
                  amt: `$${splitProducer.toFixed(0)}`,
                  r: 12,
                  gold: false,
                },
                {
                  y: 222,
                  name: "Platform",
                  pct: "5%",
                  amt: `$${splitPlatform.toFixed(0)}`,
                  r: 9,
                  gold: false,
                },
              ].map((rec) => (
                <g key={rec.name}>
                  <circle
                    cx="356"
                    cy={rec.y}
                    r={rec.r}
                    fill="#08080B"
                    stroke={rec.gold ? "#FDDA24" : "#FFFFFF"}
                    strokeOpacity={rec.gold ? 0.9 : 0.4}
                    strokeWidth="1.3"
                  />
                  <circle
                    cx="356"
                    cy={rec.y}
                    r="3"
                    fill={rec.gold ? "#FDDA24" : "#FFFFFF"}
                  />
                  <text
                    x="382"
                    y={rec.y - 3}
                    fontSize="12"
                    fontWeight="500"
                    fill="#FFFFFF"
                    fontFamily="var(--font-sans), sans-serif"
                  >
                    {rec.name}{" "}
                    <tspan fill="#A1A1AA" fontSize="10" fontFamily="var(--font-mono), monospace">
                      {rec.pct}
                    </tspan>
                  </text>
                  <text
                    x="382"
                    y={rec.y + 13}
                    fontSize="11.5"
                    fontWeight="600"
                    fill={rec.gold ? "#FDDA24" : "#E4E4E7"}
                    fontFamily="var(--font-mono), monospace"
                  >
                    {rec.amt}
                  </text>
                </g>
              ))}
            </svg>
          }
        />

        {/* 4 — Investor Waterfall (Eclipse Reservoir + Tangential Orbital Spillover) */}
        <FeatureSection
          id="waterfall"
          title="Pay one priority cap first, then split the overflow"
          description="Ideal for investor recoupment, studio advances, or milestone payouts. Incoming funds fill your priority cap first, then every extra dollar automatically splits across the remaining recipients."
          actionTitle="Try live waterfall demo"
          actionHref="/pay/4"
          controls={
            <div className="space-y-3 border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="wf-sim-slider"
                  className="text-xs text-secondary"
                >
                  Total incoming (Priority cap = $500)
                </label>
                <span className="font-mono text-sm font-medium tabular-nums text-[#FDDA24]">
                  ${wfAmount}
                </span>
              </div>
              <input
                id="wf-sim-slider"
                type="range"
                min={100}
                max={1000}
                step={50}
                value={wfAmount}
                onChange={(e) => setWfAmount(Number(e.target.value))}
                className="w-full cursor-pointer accent-white"
              />
              <div className="grid grid-cols-3 gap-4 pt-1 font-mono text-xs tabular-nums">
                <div>
                  <div className="text-[11px] text-muted">Priority cap</div>
                  <div className="mt-0.5 text-sm text-[#FDDA24]">
                    ${wfPrio} / $500
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">Artist · 80%</div>
                  <div className="mt-0.5 text-sm text-white">
                    ${wfArtist.toFixed(0)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">Studio · 20%</div>
                  <div className="mt-0.5 text-sm text-secondary">
                    ${wfStudio.toFixed(0)}
                  </div>
                </div>
              </div>
            </div>
          }
          visual={
            <svg
              viewBox="0 0 480 280"
              className="h-auto w-full"
              role="img"
              aria-label="Celestial ring reservoir filling radially up to a $500 priority cap, then spilling overflow along tangential orbits to Artist and Studio"
            >
              {/* Incoming payment beam curving into the eclipse reservoir */}
              <path
                id="f4-in"
                d="M 46 140 C 80 140, 96 140, 126 140"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.85"
                strokeWidth="2.2"
              />
              <OrbitParticle pathId="f4-in" dur="1.7s" begin="0s" r={3.4} />
              <OrbitParticle pathId="f4-in" dur="1.7s" begin="0.85s" r={2.6} />

              {/* Incoming orb */}
              <circle
                cx="46"
                cy="140"
                r="22"
                fill="#07070A"
                stroke="#FDDA24"
                strokeOpacity="0.8"
                strokeWidth="1.3"
              />
              <text
                x="46"
                y="137"
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="600"
                fill="#FDDA24"
                fontFamily="var(--font-mono), monospace"
              >
                ${wfAmount}
              </text>
              <text
                x="46"
                y="150"
                textAnchor="middle"
                fontSize="8.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Inflow
              </text>

              {/* Central Eclipse Gravity Reservoir (Priority Cap $500) */}
              <circle
                cx="188"
                cy="140"
                r="68"
                fill="url(#coreBloom)"
                opacity={0.35 + wfFillRatio * 0.65}
              />
              {/* Outer observatory dial ticks */}
              <g className="anim-orbit-cw">
                {dialTicksF4.map((t, idx) => (
                  <line
                    key={idx}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={wfCapReached ? "#FDDA24" : "#FFFFFF"}
                    strokeOpacity={t.major ? 0.35 : 0.12}
                    strokeWidth={t.major ? 1.1 : 0.8}
                  />
                ))}
              </g>
              {/* Track ring */}
              <circle
                cx="188"
                cy="140"
                r={wfRingR}
                fill="#07070A"
                stroke="#FFFFFF"
                strokeOpacity="0.14"
                strokeWidth="6"
              />
              {/* Dynamic radial gold fill arc */}
              <circle
                cx="188"
                cy="140"
                r={wfRingR}
                fill="none"
                stroke="#FDDA24"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={`${wfFillDash} ${wfRemainDash}`}
                transform="rotate(-90 188 140)"
                filter="url(#orbitalGoldGlow)"
                style={{ transition: "stroke-dasharray 280ms ease-out" }}
              />
              {/* Center ring label */}
              <text
                x="188"
                y="124"
                textAnchor="middle"
                fontSize="9.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Priority cap
              </text>
              <text
                x="188"
                y="144"
                textAnchor="middle"
                fontSize="14"
                fontWeight="600"
                fill="#FFFFFF"
                fontFamily="var(--font-mono), monospace"
              >
                ${wfPrio}
              </text>
              <text
                x="188"
                y="160"
                textAnchor="middle"
                fontSize="9.5"
                fill={wfCapReached ? "#FDDA24" : "#A1A1AA"}
                fontFamily="var(--font-mono), monospace"
              >
                {wfCapReached ? "Cap full · 100%" : `of $${WF_CAP} cap`}
              </text>

              {/* Tangential Escape Orbits (Overflow -> Artist & Studio) */}
              <path
                id="f4-ov1"
                d="M 244 118 C 282 90, 312 76, 360 76"
                fill="none"
                stroke={wfCapReached ? "#FDDA24" : "#FFFFFF"}
                strokeOpacity={wfCapReached ? 0.85 : 0.16}
                strokeWidth={wfCapReached ? 2 : 1.1}
                strokeDasharray={wfCapReached ? undefined : "4 6"}
              />
              <path
                id="f4-ov2"
                d="M 244 162 C 282 190, 312 204, 360 204"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity={wfCapReached ? 0.55 : 0.14}
                strokeWidth={wfCapReached ? 1.4 : 1.1}
                strokeDasharray={wfCapReached ? undefined : "4 6"}
              />

              {/* Overflow status label */}
              <text
                x="294"
                y="144"
                textAnchor="middle"
                fontSize="9.5"
                fill={wfCapReached ? "#FDDA24" : "#71717A"}
                fontFamily="var(--font-mono), monospace"
              >
                {wfCapReached ? `+$${wfOverflow} overflow` : "Waiting for cap"}
              </text>

              {/* Overflow particles only flow once the $500 cap is full */}
              {wfCapReached && (
                <>
                  <OrbitParticle pathId="f4-ov1" dur="2.0s" begin="0s" r={3.3} />
                  <OrbitParticle pathId="f4-ov1" dur="2.0s" begin="1.0s" r={2.5} />
                  <OrbitParticle pathId="f4-ov2" dur="2.4s" begin="0.4s" r={2.5} fill="#FFFFFF" glow={false} />
                </>
              )}

              {/* Overflow Destination Nodes */}
              <g>
                <circle
                  cx="360"
                  cy="76"
                  r="15"
                  fill="#08080B"
                  stroke={wfCapReached ? "#FDDA24" : "#FFFFFF"}
                  strokeOpacity={wfCapReached ? 0.9 : 0.2}
                  strokeWidth="1.3"
                />
                <circle
                  cx="360"
                  cy="76"
                  r="3"
                  fill={wfCapReached ? "#FDDA24" : "#52525B"}
                />
                <text
                  x="384"
                  y="73"
                  fontSize="11.5"
                  fontWeight="500"
                  fill={wfCapReached ? "#FFFFFF" : "#A1A1AA"}
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Artist{" "}
                  <tspan fontSize="9.5" fill="#A1A1AA" fontFamily="var(--font-mono), monospace">
                    80%
                  </tspan>
                </text>
                <text
                  x="384"
                  y="89"
                  fontSize="11.5"
                  fontWeight="600"
                  fill={wfCapReached ? "#FDDA24" : "#71717A"}
                  fontFamily="var(--font-mono), monospace"
                >
                  ${wfArtist.toFixed(0)}
                </text>
              </g>

              <g>
                <circle
                  cx="360"
                  cy="204"
                  r="12"
                  fill="#08080B"
                  stroke="#FFFFFF"
                  strokeOpacity={wfCapReached ? 0.5 : 0.2}
                  strokeWidth="1.2"
                />
                <circle
                  cx="360"
                  cy="204"
                  r="2.6"
                  fill={wfCapReached ? "#FFFFFF" : "#52525B"}
                />
                <text
                  x="384"
                  y="201"
                  fontSize="11.5"
                  fontWeight="500"
                  fill={wfCapReached ? "#FFFFFF" : "#A1A1AA"}
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Studio{" "}
                  <tspan fontSize="9.5" fill="#A1A1AA" fontFamily="var(--font-mono), monospace">
                    20%
                  </tspan>
                </text>
                <text
                  x="384"
                  y="217"
                  fontSize="11.5"
                  fontWeight="600"
                  fill={wfCapReached ? "#E4E4E7" : "#71717A"}
                  fontFamily="var(--font-mono), monospace"
                >
                  ${wfStudio.toFixed(0)}
                </text>
              </g>
            </svg>
          }
        />

        {/* 5 — Safe Payout Fallback (Holding Satellite Orbit) */}
        <FeatureSection
          id="vault"
          title="If one wallet isn't ready, everyone else still gets paid"
          description="On Stellar, a wallet must enable tokens like USDC once before receiving them. If one teammate forgets, everyone else still gets paid instantly while that teammate's share stays locked safely inside the contract until they click Claim."
          actionTitle="Check claimable balances"
          actionHref="/splits"
          visual={
            <svg
              viewBox="0 0 480 280"
              className="h-auto w-full"
              role="img"
              aria-label="Orbital diagram showing two recipients paid immediately while an unready wallet's share enters a safe golden holding orbit inside the contract"
            >
              {/* Source Split Node */}
              <circle cx="68" cy="140" r="32" fill="url(#coreBloom)" />
              <circle
                cx="68"
                cy="140"
                r="24"
                fill="#07070A"
                stroke="#FFFFFF"
                strokeOpacity="0.45"
                strokeWidth="1.3"
              />
              <text
                x="68"
                y="137"
                textAnchor="middle"
                fontSize="11"
                fontWeight="500"
                fill="#FFFFFF"
                fontFamily="var(--font-mono), monospace"
              >
                $100
              </text>
              <text
                x="68"
                y="150"
                textAnchor="middle"
                fontSize="8.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Split
              </text>

              {/* Top & Bottom direct paid paths */}
              <path
                id="f5-top"
                d="M 92 128 C 166 80, 240 52, 356 52"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.4"
                strokeWidth="1.4"
              />
              <path
                id="f5-bot"
                d="M 92 152 C 166 200, 240 228, 356 228"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.4"
                strokeWidth="1.4"
              />

              {/* Middle deflected path into safe holding orbit */}
              <path
                id="f5-mid"
                d="M 92 140 L 216 140"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.45"
                strokeWidth="1.3"
                strokeDasharray="4 5"
              />
              <path
                id="f5-orbit"
                d="M 356 106 A 34 34 0 1 1 355.9 106 Z"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.7"
                strokeWidth="1.5"
              />
              <path
                d="M 244 140 C 276 140, 294 114, 324 128"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.55"
                strokeWidth="1.3"
              />

              {/* Flowing particles: Top & Bottom paid, Middle circling safely */}
              <OrbitParticle pathId="f5-top" dur="2.5s" begin="0s" r={3} fill="#FFFFFF" glow={false} />
              <OrbitParticle pathId="f5-bot" dur="2.7s" begin="0.6s" r={3} fill="#FFFFFF" glow={false} />
              <OrbitParticle pathId="f5-mid" dur="2.2s" begin="0.2s" r={2.6} />
              <OrbitParticle pathId="f5-orbit" dur="3.6s" begin="0s" r={3.4} />
              <OrbitParticle pathId="f5-orbit" dur="3.6s" begin="1.8s" r={2.2} />

              {/* Blocked / Unready intermediate marker */}
              <circle
                cx="230"
                cy="140"
                r="13"
                fill="#07070A"
                stroke="#FFFFFF"
                strokeOpacity="0.28"
                strokeDasharray="3 3"
              />
              <line
                x1="225"
                y1="135"
                x2="235"
                y2="145"
                stroke="#A1A1AA"
                strokeWidth="1.3"
              />
              <line
                x1="235"
                y1="135"
                x2="225"
                y2="145"
                stroke="#A1A1AA"
                strokeWidth="1.3"
              />
              <text
                x="230"
                y="168"
                textAnchor="middle"
                fontSize="9.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Wallet not ready
              </text>

              {/* Top & Bottom Paid Nodes */}
              <g>
                <circle
                  cx="356"
                  cy="52"
                  r="13"
                  fill="#08080B"
                  stroke="#FFFFFF"
                  strokeOpacity="0.7"
                  strokeWidth="1.3"
                />
                <circle cx="356" cy="52" r="3" fill="#FFFFFF" />
                <text
                  x="380"
                  y="49"
                  fontSize="11.5"
                  fontWeight="500"
                  fill="#FFFFFF"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  Artist · $50
                </text>
                <text
                  x="380"
                  y="64"
                  fontSize="9.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-mono), monospace"
                >
                  Paid instantly
                </text>
              </g>

              <g>
                <circle
                  cx="356"
                  cy="228"
                  r="13"
                  fill="#08080B"
                  stroke="#FFFFFF"
                  strokeOpacity="0.7"
                  strokeWidth="1.3"
                />
                <circle cx="356" cy="228" r="3" fill="#FFFFFF" />
                <text
                  x="380"
                  y="225"
                  fontSize="11.5"
                  fontWeight="500"
                  fill="#FFFFFF"
                  fontFamily="var(--font-sans), sans-serif"
                >
                  You · $35
                </text>
                <text
                  x="380"
                  y="240"
                  fontSize="9.5"
                  fill="#A1A1AA"
                  fontFamily="var(--font-mono), monospace"
                >
                  Paid instantly
                </text>
              </g>

              {/* Center Holding Orbit Vault Label */}
              <text
                x="356"
                y="137"
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill="#FDDA24"
                fontFamily="var(--font-mono), monospace"
              >
                $15 held
              </text>
              <text
                x="356"
                y="151"
                textAnchor="middle"
                fontSize="8.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Claim anytime
              </text>
            </svg>
          }
        />

        {/* 6 — Auto-Refund for Mistakes (Gravitational Slingshot) */}
        <FeatureSection
          id="stray"
          title="Wrong route or wrong coin? Funds return to the sender"
          description="If someone sends funds to an unused MuxRoute address number or sends the wrong coin into your split, the contract will never trap it. Anyone can trigger an instant refund that returns 100% back to the original sender."
          actionTitle="Open stray-payment recovery"
          actionHref="/splits"
          visual={
            <svg
              viewBox="0 0 480 280"
              className="h-auto w-full"
              role="img"
              aria-label="Gravitational slingshot diagram showing a misplaced payment looping cleanly around an unused address orbit and returning 100% to the sender"
            >
              {/* Faint guide line */}
              <line
                x1="100"
                y1="140"
                x2="372"
                y2="140"
                stroke="#FFFFFF"
                strokeOpacity="0.06"
              />

              {/* Right Empty Void Orbit (Unused ID / Wrong Coin) */}
              <circle
                cx="350"
                cy="140"
                r="44"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.22"
                strokeWidth="1.2"
                strokeDasharray="5 6"
                className="anim-orbit-ccw"
              />
              <circle
                cx="350"
                cy="140"
                r="26"
                fill="#07070A"
                stroke="#FFFFFF"
                strokeOpacity="0.12"
              />
              <text
                x="350"
                y="137"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="500"
                fill="#FFFFFF"
                fontFamily="var(--font-mono), monospace"
              >
                ID #999
              </text>
              <text
                x="350"
                y="151"
                textAnchor="middle"
                fontSize="8.5"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Unused / wrong coin
              </text>

              {/* Continuous Gravitational Slingshot U-Turn Trajectory */}
              <path
                id="f6-slingshot"
                d="M 112 122 C 210 56, 396 42, 412 140 C 396 238, 210 224, 112 158"
                fill="none"
                stroke="#FDDA24"
                strokeOpacity="0.72"
                strokeWidth="1.8"
              />

              {/* Flowing gold comet making the full slingshot return */}
              <OrbitParticle pathId="f6-slingshot" dur="4.0s" begin="0s" r={3.8} />
              <OrbitParticle pathId="f6-slingshot" dur="4.0s" begin="2.0s" r={2.6} />

              {/* Trajectory labels */}
              <text
                x="236"
                y="68"
                textAnchor="middle"
                fontSize="10"
                fill="#A1A1AA"
                fontFamily="var(--font-sans), sans-serif"
              >
                Mistaken transfer enters contract
              </text>
              <text
                x="236"
                y="224"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="500"
                fill="#FDDA24"
                fontFamily="var(--font-mono), monospace"
              >
                100% bounced back to sender
              </text>

              {/* Left Sender Planet */}
              <circle cx="88" cy="140" r="36" fill="url(#coreBloom)" />
              <circle
                cx="88"
                cy="140"
                r="28"
                fill="#07070A"
                stroke="#FDDA24"
                strokeOpacity="0.85"
                strokeWidth="1.4"
              />
              <text
                x="88"
                y="137"
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="500"
                fill="#FFFFFF"
                fontFamily="var(--font-sans), sans-serif"
              >
                Sender
              </text>
              <text
                x="88"
                y="152"
                textAnchor="middle"
                fontSize="9"
                fill="#FDDA24"
                fontFamily="var(--font-mono), monospace"
              >
                Zero loss
              </text>
            </svg>
          }
        />
      </div>
    </section>
  );
}
