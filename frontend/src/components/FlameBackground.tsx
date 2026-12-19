'use client';

import { useEffect, useRef } from 'react';

type Point = { x: number; y: number };
type Ribbon = { start: number; end: number; base: number; rise: number; width: number; seed: number; opacity: number };

const lightRibbons: Ribbon[] = [
  { start: -.22, end: 1.20, base: 1.09, rise: .30, width: .19, seed: .4, opacity: .98 },
  { start: -.18, end: 1.13, base: 1.05, rise: .24, width: .11, seed: 1.6, opacity: .83 },
  { start: .12, end: 1.22, base: 1.10, rise: .47, width: .15, seed: 3.8, opacity: .75 },
  { start: .31, end: 1.20, base: .44, rise: .59, width: .13, seed: 2.5, opacity: .92 },
  { start: .36, end: 1.13, base: .41, rise: .47, width: .075, seed: 5.2, opacity: .83 },
  { start: .65, end: 1.20, base: .79, rise: .63, width: .12, seed: 8.4, opacity: .64 },
];
const darkRibbons: Ribbon[] = [
  { start: -.42, end: 1.29, base: 1.00, rise: .44, width: .14, seed: 3.2, opacity: .92 },
  { start: -.37, end: 1.29, base: .99, rise: .42, width: .09, seed: 5.7, opacity: .90 },
  { start: -.29, end: 1.32, base: .93, rise: .48, width: .095, seed: 7.1, opacity: .62 },
];

const tau = Math.PI * 2;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

// The edges follow separate continuous curves instead of translating a static image.
function sample(ribbon: Ribbon, u: number, edge: number, width: number, height: number, t: number): Point {
  const s = ribbon.seed;
  const envelope = Math.pow(Math.max(0, Math.sin(Math.PI * u)), .67);
  const drift = Math.sin(u * tau * 1.13 - t * .27 + s) * .046;
  const curl = Math.sin(u * tau * 2.65 + t * .22 + s * .7) * .021;
  const fold = Math.sin(u * tau * 1.6 - t * .37 + s) * .23;
  const y = ribbon.base - ribbon.rise * u + (drift + curl) * envelope
    + edge * ribbon.width * envelope * (.78 + fold);
  return {
    x: (ribbon.start + (ribbon.end - ribbon.start) * u) * width,
    y: y * height,
  };
}

