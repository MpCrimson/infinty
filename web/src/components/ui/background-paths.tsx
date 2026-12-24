"use client";

import { useEffect, useMemo, useRef } from "react";

interface StrandSpec {
  id: number;
  position: 1 | -1;
  d: string;
  stroke: string;
  opacity: number;
  width: number;
  /** Phase offset so strands are smoothly staggered across incoming/outgoing flow */
  trafficWait: number;
  /** Partial ribbon length (36..53% of path) so ∞ softly forms and dissolves continuously */
  trafficDash: number;
  /** Slow glide time (seconds) across full path */
  trafficTravelDur: number;
  /** Off-screen pause (seconds) between traffic waves */
  trafficGapDur: number;
  /** Initial direction: 1 = left->right, -1 = right->left */
  trafficInitDir: 1 | -1;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

/**
 * Generates 26 C1-continuous SVG ribbon strands per sweep direction:
 *  - position =  1: Top-Left -> ∞ -> Bottom-Right
 *  - position = -1: Bottom-Left -> ∞ -> Top-Right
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

    const p0x = -240;
    const p0y = flipY(28 + outerSpread);
    const e1x = 110;
    const e1y = flipY(90 + outerSpread * 0.65);

    const xOutX = 1090;
    const xOutY = flipY(510 + outerSpread * 0.65);
    const pEndX = 1440;
    const pEndY = flipY(572 + outerSpread);

    const d = [
      `M ${fmt(p0x)} ${fmt(p0y)}`,
      `C ${fmt(e1x)} ${fmt(e1y)}, ${fmt(cx - tx)} ${fmt(flipY(cy - ty))}, ${fmt(cx)} ${fmt(flipY(cy))}`,
      `C ${fmt(cx + tx)} ${fmt(flipY(cy + ty))}, ${fmt(rx)} ${fmt(flipY(cy + ryAmp))}, ${fmt(rx)} ${fmt(flipY(cy))}`,
      `C ${fmt(rx)} ${fmt(flipY(cy - ryAmp))}, ${fmt(cx + tx)} ${fmt(flipY(cy - ty))}, ${fmt(cx)} ${fmt(flipY(cy))}`,
      `C ${fmt(cx - tx)} ${fmt(flipY(cy + ty))}, ${fmt(lx)} ${fmt(flipY(cy + ryAmp))}, ${fmt(lx)} ${fmt(flipY(cy))}`,
      `C ${fmt(lx)} ${fmt(flipY(cy - ryAmp))}, ${fmt(cx - tx)} ${fmt(flipY(cy - ty))}, ${fmt(cx)} ${fmt(flipY(cy))}`,
      `C ${fmt(cx + tx)} ${fmt(flipY(cy + ty))}, ${fmt(xOutX)} ${fmt(xOutY)}, ${fmt(pEndX)} ${fmt(pEndY)}`,
    ].join(" ");

    const isAccent = i % 3 === 0 || i % 5 === 0;
    const edgeWeight = Math.abs(k) / ((count - 1) / 2);

    const bucket = (i * 7 + (position === 1 ? 0 : 11)) % count;
    const trafficTravelDur = 11 + ((i * 3 + (position === 1 ? 0 : 4)) % 6); // 11..16s crisp continuous glide
    const trafficGapDur = 2.5 + ((i * 5) % 4); // 2.5..5.5s breather between passes
    const cycleLen = trafficTravelDur + trafficGapDur;
    const trafficWait = (bucket / count) * cycleLen;

    return {
      id: i,
      position,
      d,
      stroke: isAccent ? "#FDDA24" : "#E5C14A",
      opacity: isAccent
        ? 0.44 + edgeWeight * 0.44
        : 0.18 + edgeWeight * 0.24,
      width: isAccent ? 0.95 + edgeWeight * 0.7 : 0.65 + edgeWeight * 0.4,
      trafficWait,
      trafficDash: 28 + ((i * 5 + (position === 1 ? 0 : 7)) % 15), // 28..42% clearly entering & leaving
      trafficTravelDur,
      trafficGapDur,
      trafficInitDir: i % 2 === 0 ? 1 : -1,
    };
  });
}

function computeStrandFrame(
  spec: StrandSpec,
  elapsedSec: number
): { dashArray: string; dashOffset: number; opacity: number } {
  // Continuous overlapping traffic: lines smoothly enter, weave ∞, and leave right from frame 1.
  const L = spec.trafficDash;
  const gap = 100 + L + 10;
  const dashArray = `${L} ${gap}`;
  const offLeft = L + 2;
  const offRight = -102;

  const cycleLen = spec.trafficTravelDur + spec.trafficGapDur;
  const u = elapsedSec + spec.trafficWait;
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
    let elapsed = 0;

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
              strokeDasharray: "40 150",
              strokeDashoffset: "42",
              strokeOpacity: "0",
            }}
          />
        ))}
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
