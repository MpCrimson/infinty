"use client";

import { useEffect, useRef } from "react";

/**
 * Unified whitish-black drifting monochrome Aurora background rendered site-wide
 * behind Hero, Deck, Footer, and all App pages (/create, /splits, /pay, /share)
 * with zero seams between sections.
 */
export function MonochromeAuroraBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050507]"
    >
      {/* Upper-left soft silver-white aurora mist */}
      <div
        className="anim-aurora-a absolute -left-[12%] -top-[18%] h-[66vh] w-[62vw] rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(255, 255, 255, 0.22) 0%, rgba(220, 222, 230, 0.1) 38%, rgba(255, 255, 255, 0) 72%)",
          filter: "blur(56px)",
        }}
      />
      {/* Upper-right secondary charcoal-white light cloud */}
      <div
        className="anim-aurora-b absolute -right-[10%] top-[6%] h-[58vh] w-[52vw] rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(235, 236, 242, 0.16) 0%, rgba(190, 194, 204, 0.07) 42%, rgba(255, 255, 255, 0) 74%)",
          filter: "blur(64px)",
        }}
      />
      {/* Bottom-center broad whitish-black dome */}
      <div
        className="anim-aurora-c absolute -bottom-[24%] left-[12%] h-[68vh] w-[76vw] rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(255, 255, 255, 0.2) 0%, rgba(212, 214, 222, 0.09) 42%, rgba(255, 255, 255, 0) 72%)",
          filter: "blur(60px)",
        }}
      />
    </div>
  );
}

interface FreeGoldLine {
  x: number;
  yBase: number;
  length: number;
  speed: number;
  slope: number;
  waveAmp: number;
  waveFreq: number;
  wavePhase: number;
  width: number;
  alpha: number;
}

function spawnGoldLine(
  w: number,
  h: number,
  randomInitialX: boolean
): FreeGoldLine {
  const length = 220 + Math.random() * 280;
  return {
    x: randomInitialX
      ? -length + Math.random() * (w + length * 1.4)
      : -length - Math.random() * 260,
    yBase: h * (0.08 + Math.random() * 0.84),
    length,
    speed: 42 + Math.random() * 58,
    slope: (Math.random() - 0.5) * 0.14,
    waveAmp: 14 + Math.random() * 34,
    waveFreq: 0.0022 + Math.random() * 0.0026,
    wavePhase: Math.random() * Math.PI * 2,
    width: 0.85 + Math.random() * 0.9,
    alpha: 0.28 + Math.random() * 0.42,
  };
}

/**
 * Free-roaming, trackless gold filaments drifting organically from left to right
 * behind the lower half of the feature deck. Each line respawns with a fresh
 * random height, slope, and wave curve after exiting right — zero rails or tracks.
 */
export function DeckGoldDriftLines() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let lines: FreeGoldLine[] = [];
    let rafId = 0;
    let lastTs = 0;

    const initSize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);

      if (lines.length === 0) {
        // Keep count restrained (11 free-roaming threads) so motion stays organic, not crowded.
        lines = Array.from({ length: 11 }, () =>
          spawnGoldLine(width, height, true)
        );
      }
    };

    const drawFilament = (line: FreeGoldLine) => {
      const xStart = line.x;
      const xEnd = line.x + line.length;
      const samples = 18;
      const yAt = (x: number) =>
        line.yBase +
        (x - width * 0.5) * line.slope +
        Math.sin(x * line.waveFreq + line.wavePhase) * line.waveAmp;

      const grad = ctx.createLinearGradient(
        xStart,
        yAt(xStart),
        xEnd,
        yAt(xEnd)
      );
      grad.addColorStop(0, "rgba(253, 218, 36, 0)");
      grad.addColorStop(0.22, `rgba(253, 218, 36, ${(line.alpha * 0.75).toFixed(3)})`);
      grad.addColorStop(0.68, `rgba(253, 218, 36, ${line.alpha.toFixed(3)})`);
      grad.addColorStop(1, "rgba(253, 218, 36, 0)");

      ctx.beginPath();
      for (let s = 0; s <= samples; s++) {
        const px = xStart + (line.length * s) / samples;
        const py = yAt(px);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = line.width;
      ctx.lineCap = "round";
      ctx.stroke();
    };

    const tick = (now: number) => {
      if (lastTs === 0) lastTs = now;
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        line.x += line.speed * dt;
        line.wavePhase += 0.25 * dt;

        if (line.x > width + 80) {
          lines[i] = spawnGoldLine(width, height, false);
        }
        drawFilament(lines[i]);
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    initSize();
    const ro = new ResizeObserver(initSize);
    ro.observe(canvas);

    if (reducedMotion) {
      tick(performance.now());
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 top-[42%] z-0 overflow-hidden"
      style={{
        maskImage:
          "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 18%, rgba(0,0,0,1) 85%, transparent 100%)",
        WebkitMaskImage:
          "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 18%, rgba(0,0,0,1) 85%, transparent 100%)",
      }}
    >
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}
