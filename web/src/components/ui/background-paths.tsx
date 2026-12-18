"use client";

import { useEffect, useMemo, useRef } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";

interface StrandSpec {
  id: number;
  position: 1 | -1;
  d: string;
  stroke: string;
  opacity: number;
  width: number;
  /** Tight brush stagger within the ribbon during intro Passes 1 & 2 */
  introDelay: number;
  /** Wait before joining Act 3 slow overlapping traffic after Pass 2 clears */
  trafficWait: number;
  /** Partial ribbon length (38..56 of 100) so Act 3 forms ∞ gradually, never a static full photo */
  trafficDash: number;
  /** Slow glide time (seconds) across full path in Act 3 */
  trafficTravelDur: number;
  /** Off-screen pause (seconds) between traffic waves in Act 3 */
  trafficGapDur: number;
  /** Initial direction in Act 3: 1 = left->right, -1 = right->left */
  trafficInitDir: 1 | -1;
}

const PASS1_DRAW = 3.5; // Top-Left -> builds ∞ -> touches Bottom-Right
const PASS1_EXIT = 3.5; // Immediately peels away from Top-Left out Bottom-Right
const PASS1_END = PASS1_DRAW + PASS1_EXIT; // 7.0s
const TURNAROUND_GAP = 0.35;
const PASS2_START = PASS1_END + TURNAROUND_GAP; // 7.35s
const PASS2_DRAW = 3.5; // Re-enters from Bottom-Right -> builds ∞ -> touches Top-Left
const PASS2_EXIT = 3.5; // Immediately peels away from Bottom-Right out Top-Left
const PASS2_END = PASS2_START + PASS2_DRAW + PASS2_EXIT; // 14.35s

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

/**
 * Generates 26 C1-continuous SVG ribbon strands per sweep direction:
 *  - position =  1: Top-Left -> ∞ -> Bottom-Right (leads first)
 *  - position = -1: Bottom-Left -> ∞ -> Top-Right (trails by +1.55s for clear time separation)
 */
function buildInfinityRibbonPaths(position: 1 | -1): StrandSpec[] {
  const count = 26;
  const flipY = (y: number) => (position === 1 ? y : 600 - y);
  const fmt = (n: number) => n.toFixed(1);

  return Array.from({ length: count }, (_, i) => {
    const k = i - (count - 1) / 2;
    const outerSpread = k * 10.5;
    const lobeScale = 1 + k * 0.0155;
    const cx = 600 + k * 1.0;
    const cy = 300 + k * 1.3;

    const rx = cx + 355 * lobeScale;
    const lx = cx - 355 * lobeScale;
    const ryAmp = 204 * lobeScale;
    const tx = 162 * lobeScale;
    const ty = 112 * lobeScale;

    const p0x = -380;
    const p0y = flipY(28 + outerSpread);
    const e1x = 110;
    const e1y = flipY(90 + outerSpread * 0.65);

    const xOutX = 1090;
    const xOutY = flipY(510 + outerSpread * 0.65);
    const pEndX = 1580;
    const pEndY = flipY(572 + outerSpread);

    const d = [
      // 1. Entry sweep from left into center crossing
      `M ${fmt(p0x)} ${fmt(p0y)}`,
      `C ${fmt(e1x)} ${fmt(e1y)}, ${fmt(cx - tx)} ${fmt(flipY(cy - ty))}, ${fmt(cx)} ${fmt(flipY(cy))}`,
      // 2. Right lobe lower half -> far-right apex (vertical tangent)
      `C ${fmt(cx + tx)} ${fmt(flipY(cy + ty))}, ${fmt(rx)} ${fmt(flipY(cy + ryAmp))}, ${fmt(rx)} ${fmt(flipY(cy))}`,
      // 3. Right lobe upper half -> back through center
      `C ${fmt(rx)} ${fmt(flipY(cy - ryAmp))}, ${fmt(cx + tx)} ${fmt(flipY(cy - ty))}, ${fmt(cx)} ${fmt(flipY(cy))}`,
      // 4. Left lobe lower half -> far-left apex (vertical tangent)
      `C ${fmt(cx - tx)} ${fmt(flipY(cy + ty))}, ${fmt(lx)} ${fmt(flipY(cy + ryAmp))}, ${fmt(lx)} ${fmt(flipY(cy))}`,
      // 5. Left lobe upper half -> back through center
      `C ${fmt(lx)} ${fmt(flipY(cy - ryAmp))}, ${fmt(cx - tx)} ${fmt(flipY(cy - ty))}, ${fmt(cx)} ${fmt(flipY(cy))}`,
      // 6. Smooth exit continuation out past far right edge
      `C ${fmt(cx + tx)} ${fmt(flipY(cy + ty))}, ${fmt(xOutX)} ${fmt(xOutY)}, ${fmt(pEndX)} ${fmt(pEndY)}`,
    ].join(" ");

    const isAccent = i % 3 === 0 || i % 5 === 0;
    const edgeWeight = Math.abs(k) / ((count - 1) / 2);

    // Clear 1.55s time separation between Top-Left->Bottom-Right and Bottom-Left->Top-Right.
    // Within each ribbon, a 1.65s stagger lets the leading lines touch bottom-right and begin
    // peeling away from top-left while trailing strands finish weaving the infinity.
    const groupTimeDiff = position === 1 ? 0 : 1.55;
    const strandStagger = (i / (count - 1)) * 1.65;

    // In Act 3 (slow overlapping traffic): first group starts immediately (0..0.9s) while
    // Pass 2's bottom-left lines are still slowly leaving; remaining strands stagger across ~18s.
    const bucket = (i * 7 + (position === 1 ? 0 : 5)) % count;
    const trafficWait =
      position === 1 && i < 6 ? i * 0.22 : (bucket / count) * 18.5;

    return {
      id: i,
      position,
      d,
      stroke: isAccent ? "#FDDA24" : "#E5C14A",
      opacity: isAccent
        ? 0.42 + edgeWeight * 0.44
        : 0.16 + edgeWeight * 0.24,
      width: isAccent ? 0.95 + edgeWeight * 0.7 : 0.65 + edgeWeight * 0.4,
      introDelay: groupTimeDiff + strandStagger,
      trafficWait,
      trafficDash: 36 + ((i * 5 + (position === 1 ? 0 : 7)) % 18), // 36..53% of path
      trafficTravelDur: 18 + ((i * 3 + (position === 1 ? 0 : 4)) % 9), // 18..26s slow traffic
      trafficGapDur: 5 + ((i * 5) % 7), // 5..11s breather between passes
      // Top-left strands launch forward first into traffic; select strands counter-flow for rich traffic.
      trafficInitDir: position === 1 && i < 6 ? 1 : i % 3 === 0 ? -1 : 1,
    };
  });
}