function trace(ctx: CanvasRenderingContext2D, r: Ribbon, width: number, height: number, t: number, edge: number, reverse = false, first = true) {
  const segments = 70;
  for (let i = 0; i <= segments; i++) {
    const u = (reverse ? segments - i : i) / segments;
    const p = sample(r, u, edge, width, height, t);
    if (i === 0 && first) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
}

function paintRibbon(ctx: CanvasRenderingContext2D, r: Ribbon, width: number, height: number, t: number, dark: boolean) {
  const x0 = r.start * width;
  const x1 = r.end * width;
  const fade = ctx.createLinearGradient(x0, 0, x1, 0);
  const rgba = (rgb: string, alpha: number) => `rgba(${rgb},${alpha * r.opacity})`;
  const fill = dark ? ['232,43,18', '252,88,20', '248,33,12'] : ['208,49,37', '239,103,55', '166,24,48'];
  fade.addColorStop(0, rgba(fill[0], 0));
  fade.addColorStop(.18, rgba(fill[0], dark ? .13 : .14));
  fade.addColorStop(.47, rgba(fill[1], dark ? .28 : .25));
  fade.addColorStop(.74, rgba(fill[2], dark ? .31 : .20));
  fade.addColorStop(1, rgba(fill[2], 0));
  ctx.fillStyle = fade;
  ctx.beginPath();
  trace(ctx, r, width, height, t, -.68);
  trace(ctx, r, width, height, t, .68, true, false);
  ctx.closePath();
  ctx.fill();

  // Translucent folds create depth and a warm filament at the edge of each sheet.
  const inner = ctx.createLinearGradient(x0, 0, x1, 0);
  inner.addColorStop(0, rgba('255,190,106', 0));
  inner.addColorStop(.22, rgba('255,181,69', dark ? .15 : .20));
  inner.addColorStop(.50, rgba('255,216,137', dark ? .46 : .38));
  inner.addColorStop(.76, rgba('255,98,30', dark ? .40 : .17));
  inner.addColorStop(1, rgba('255,98,30', 0));
  ctx.fillStyle = inner;
  ctx.beginPath();
  trace(ctx, r, width, height, t, -.50);
  trace(ctx, r, width, height, t, -.18, true, false);
  ctx.closePath();
  ctx.fill();

  const shine = ctx.createLinearGradient(x0, 0, x1, 0);
  shine.addColorStop(0, rgba('255,161,51', 0));
  shine.addColorStop(.24, rgba('255,165,50', dark ? .30 : .32));
  shine.addColorStop(.50, rgba('255,234,172', dark ? .84 : .78));
  shine.addColorStop(.74, rgba('255,173,55', dark ? .68 : .48));
  shine.addColorStop(1, rgba('255,123,40', 0));

  ctx.strokeStyle = shine;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  trace(ctx, r, width, height, t, -.49);
  ctx.lineWidth = Math.max(1.5, height * (dark ? .004 : .006));
  ctx.globalAlpha = .38;
  ctx.stroke();
  ctx.lineWidth = Math.max(.7, height * .0017);
  ctx.globalAlpha = 1;
  ctx.stroke();

  ctx.strokeStyle = fade;
  ctx.beginPath();
  trace(ctx, r, width, height, t, .66);
  ctx.lineWidth = Math.max(.7, height * .0013);
  ctx.stroke();
}

export default function FlameBackground({ enabled, variant = 'main' }: { enabled: boolean; variant?: 'main' | 'sidebar' }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !enabled) return;
    const dark = variant === 'sidebar';
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = -Infinity;
    let width = 0;
    let height = 0;
    let inView = true;
    let elapsed = 0;
    let previous = 0;

    function paint(t: number) {
      if (!ctx || width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);
      // Keep the center calm and cards fully opaque; luminous color lives in the gaps.
      const glow = ctx.createRadialGradient(width * .73, height * .96, 0, width * .73, height * .96, Math.max(width, height) * .64);
      glow.addColorStop(0, dark ? 'rgba(226,56,13,.20)' : 'rgba(225,91,37,.12)');
      glow.addColorStop(.55, dark ? 'rgba(157,23,15,.08)' : 'rgba(248,189,95,.065)');
      glow.addColorStop(1, 'rgba(255,149,52,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      const ribbons = dark ? darkRibbons : lightRibbons;
      for (const ribbon of ribbons) paintRibbon(ctx, ribbon, width, height, t, dark);

      for (let i = 0; i < (dark ? 10 : 23); i++) {
        const phase = (((i * .61803398875) % 1) + t * (.014 + (i % 4) * .004)) % 1;
        const x = (((i * .38196601125) % 1) * .94 + .03) * width
          + Math.sin(t * .32 + i * 2.1) * width * (dark ? .035 : .013);
        const y = height * ((dark ? .99 : .96) - phase * (dark ? .45 : .82));
        const opacity = Math.sin(phase * Math.PI) * (dark ? .72 : .37);
        ctx.fillStyle = `rgba(${dark ? '255,177,60' : '227,144,56'},${clamp(opacity, 0, 1)})`;
        ctx.beginPath();
        ctx.ellipse(x, y, .75 + i % 3 * .55, 1.1 + i % 3 * .55, -.38, 0, tau);
        ctx.fill();
      }
    }

    function resize() {
      if (!el || !ctx) return;
      const rect = el.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      // Cap pixel workload on high-DPI displays; a soft background does not need native 4K precision.
      if (!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.25, 1450 / width, 1000 / height);
      el.width = Math.max(1, Math.round(width * ratio));
      el.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(el.width / width, 0, 0, el.height / height, 0, 0);
      if (!media.matches) paint(elapsed);
    }

    function draw(now: number) {
      if (media.matches || document.hidden || !inView) return;
      if (now - last >= 1000 / 30) {
        if (previous) elapsed += Math.min((now - previous) / 1000, .08);
        previous = now;
        last = now;
        paint(elapsed);
      }
      frame = requestAnimationFrame(draw);
    }

    function sync() {
      cancelAnimationFrame(frame);
      previous = 0;
      last = -Infinity;
      if (media.matches) {
        ctx?.clearRect(0, 0, width, height);
      } else if (!document.hidden && inView) {
        frame = requestAnimationFrame(draw);
      }
    }

    const resizeObserver = new ResizeObserver(resize);
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? false;
      sync();
    });
    resize();
    resizeObserver.observe(el);
    intersection.observe(el);
    media.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    sync();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      media.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      ctx.clearRect(0, 0, width, height);
    };
  }, [enabled, variant]);

  return <canvas ref={canvas} className={`flame-background flame-background--${variant}`} hidden={!enabled} aria-hidden="true" />;
}
