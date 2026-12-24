"use client";

import { useEffect, useRef } from "react";

// Halftone dot ramp and 4x4 Bayer matrix learned from ascii.rest/deep-reef:
// luminance is carried by dot size (" ·•●") + ordered dithering on a transparent canvas.
const DOTS = " ·•●";
const COVER = [0, 0.3, 0.6, 1] as const;
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
] as const;

// Quiet silver-white resting body matching Refract typography, warming to Stellar gold at the traveling crest.
const SILVER_PALETTE = [
  "#3f3f46",
  "#52525b",
  "#71717a",
  "#a1a1aa",
  "#d4d4d8",
  "#f4f4f5",
] as const;

const GOLD_PALETTE = [
  "#8a701a",
  "#b89620",
  "#deb826",
  "#FDDA24",
  "#ffe875",
  "#fff7cc",
] as const;

const FPS_INTERVAL_MS = 1000 / 15;

interface PrecomputedCell {
  c: number;
  r: number;
  base: number;
  phase: number;
  bayer: number;
}

interface VariantSpec {
  cols: number;
  rows: number;
  cellPx: number;
  a: number;
  b: number;
  sigma: number;
  cutoff: number;
  speed: number;
  goldThreshold: number;
}

const MARK_SPEC: VariantSpec = {
  // Borderless cap-height micro-mark (42x21px) beside the 20px Lora wordmark.
  cols: 14,
  rows: 7,
  cellPx: 3,
  a: 0.82,
  b: 1.06,
  sigma: 0.11,
  cutoff: 0.16,
  speed: 0.85,
  goldThreshold: 0.64,
};

export function buildInfinityField(spec: VariantSpec): PrecomputedCell[] {
  const samples = Array.from({ length: 200 }, (_, i) => {
    const s = (i / 200) * Math.PI * 2;
    const sinS = Math.sin(s);
    const cosS = Math.cos(s);
    const denom = 1 + sinS * sinS;
    return {
      s,
      x: (spec.a * cosS) / denom,
      y: (spec.b * sinS * cosS) / denom,
    };
  });

  const cells: PrecomputedCell[] = [];
  const aspectY = spec.rows / spec.cols;
  const twoSigmaSq = 2 * spec.sigma * spec.sigma;

  for (let r = 0; r < spec.rows; r++) {
    const ny = (((r + 0.5) / spec.rows) * 2 - 1) * aspectY;
    for (let c = 0; c < spec.cols; c++) {
      const nx = ((c + 0.5) / spec.cols) * 2 - 1;
      let minDistSq = Infinity;
      let bestS = 0;

      for (let i = 0; i < samples.length; i++) {
        const pt = samples[i];
        const dx = nx - pt.x;
        const dy = ny - pt.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < minDistSq) {
          minDistSq = dSq;
          bestS = pt.s;
        }
      }

      const base = Math.exp(-minDistSq / twoSigmaSq);
      if (base < spec.cutoff * 0.7) continue;

      cells.push({
        c,
        r,
        base,
        phase: bestS,
        bayer: (BAYER_4X4[(r & 3) * 4 + (c & 3)] + 0.5) / 16,
      });
    }
  }

  return cells;
}

export function quantizeAsciiCell(
  base: number,
  phase: number,
  bayer: number,
  t: number,
  spec: Pick<VariantSpec, "cutoff" | "speed" | "goldThreshold">
): { char: string; color: string } | null {
  const pulse = 0.5 + 0.5 * Math.cos(phase - t * spec.speed);
  const counterPulse = 0.5 + 0.5 * Math.cos(phase * 2 + t * (spec.speed * 0.6));
  const crest = Math.pow(pulse, 2.6);
  const caustic = 0.8 + 0.24 * crest + 0.06 * counterPulse;
  const level = Math.min(1, base * caustic);

  if (level < spec.cutoff) return null;

  const step = Math.min(3, Math.floor(level * 3 + bayer));
  if (step <= 0) return null;

  const want = Math.min(1, (level + 0.05) / COVER[step]);
  const palette = crest > spec.goldThreshold ? GOLD_PALETTE : SILVER_PALETTE;
  const colorIdx = Math.min(
    palette.length - 1,
    Math.floor(want * (palette.length - 1))
  );

  return { char: DOTS[step], color: palette[colorIdx] };
}

export function AsciiInfinityLogo({
  className = "",
}: {
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spec = MARK_SPEC;
  const width = spec.cols * spec.cellPx;
  const height = spec.rows * spec.cellPx;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const fontPx = Number((spec.cellPx / 0.54).toFixed(1));
    const font = `${fontPx}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    const field = buildInfinityField(spec);

    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let i = 0; i < field.length; i++) {
        const cell = field[i];
        const q = quantizeAsciiCell(cell.base, cell.phase, cell.bayer, t, spec);
        if (!q) continue;
        ctx.fillStyle = q.color;
        ctx.fillText(
          q.char,
          (cell.c + 0.5) * spec.cellPx,
          (cell.r + 0.5) * spec.cellPx + 0.3
        );
      }
    };

    const reducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    draw(0);
    if (reducedMotion) return;

    let rafId = 0;
    let visible = true;
    let lastFrame = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      if (!visible || document.hidden) {
        rafId = 0;
        return;
      }
      if (now - lastFrame >= FPS_INTERVAL_MS) {
        lastFrame = now;
        draw((now - startTime) / 1000);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (!rafId && visible && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              visible = entries[0]?.isIntersecting ?? true;
              if (visible) start();
            },
            { threshold: 0.05 }
          )
        : null;
    observer?.observe(canvas);

    const onVisibility = () => {
      if (!document.hidden) start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    start();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [spec, width, height]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block shrink-0 ${className}`}
      style={{ width: `${width}px`, height: `${height}px` }}
    />
  );
}