function computeStrandFrame(
  spec: StrandSpec,
  elapsedSec: number
): { dashArray: string; dashOffset: number; opacity: number } {
  const t = elapsedSec - spec.introDelay;

  // Before strand begins entering from the left
  if (t <= 0) {
    return { dashArray: "100 104", dashOffset: 101, opacity: 0 };
  }

  // ACT 1 — Pass 1: Enter Left -> Build full ∞ -> Touch Right -> Immediately leave Left-to-Right
  if (t < PASS1_DRAW) {
    const p = easeInOutSine(t / PASS1_DRAW);
    return {
      dashArray: "100 104",
      dashOffset: 101 * (1 - p),
      opacity: spec.opacity,
    };
  }
  if (t < PASS1_END) {
    const p = easeInOutSine((t - PASS1_DRAW) / PASS1_EXIT);
    return {
      dashArray: "100 104",
      dashOffset: -101 * p,
      opacity: spec.opacity,
    };
  }

  // Brief off-screen breath on the right before returning
  if (t < PASS2_START) {
    return { dashArray: "100 104", dashOffset: -101, opacity: 0 };
  }

  // ACT 2 — Pass 2: Re-enter Right -> Build full ∞ in reverse -> Touch Left -> Immediately leave Right-to-Left
  const t2 = t - PASS2_START;
  if (t2 < PASS2_DRAW) {
    const p = easeInOutSine(t2 / PASS2_DRAW);
    return {
      dashArray: "100 104",
      dashOffset: -101 * (1 - p),
      opacity: spec.opacity,
    };
  }
  if (t2 < PASS2_DRAW + PASS2_EXIT) {
    const p = easeInOutSine((t2 - PASS2_DRAW) / PASS2_EXIT);
    return {
      dashArray: "100 104",
      dashOffset: 101 * p,
      opacity: spec.opacity,
    };
  }

  // ACT 3 — Perpetual Slow Overlapping Traffic
  // Partial-length ribbons glide slowly in alternating directions so ∞ is always
  // softly forming & dissolving — never a full static snapshot, never invisible.
  const u = t - PASS2_END - spec.trafficWait;
  const L = spec.trafficDash;
  const gap = 100 + L + 10;
  const dashArray = `${L} ${gap}`;
  const offLeft = L + 2;
  const offRight = -102;

  if (u <= 0) {
    return { dashArray, dashOffset: offLeft, opacity: 0 };
  }

  const cycleLen = spec.trafficTravelDur + spec.trafficGapDur;
  const cycleIdx = Math.floor(u / cycleLen);
  const inCycle = u - cycleIdx * cycleLen;

  if (inCycle >= spec.trafficTravelDur) {
    return { dashArray, dashOffset: offLeft, opacity: 0 };
  }

  const p = easeInOutSine(inCycle / spec.trafficTravelDur);
  const dir = cycleIdx % 2 === 0 ? spec.trafficInitDir : -spec.trafficInitDir;
  const dashOffset =
    dir === 1
      ? offLeft + (offRight - offLeft) * p
      : offRight + (offLeft - offRight) * p;

  return {
    dashArray,
    dashOffset,
    opacity: spec.opacity * 0.88,
  };
}

