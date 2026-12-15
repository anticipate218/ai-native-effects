import { createRandom } from '../../core/math';

/** Resolves any CSS colour to `[r, g, b]` (0..255) through a 2D context; `fallback` when it can't. */
export function cssRgb(ctx: CanvasRenderingContext2D, value: string, fallback: [number, number, number]): [number, number, number] {
  ctx.fillStyle = '#000000';
  ctx.fillStyle = value;
  const v = String(ctx.fillStyle);
  if (/^#[0-9a-f]{6}$/i.test(v)) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
  const parts = v.match(/[0-9.]+/g);
  return parts && parts.length >= 3 ? [+parts[0]!, +parts[1]!, +parts[2]!] : fallback;
}

const rgba = (c: [number, number, number], a: number): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;

/**
 * Paints the default scene behind the glass: a city street at night, as seen through a window.
 * Building silhouettes with lit windows and falling snow stay crisp (they reward wiping), while
 * street lights in the foreground are big out-of-focus bokeh discs. `warm` and `cool` tint the lights.
 */
export function paintCity(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, warm: string, cool: string): void {
  const rnd = createRandom(seed * 7919 + 17);
  const u = Math.max(w, h * 1.4) / 1000;
  const W = cssRgb(ctx, warm, [255, 179, 71]);
  const C = cssRgb(ctx, cool, [79, 209, 255]);
  const RED: [number, number, number] = [255, 77, 94];
  const WHITE: [number, number, number] = [255, 241, 214];
  const MAGENTA: [number, number, number] = [255, 95, 210];

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#05070f');
  sky.addColorStop(0.5, '#0a1022');
  sky.addColorStop(1, '#160c15');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // City glow near the horizon.
  const haze = ctx.createRadialGradient(w * 0.55, h * 0.62, 0, w * 0.55, h * 0.62, w * 0.7);
  haze.addColorStop(0, rgba(MAGENTA, 0.16));
  haze.addColorStop(0.5, rgba(W, 0.06));
  haze.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  // Two rows of buildings; the near row is taller, lighter and has bigger windows.
  const rows: Array<{ base: number; min: number; max: number; tone: string; win: number; lit: number }> = [
    { base: h * 0.7, min: 0.16, max: 0.42, tone: '#0b1124', win: 2.2, lit: 0.3 },
    { base: h * 0.86, min: 0.22, max: 0.62, tone: '#0e1529', win: 3.2, lit: 0.36 },
  ];
  for (const row of rows) {
    let x = -rnd() * 40 * u;
    while (x < w) {
      const bw = (46 + rnd() * 120) * u;
      const top = row.base - h * (row.min + rnd() * (row.max - row.min));
      ctx.fillStyle = row.tone;
      ctx.fillRect(x, top, bw, h - top);
      const ww = row.win * u;
      const gap = ww * 2.1;
      for (let wy = top + gap; wy < row.base - gap; wy += ww * 2.6) {
        for (let wx = x + gap * 0.8; wx < x + bw - gap; wx += gap) {
          if (rnd() > row.lit) continue;
          const pick = rnd();
          const c = pick < 0.68 ? W : pick < 0.9 ? WHITE : C;
          ctx.fillStyle = rgba(c, 0.35 + rnd() * 0.55);
          ctx.fillRect(wx, wy, ww, ww * 1.35);
        }
      }
      x += bw + (rnd() < 0.3 ? rnd() * 30 * u : 0);
    }
  }

  // Street: a warm glow and long-exposure light trails.
  const street = ctx.createLinearGradient(0, h * 0.8, 0, h);
  street.addColorStop(0, 'rgba(0,0,0,0)');
  street.addColorStop(1, rgba(W, 0.22));
  ctx.fillStyle = street;
  ctx.fillRect(0, h * 0.8, w, h * 0.2);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const y = h * (0.88 + rnd() * 0.09);
    const c = i % 3 === 0 ? C : i % 2 ? RED : W;
    const g = ctx.createLinearGradient(0, 0, w, 0);
    const a = 0.25 + rnd() * 0.35;
    g.addColorStop(0, rgba(c, 0));
    g.addColorStop(0.2 + rnd() * 0.3, rgba(c, a));
    g.addColorStop(0.7 + rnd() * 0.3, rgba(c, a * 0.6));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, y, w, (1 + rnd() * 2.2) * u);
  }

  // Out-of-focus street lights: soft discs with a slightly brighter rim.
  const palette = [W, W, W, C, C, RED, WHITE, MAGENTA];
  const count = Math.round(54 + rnd() * 16);
  for (let i = 0; i < count; i++) {
    const r = (10 + rnd() * rnd() * 70) * u;
    const x = rnd() * w;
    const y = h * (0.25 + Math.pow(rnd(), 0.7) * 0.8);
    const c = palette[Math.floor(rnd() * palette.length)]!;
    const a = 0.18 + rnd() * 0.32;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a * 0.55));
    g.addColorStop(0.82, rgba(c, a * 0.7));
    g.addColorStop(0.93, rgba(c, a));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Light snow: crisp specks that only read where the glass is clear.
  for (let i = 0; i < 140; i++) {
    const r = (0.6 + rnd() * rnd() * 2.2) * u;
    ctx.fillStyle = rgba(WHITE, 0.25 + rnd() * 0.5);
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
