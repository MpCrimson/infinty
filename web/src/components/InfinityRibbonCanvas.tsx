"use client";

import { useEffect, useRef } from "react";

interface Particle {
  u0: number;
  v: number; // [-1, 1] across ribbon width (arcsine-distributed for crisp rim density)
  speed: number;
  jitterX: number;
  jitterY: number;
  jitterZ: number;
  radius: number;
  baseAlpha: number;
  isTeal: boolean;
  isSpray: boolean;
}

// Deterministic mulberry32 PRNG so the sculptural ribbon density is identical every load.
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildParticles(count: number): Particle[] {
  const rand = createRng(20261217);
  const list: Particle[] = [];

  for (let i = 0; i < count; i++) {
    const isSpray = rand() < 0.1;
    // Strong arcsine edge concentration produces crisp luminous ribbon rims with airy dotted interiors.
    const rawV = Math.sin((rand() - 0.5) * Math.PI);
    const edgeSigned = Math.sign(rawV) * Math.pow(Math.abs(rawV), 0.72);
    const v = isSpray ? edgeSigned * (1.05 + rand() * 0.36) : edgeSigned;

    const spread = isSpray ? 0.042 : 0.009;
    const jitterX = (rand() - 0.5) * spread;
    const jitterY = (rand() - 0.5) * spread;
    const jitterZ = (rand() - 0.5) * spread;

    const edgeBoost = Math.pow(Math.min(1, Math.abs(edgeSigned)), 1.4);
    const radius = isSpray
      ? 0.6 + rand() * 0.55
      : 0.75 + rand() * 0.85 + edgeBoost * 0.45;
    const baseAlpha = isSpray
      ? 0.12 + rand() * 0.22
      : 0.22 + rand() * 0.38 + edgeBoost * 0.34;

    list.push({
      u0: rand() * Math.PI * 2,
      v,
      speed: 0.042 + rand() * 0.032,
      jitterX,
      jitterY,
      jitterZ,
      radius,
      baseAlpha,
      isTeal: rand() < 0.26,
      isSpray,
    });
  }
  return list;
}

function sampleCenter(u: number): [number, number, number] {
  const s = Math.sin(u);
  const c = Math.cos(u);
  const denom = 1 + s * s;
  const bx = c / denom;
  const by = (s * c) / denom;
  // Slightly fuller right lobe & sweeping figure-8 asymmetry matching the sculptural Möbius ribbon.
  const lobeScale = bx > 0 ? 1 + 0.17 * bx : 1 - 0.04 * -bx;
  const x = bx * 1.12;
  const y = by * 1.06 * lobeScale;
  const z = s * 0.26 + Math.sin(2 * u) * 0.09;
  return [x, y, z];
}

export function InfinityRibbonCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const particles = buildParticles(14500);
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let elapsed = 0;
    let lastTs = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };

    const drawFrame = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Keep both outer loops cleanly framed inside desktop & mobile viewports.
      const scale = Math.min(width * 0.37, height * 0.62, 495);
      const cx = width * 0.5;
      const cy = height * 0.485;

      // Subtle living 3D camera sway around the sculptural tilt.
      const rotX = 0.24 + Math.sin(t * 0.22) * 0.04;
      const rotY = -0.15 + Math.cos(t * 0.17) * 0.035;
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);

      const eps = 0.004;
      const fov = 3.1;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const u = p.u0 + t * p.speed;

        const [x0, y0, z0] = sampleCenter(u);
        const [x1, y1, z1] = sampleCenter(u + eps);

        // Unit tangent vector T
        let tx = x1 - x0;
        let ty = y1 - y0;
        let tz = z1 - z0;
        const tLen = Math.hypot(tx, ty, tz) || 1;
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;

        // Normal N = normalize(T x (0, 0, 1)) = normalize(ty, -tx, 0)
        let nx = ty;
        let ny = -tx;
        const nLen = Math.hypot(nx, ny) || 1;
        nx /= nLen;
        ny /= nLen;

        // Binormal B = T x N
        const bx = -tz * ny;
        const by = tz * nx;
        const bz = tx * ny - ty * nx;

        // Continuous Möbius twist along the loop: pinches into sharp dense ridges & fans into wide airy veils.
        const twist = 1.5 * u + 0.52;
        const ct = Math.cos(twist);
        const st = Math.sin(twist);

        const rx = ct * nx + st * bx;
        const ry = ct * ny + st * by;
        const rz = st * bz;

        // Wider, billowy veil on the right lobe and tighter crisp ribbon sweep on the left lobe.
        const rightFan = x0 > 0 ? 1 + 0.72 * Math.min(1, x0) : 0.76;
        const halfWidth = 0.135 * rightFan;
        const offset = p.v * halfWidth;

        const px = x0 + rx * offset + p.jitterX;
        const py = y0 + ry * offset + p.jitterY;
        const pz = z0 + rz * offset + p.jitterZ;

        // Apply 3D camera rotation (Y then X)
        const xY = px * cosY + pz * sinY;
        const zY = -px * sinY + pz * cosY;
        const yX = py * cosX - zY * sinX;
        const zX = py * sinX + zY * cosX;

        const persp = fov / (fov + zX);
        const sx = cx + xY * scale * persp;
        const sy = cy + yX * scale * persp;

        // Depth shading & gentle center halo fade so monument headline stays crisp while rims stay vivid.
        const depthBoost = Math.max(0.55, Math.min(1.25, (persp - 0.6) * 1.55));
        const dxCenter = (sx - cx) / (scale * 0.68);
        const dyCenter = (sy - cy) / (scale * 0.42);
        const centerDist = Math.hypot(dxCenter, dyCenter);
        const textHaloFade =
          centerDist < 0.8 ? 0.34 + 0.66 * (centerDist / 0.8) : 1;

        const alpha = Math.min(
          0.82,
          p.baseAlpha * depthBoost * textHaloFade * (p.isTeal ? 1.05 : 0.92)
        );
        if (alpha < 0.04) continue;

        ctx.fillStyle = p.isTeal
          ? `rgba(15, 118, 110, ${alpha.toFixed(3)})`
          : `rgba(17, 17, 17, ${alpha.toFixed(3)})`;

        const r = p.radius * persp;
        ctx.fillRect(sx - r * 0.5, sy - r * 0.5, r, r);
      }
    };

    resize();
    drawFrame(0);

    const onResize = () => {
      resize();
      drawFrame(elapsed);
    };
    window.addEventListener("resize", onResize);

    if (!reducedMotion) {
      const loop = (ts: number) => {
        if (lastTs === 0) lastTs = ts;
        const dt = Math.min(0.05, (ts - lastTs) / 1000);
        lastTs = ts;
        elapsed += dt;
        drawFrame(elapsed);
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.removeEventListener("resize", onResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
