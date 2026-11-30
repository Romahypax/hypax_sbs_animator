import { useEffect, useRef } from 'react';

const WHITE_COUNT = 52;
const COLOR_COUNT = 16;
const TOTAL_COUNT = WHITE_COUNT + COLOR_COUNT;
// xNorm, yNorm, radius, speedY, swayAmp, swayFreq, phase, hueBase, hueSpeed
const STRIDE = 9;
const PAD = 14;

export function SnowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const flakes = new Float32Array(TOTAL_COUNT * STRIDE);
    for (let i = 0; i < TOTAL_COUNT; i++) {
      const base = i * STRIDE;
      const isColored = i >= WHITE_COUNT;
      flakes[base] = Math.random(); // xNorm
      flakes[base + 1] = Math.random(); // yNorm
      flakes[base + 2] = isColored
        ? 2.8 + Math.random() * 1.8 // rounder dots
        : 1.2 + Math.random() * 1.4; // fine snow dots
      flakes[base + 3] = isColored
        ? 18 + Math.random() * 18 // 18..36 px/s
        : 20 + Math.random() * 26; // 20..46 px/s
      flakes[base + 4] = 8 + Math.random() * 16; // swayAmp px
      flakes[base + 5] = 0.45 + Math.random() * 0.65; // swayFreq rad/s
      flakes[base + 6] = Math.random() * Math.PI * 2; // phase
      flakes[base + 7] = ((i - WHITE_COUNT) * 137.508 + Math.random() * 40) % 360; // hueBase
      flakes[base + 8] = 36 + Math.random() * 32; // hueSpeed deg/s
    }

    let animTime = 0;

    const drawFrame = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const spanX = width + PAD * 2;
      const spanY = height + PAD * 2;

      // 1. Batched white snow dots (3 draw calls total)
      const bucketAlphas = [0.38, 0.58, 0.8];
      for (let b = 0; b < 3; b++) {
        ctx.fillStyle = `rgba(255, 255, 255, ${bucketAlphas[b]})`;
        ctx.beginPath();
        for (let i = b; i < WHITE_COUNT; i += 3) {
          const base = i * STRIDE;
          const sway = Math.sin(t * flakes[base + 5] + flakes[base + 6]) * flakes[base + 4];
          const rawX = flakes[base] * width + sway;
          const x = ((((rawX + PAD) % spanX) + spanX) % spanX) - PAD;
          const y = ((flakes[base + 1] * spanY + t * flakes[base + 3]) % spanY) - PAD;
          const r = flakes[base + 2];
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      // 2. Rounder iridescent dots smoothly shifting colors
      for (let i = WHITE_COUNT; i < TOTAL_COUNT; i++) {
        const base = i * STRIDE;
        const sway = Math.sin(t * flakes[base + 5] + flakes[base + 6]) * flakes[base + 4];
        const rawX = flakes[base] * width + sway;
        const x = ((((rawX + PAD) % spanX) + spanX) % spanX) - PAD;
        const y = ((flakes[base + 1] * spanY + t * flakes[base + 3]) % spanY) - PAD;
        const r = flakes[base + 2];
        const hue = (flakes[base + 7] + t * flakes[base + 8]) % 360;
        const shimmer = 0.56 + 0.18 * Math.sin(t * 1.5 + flakes[base + 6]);

        // Soft outer halo
        ctx.fillStyle = `hsla(${hue.toFixed(1)}, 88%, 78%, ${(shimmer * 0.24).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.7, 0, Math.PI * 2);
        ctx.fill();

        // Crisp round colored core
        ctx.fillStyle = `hsla(${hue.toFixed(1)}, 86%, 76%, ${shimmer.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const resize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame(animTime);
    };

    resize();

    let rafId = 0;
    let lastTime = 0;

    const tick = (now: number) => {
      if (lastTime === 0) {
        lastTime = now;
      }
      if (!document.hidden) {
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;
        animTime += dt;
        drawFrame(animTime);
      } else {
        lastTime = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="snow-overlay" aria-hidden="true" />;
}