export function InfinityBackgroundPathsLayer() {
  const allStrands = useMemo(
    () => [...buildInfinityRibbonPaths(1), ...buildInfinityRibbonPaths(-1)],
    []
  );
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);

  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      allStrands.forEach((spec, idx) => {
        const el = pathRefs.current[idx];
        if (!el) return;
        el.style.strokeDasharray = "none";
        el.style.strokeDashoffset = "0";
        el.style.strokeOpacity = String(spec.opacity * 0.55);
      });
      return;
    }

    let rafId = 0;
    let lastTs = 0;
    // Start 0.45s in so the first gold/white strands are already visibly entering from top-left on frame 1.
    let elapsed = 0.45;

    const render = (now: number) => {
      if (lastTs === 0) lastTs = now;
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      elapsed += dt;

      for (let i = 0; i < allStrands.length; i++) {
        const el = pathRefs.current[i];
        if (!el) continue;
        const frame = computeStrandFrame(allStrands[i], elapsed);
        el.style.strokeDasharray = frame.dashArray;
        el.style.strokeDashoffset = frame.dashOffset.toFixed(2);
        el.style.strokeOpacity = frame.opacity.toFixed(3);
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [allStrands]);

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ contain: "paint" }}
    >
      <svg
        className="h-full w-full"
        viewBox="0 0 1200 600"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        aria-hidden="true"
      >
        <title>Infinity Flow Paths</title>
        <g transform="translate(600 300) rotate(-45) scale(0.84) translate(-600 -300)">
          {allStrands.map((spec, idx) => (
            <path
              key={`${spec.position}-${spec.id}`}
              ref={(el) => {
                pathRefs.current[idx] = el;
              }}
              d={spec.d}
              pathLength={100}
              stroke={spec.stroke}
              strokeWidth={spec.width}
              strokeLinecap="round"
              style={{
                strokeDasharray: "100 104",
                strokeDashoffset: "101",
                strokeOpacity: "0",
              }}
            />
          ))}
        </g>
      </svg>

      {/* Center legibility vignette only — keeps whitish-black Aurora continuous edge-to-edge */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(36% 34% at 50% 49%, rgba(5, 5, 7, 0.62) 0%, rgba(5, 5, 7, 0.2) 56%, rgba(5, 5, 7, 0) 100%)",
        }}
      />
    </div>
  );
}

export function BackgroundPaths({
  title = "One Contract Infinite Splits",
}: {
  title?: string;
}) {
  const words = title.split(" ");

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-black text-white">
      <InfinityBackgroundPathsLayer />

      <div className="container relative z-10 mx-auto px-4 text-center md:px-6">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.9 }}
          className="mx-auto max-w-4xl"
        >
          <h1 className="mb-8 font-serif text-5xl font-normal tracking-[-0.03em] sm:text-7xl md:text-8xl">
            {words.map((word, wordIndex) => (
              <span key={wordIndex} className="mr-4 inline-block last:mr-0">
                {word}
              </span>
            ))}
          </h1>

          <Button
            variant="gold"
            size="lg"
            className="pl-6 pr-2 text-base font-medium"
          >
            <span>Start Building</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-white">
              →
            </span>
          </Button>
        </motion.div>
      </div>
    </div>
  );
}
