/**
 * Paints the miniature inside the globe as flat layers at different depths and reads back the top
 * outline of the objects, so snow can settle on them. Everything is drawn in screen units (-1..1 across
 * the sphere, y up) with Canvas 2D.
 */
import { createRandom } from '../../core/math';
import type { Profile } from './snow-model';

export type SceneName = 'cabin' | 'tree' | 'pines' | 'none';
export type Rgb = [number, number, number];

export interface Layer {
  canvas: HTMLCanvasElement;
  z: number;
}

export interface DioramaOptions {
  scene: SceneName;
  /** Big golden characters standing in the snow instead of the scene's centrepiece. */
  figure: string;
  /** A picture to stand in the snow instead of the centrepiece (already loaded). */
  image: HTMLImageElement | null;
  sky: Rgb;
  glow: Rgb;
  seed: number;
  /** Side of each square layer in pixels. */
  size: number;
}

export interface Diorama {
  layers: Layer[];
  profiles: Profile[];
}

type Ctx = CanvasRenderingContext2D;
type Stops = ReadonlyArray<readonly [number, string]>;
type Random = () => number;

export const rgba = (c: readonly number[], a = 1): string => `rgba(${Math.round(c[0]!)},${Math.round(c[1]!)},${Math.round(c[2]!)},${a})`;
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Any CSS colour as 0..255 sRGB (through a canvas). */
export function parseColor(probe: Ctx | null, value: string | null, fallback: Rgb): Rgb {
  if (!probe || !value) return fallback;
  probe.fillStyle = rgba(fallback);
  probe.fillStyle = value;
  const parsed = String(probe.fillStyle);
  if (/^#[0-9a-f]{6}$/i.test(parsed)) return [parseInt(parsed.slice(1, 3), 16), parseInt(parsed.slice(3, 5), 16), parseInt(parsed.slice(5, 7), 16)];
  const m = parsed.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : fallback;
}

function sheet(size: number, readable = false): { canvas: HTMLCanvasElement; ctx: Ctx } | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', readable ? { willReadFrequently: true } : undefined);
  if (!ctx) return null;
  units(ctx, size);
  return { canvas, ctx };
}

/** Maps screen units (y up) onto a square canvas. */
function units(ctx: Ctx, size: number): void {
  const u = size / 2;
  ctx.setTransform(u, 0, 0, -u, u, u);
}

function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: Stops): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

function radial(ctx: Ctx, x: number, y: number, r: number, stops: Stops, r0 = 0): CanvasGradient {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

function circle(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** A soft elliptical patch: `color` in the middle fading to nothing. */
function blot(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: readonly number[], a: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  circle(ctx, 0, 0, rx, radial(ctx, 0, 0, rx, [[0, rgba(color, a)], [0.6, rgba(color, a * 0.55)], [1, rgba(color, 0)]]));
  ctx.restore();
}

function poly(ctx: Ctx, points: ReadonlyArray<readonly [number, number]>, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function line(ctx: Ctx, points: ReadonlyArray<readonly [number, number]>, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

function glowSpot(ctx: Ctx, x: number, y: number, r: number, color: readonly number[], a: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  circle(ctx, x, y, r, radial(ctx, x, y, r, [[0, rgba(color, a)], [0.35, rgba(color, a * 0.45)], [1, rgba(color, 0)]]));
  ctx.restore();
}

/* ------------------------------------------------------------------ sky */

function paintSky(ctx: Ctx, size: number, sky: Rgb, glow: Rgb, rnd: Random): void {
  const low = mix(sky, [178, 196, 232], 0.55);
  ctx.fillStyle = linear(ctx, 0, 1, 0, -0.42, [
    [0, rgba(mix(sky, [1, 4, 14], 0.74))],
    [0.32, rgba(mix(sky, [6, 12, 34], 0.45))],
    [0.66, rgba(sky)],
    [0.92, rgba(low)],
    [1, rgba(mix(low, [236, 226, 236], 0.35))],
  ]);
  ctx.fillRect(-1.1, -1.1, 2.2, 2.2);
  blot(ctx, 0.04, -0.27, 0.72, 0.42, glow, 0.34);

  for (let i = 0; i < 130; i++) {
    const x = rnd() * 2 - 1;
    const y = -0.08 + rnd() * 1.08;
    const r = 0.0022 + rnd() ** 3 * 0.0058;
    circle(ctx, x, y, r, `rgba(238,244,255,${(0.2 + rnd() * 0.7) * Math.min(1, (y + 0.2) * 1.6)})`);
  }
  for (const [x, y, r] of [[-0.55, 0.52, 0.034], [-0.2, 0.74, 0.024], [0.7, 0.2, 0.022], [0.14, 0.45, 0.018]] as const) {
    glowSpot(ctx, x, y, r * 1.6, [200, 220, 255], 0.35);
    poly(ctx, [[x, y + r], [x + r * 0.14, y + r * 0.14], [x + r, y], [x + r * 0.14, y - r * 0.14], [x, y - r], [x - r * 0.14, y - r * 0.14], [x - r, y], [x - r * 0.14, y + r * 0.14]], 'rgba(244,248,255,.95)');
  }

  // A crescent moon with a halo.
  glowSpot(ctx, 0.41, 0.5, 0.36, [190, 205, 245], 0.28);
  const moon = sheet(size);
  if (moon) {
    circle(moon.ctx, 0.41, 0.5, 0.098, radial(moon.ctx, 0.39, 0.5, 0.14, [[0, '#fffaf0'], [1, '#f3ddb0']]));
    moon.ctx.globalCompositeOperation = 'destination-out';
    circle(moon.ctx, 0.458, 0.532, 0.09, '#000');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(moon.canvas, 0, 0);
    ctx.restore();
  }

  mountains(ctx, -0.34, 0.34, mix(sky, [120, 150, 205], 0.28), mix(sky, [210, 224, 250], 0.55), rnd, [-0.86, -0.34, 0.28, 0.82]);
  mountains(ctx, -0.38, 0.22, mix(sky, [12, 26, 56], 0.28), mix(sky, [200, 216, 248], 0.4), rnd, [-0.62, 0.0, 0.54, 1.0]);
  const far = rgba(mix(sky, [6, 18, 40], 0.55));
  for (let x = -1; x < 1; x += 0.028 + rnd() * 0.03) {
    const base = -0.385 - 0.03 * x * x;
    const h = 0.03 + rnd() * 0.055 * (Math.abs(x) > 0.25 ? 1.4 : 0.7);
    poly(ctx, [[x - h * 0.28, base], [x, base + h], [x + h * 0.28, base]], far);
  }
}

function mountains(ctx: Ctx, base: number, height: number, rock: Rgb, cap: Rgb, rnd: Random, peaks: readonly number[]): void {
  for (const at of peaks) {
    const x = at + (rnd() - 0.5) * 0.12;
    const h = height * (0.65 + rnd() * 0.5);
    const w = h * (1.25 + rnd() * 0.4);
    const top: [number, number] = [x, base + h];
    poly(ctx, [[x - w, base - 0.05], [x - w * 0.42, base + h * 0.55], [x - w * 0.2, base + h * 0.72], top, [x + w * 0.16, base + h * 0.84], [x + w * 0.46, base + h * 0.5], [x + w, base - 0.05]], rgba(rock));
    poly(
      ctx,
      [top, [x + w * 0.16, base + h * 0.84], [x + w * 0.3, base + h * 0.68], [x + w * 0.16, base + h * 0.72], [x + w * 0.08, base + h * 0.6], [x - w * 0.04, base + h * 0.74], [x - w * 0.12, base + h * 0.62], [x - w * 0.2, base + h * 0.72]],
      rgba(cap, 0.92),
    );
  }
}

/* ------------------------------------------------------------------ ground */

const groundEdge = (x: number): number => -0.376 - 0.07 * x * x + 0.016 * Math.sin(x * 7 + 0.4) + 0.007 * Math.sin(x * 19);

function paintGround(ctx: Ctx, o: DioramaOptions, shadows: ReadonlyArray<readonly [number, number, number]>, rnd: Random): void {
  ctx.beginPath();
  ctx.moveTo(-1.1, groundEdge(-1.1));
  for (let x = -1.1; x <= 1.101; x += 0.025) ctx.lineTo(x, groundEdge(x));
  ctx.lineTo(1.1, -1.1);
  ctx.lineTo(-1.1, -1.1);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, -0.36, 0, -1, [
    [0, '#d9e6fb'],
    [0.14, '#eef4fe'],
    [0.42, '#c2d3f0'],
    [0.68, '#8ea4cf'],
    [1, '#40537f'],
  ]);
  ctx.fill();
  ctx.save();
  ctx.clip();

  for (let i = 0; i < 16; i++) {
    const x = rnd() * 1.8 - 0.9;
    const y = -0.45 - rnd() * 0.33;
    const rx = 0.1 + rnd() * 0.2;
    blot(ctx, x, y - 0.018, rx, rx * 0.17, [74, 104, 168], 0.3);
    blot(ctx, x - 0.02, y + 0.012, rx * 0.9, rx * 0.13, [255, 255, 255], 0.75);
  }
  for (const [x, y, rx] of shadows) blot(ctx, x, y, rx, rx * 0.22, [52, 74, 132], 0.55);

  const lit = o.scene === 'cabin' && !o.figure && !o.image;
  if (lit) {
    blot(ctx, -0.13, -0.475, 0.2, 0.075, o.glow, 0.75);
    blot(ctx, 0.14, -0.475, 0.2, 0.075, o.glow, 0.75);
    blot(ctx, 0.02, -0.52, 0.22, 0.09, o.glow, 0.5);
    // Footprints wandering up to the door.
    const steps: Array<[number, number]> = [[0.34, -0.74], [0.27, -0.705], [0.22, -0.665], [0.14, -0.635], [0.11, -0.595], [0.05, -0.565], [0.05, -0.525], [0.012, -0.492]];
    steps.forEach(([x, y], i) => {
      const side = i % 2 ? 0.014 : -0.014;
      blot(ctx, x + side, y, 0.019, 0.01, [68, 92, 150], 0.75);
    });
  }
  if (o.scene === 'tree' && !o.figure && !o.image) blot(ctx, 0, -0.5, 0.45, 0.11, [255, 200, 130], 0.4);

  for (let i = 0; i < 320; i++) {
    const x = rnd() * 1.9 - 0.95;
    const y = -0.4 - rnd() * 0.45;
    circle(ctx, x, y, 0.0022 + rnd() * 0.003, `rgba(255,255,255,${0.35 + rnd() * 0.65})`);
  }
  ctx.fillStyle = linear(ctx, 0, -0.72, 0, -0.95, [[0, 'rgba(30,44,86,0)'], [1, 'rgba(30,44,86,.55)']]);
  ctx.fillRect(-1.1, -1.1, 2.2, 0.38);
  ctx.restore();
  line(ctx, Array.from({ length: 89 }, (_, i) => [-1.1 + i * 0.025, groundEdge(-1.1 + i * 0.025)] as const), 'rgba(246,250,255,.85)', 0.007);
}

/* ------------------------------------------------------------------ trees and props */

interface Tone {
  dark: string;
  mid: string;
  snow: string;
  shade: string;
}

const NEAR: Tone = { dark: '#0c2427', mid: '#1f4c47', snow: '#f7faff', shade: '#a7bee6' };
const MIDDLE: Tone = { dark: '#102a33', mid: '#2a5a58', snow: '#eef4ff', shade: '#9db5dc' };
const BACK: Tone = { dark: '#1a3352', mid: '#2f567a', snow: '#c5d6f2', shade: '#8aa4cf' };

function pine(ctx: Ctx, x: number, base: number, h: number, tone: Tone, rnd: Random, snow = 1): void {
  ctx.fillStyle = '#2c1c16';
  ctx.fillRect(x - h * 0.028, base - 0.006, h * 0.056, h * 0.16);
  const tiers = h > 0.6 ? 7 : h > 0.4 ? 6 : 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y0 = base + h * 0.09 + h * 0.74 * t;
    const y1 = i === tiers - 1 ? base + h : Math.min(base + h * 0.98, y0 + h * (0.34 - 0.1 * t));
    const w = h * (0.29 * (1 - t * 0.8) + 0.025);
    const dy = y1 - y0;
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.quadraticCurveTo(x - w * 0.3, y0 + dy * 0.32, x - w, y0 - h * 0.012);
    const teeth = 5;
    for (let k = 1; k < teeth * 2; k++) {
      const px = x - w + (2 * w * k) / (teeth * 2);
      const py = y0 + (k % 2 ? h * 0.026 + rnd() * h * 0.012 : -h * 0.01 - rnd() * h * 0.008);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(x + w, y0 - h * 0.012);
    ctx.quadraticCurveTo(x + w * 0.3, y0 + dy * 0.32, x, y1);
    ctx.fillStyle = linear(ctx, x - w, y0, x + w, y0 + dy * 0.3, [[0, tone.dark], [0.62, tone.mid], [1, tone.dark]]);
    ctx.fill();

    // Snow lying along both slopes, with a lumpy lower edge.
    ctx.beginPath();
    ctx.moveTo(x, y1 + h * 0.012);
    ctx.quadraticCurveTo(x - w * 0.3, y0 + dy * 0.4, x - w * 0.9, y0 + dy * 0.05);
    const lumps = 5;
    for (let k = 1; k <= lumps; k++) {
      const u = k / lumps;
      const px = x - w * 0.9 + 1.8 * w * u;
      const sag = y0 + dy * (0.06 + 0.4 * (1 - Math.abs(u * 2 - 1)));
      ctx.quadraticCurveTo(px - w * 0.2, sag - h * (0.012 + 0.03 * rnd()), px, sag + h * 0.006);
    }
    ctx.quadraticCurveTo(x + w * 0.3, y0 + dy * 0.4, x, y1 + h * 0.012);
    ctx.globalAlpha = snow;
    ctx.fillStyle = linear(ctx, x, y1, x, y0, [[0, tone.snow], [0.65, tone.snow], [1, tone.shade]]);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function cabin(ctx: Ctx, glow: Rgb): void {
  const base = -0.445;
  // Side wall going back.
  poly(ctx, [[0.22, base], [0.33, base + 0.035], [0.33, -0.165], [0.22, -0.205]], linear(ctx, 0.22, -0.3, 0.33, -0.3, [[0, '#5a3224'], [1, '#3a2019']]));
  for (let y = base + 0.028; y < -0.2; y += 0.03) line(ctx, [[0.222, y], [0.328, y + 0.035]], 'rgba(20,8,4,.45)', 0.004);

  // Chimney and smoke (behind the roof).
  for (const [x, y, r, a] of [[0.182, 0.125, 0.028, 0.5], [0.205, 0.175, 0.037, 0.36], [0.248, 0.224, 0.047, 0.24], [0.305, 0.256, 0.05, 0.12]] as const) {
    circle(ctx, x, y, r, radial(ctx, x - r * 0.25, y + r * 0.25, r * 1.15, [[0, `rgba(232,238,252,${a})`], [0.7, `rgba(200,212,240,${a * 0.6})`], [1, 'rgba(200,212,240,0)']]));
  }
  ctx.fillStyle = linear(ctx, 0.13, 0, 0.2, 0, [[0, '#a1503c'], [1, '#6a2d24']]);
  ctx.fillRect(0.132, -0.08, 0.062, 0.16);
  for (let row = 0; row < 7; row++) {
    const y = -0.07 + row * 0.022;
    line(ctx, [[0.134, y], [0.192, y]], 'rgba(40,12,8,.5)', 0.003);
    line(ctx, [[0.15 + (row % 2) * 0.018, y], [0.15 + (row % 2) * 0.018, y + 0.022]], 'rgba(40,12,8,.45)', 0.003);
  }
  ctx.fillStyle = '#4b211b';
  ctx.fillRect(0.125, 0.074, 0.076, 0.018);
  circle(ctx, 0.148, 0.094, 0.019, '#f6f9ff');
  circle(ctx, 0.168, 0.099, 0.022, '#f6f9ff');
  circle(ctx, 0.187, 0.093, 0.016, '#e6eefc');

  // Front wall and gable in logs.
  const front: Array<[number, number]> = [[-0.2, base], [0.22, base], [0.22, -0.2], [0.01, -0.01], [-0.2, -0.2]];
  poly(ctx, front, '#8a5238');
  ctx.save();
  ctx.beginPath();
  front.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.clip();
  for (let row = 0, y = base; y < 0; row++, y += 0.031) {
    ctx.fillStyle = linear(ctx, 0, y + 0.031, 0, y, [[0, row % 2 ? '#a06340' : '#96593a'], [0.55, row % 2 ? '#86492f' : '#7c432c'], [1, '#4e281a']]);
    ctx.fillRect(-0.22, y, 0.46, 0.031);
  }
  ctx.fillStyle = linear(ctx, 0, -0.05, 0, -0.27, [[0, 'rgba(24,8,6,.6)'], [1, 'rgba(24,8,6,0)']]);
  ctx.fillRect(-0.22, -0.27, 0.46, 0.27);
  ctx.restore();

  // Roof: the right slope seen at an angle, then the thick snow along the front gable.
  poly(ctx, [[0.008, 0.02], [0.125, 0.058], [0.385, -0.162], [0.27, -0.205]], linear(ctx, 0.05, 0.05, 0.3, -0.19, [[0, '#dce7fb'], [1, '#9fb5de']]));
  line(ctx, [[0.27, -0.212], [0.385, -0.17]], '#3b1e14', 0.012);
  line(ctx, [[-0.248, -0.226], [0.01, -0.012], [0.262, -0.226]], '#3f2016', 0.022);
  ctx.beginPath();
  ctx.moveTo(-0.268, -0.214);
  ctx.quadraticCurveTo(-0.2, -0.12, -0.13, -0.078);
  ctx.quadraticCurveTo(-0.07, -0.002, 0.01, 0.05);
  ctx.quadraticCurveTo(0.09, 0.008, 0.14, -0.064);
  ctx.quadraticCurveTo(0.226, -0.12, 0.284, -0.208);
  ctx.quadraticCurveTo(0.268, -0.236, 0.242, -0.212);
  ctx.quadraticCurveTo(0.2, -0.19, 0.168, -0.156);
  ctx.quadraticCurveTo(0.132, -0.148, 0.108, -0.102);
  ctx.quadraticCurveTo(0.06, -0.082, 0.01, -0.006);
  ctx.quadraticCurveTo(-0.04, -0.074, -0.092, -0.102);
  ctx.quadraticCurveTo(-0.12, -0.142, -0.152, -0.15);
  ctx.quadraticCurveTo(-0.18, -0.19, -0.232, -0.222);
  ctx.quadraticCurveTo(-0.258, -0.238, -0.268, -0.214);
  ctx.fillStyle = linear(ctx, 0, 0.05, 0, -0.23, [[0, '#ffffff'], [0.55, '#f1f6ff'], [1, '#c3d3f0']]);
  ctx.fill();
  for (const [x, y, len] of [[-0.235, -0.225, 0.04], [-0.212, -0.212, 0.022], [-0.186, -0.19, 0.03], [0.2, -0.2, 0.026], [0.226, -0.218, 0.046], [0.252, -0.228, 0.028], [0.31, -0.2, 0.03], [0.345, -0.188, 0.022]] as const) {
    poly(ctx, [[x - 0.0065, y], [x + 0.0065, y], [x, y - len]], linear(ctx, x, y, x, y - len, [[0, 'rgba(236,246,255,.95)'], [1, 'rgba(170,205,255,.55)']]));
  }

  // Lit windows.
  const pane = (x: number, y: number, w: number, h: number): void => {
    glowSpot(ctx, x, y, w * 1.45, glow, 0.62);
    ctx.fillStyle = radial(ctx, x, y - h * 0.15, w * 0.8, [[0, '#fff6da'], [0.55, rgba(mix(glow, [255, 236, 180], 0.55))], [1, rgba(glow)]]);
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.strokeStyle = '#41231a';
    ctx.lineWidth = 0.012;
    ctx.strokeRect(x - w / 2, y - h / 2, w, h);
    line(ctx, [[x, y - h / 2], [x, y + h / 2]], '#5a3121', 0.007);
    line(ctx, [[x - w / 2, y], [x + w / 2, y]], '#5a3121', 0.007);
    ctx.fillStyle = '#f4f8ff';
    ctx.beginPath();
    ctx.ellipse(x, y - h / 2 - 0.008, w * 0.62, 0.011, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  pane(-0.127, -0.318, 0.074, 0.078);
  pane(0.146, -0.318, 0.074, 0.078);
  glowSpot(ctx, 0.01, -0.118, 0.06, glow, 0.6);
  circle(ctx, 0.01, -0.118, 0.028, radial(ctx, 0.01, -0.122, 0.03, [[0, '#fff3cc'], [1, rgba(glow)]]));
  ctx.strokeStyle = '#41231a';
  ctx.lineWidth = 0.01;
  ctx.beginPath();
  ctx.arc(0.01, -0.118, 0.029, 0, Math.PI * 2);
  ctx.stroke();
  line(ctx, [[0.01, -0.147], [0.01, -0.089]], '#5a3121', 0.005);
  poly(ctx, [[0.258, -0.34], [0.298, -0.327], [0.298, -0.276], [0.258, -0.29]], rgba(mix(glow, [255, 230, 170], 0.3)));

  // Door with a wreath.
  ctx.beginPath();
  ctx.moveTo(-0.038, base);
  ctx.lineTo(-0.038, -0.33);
  ctx.quadraticCurveTo(-0.038, -0.286, 0.01, -0.286);
  ctx.quadraticCurveTo(0.058, -0.286, 0.058, -0.33);
  ctx.lineTo(0.058, base);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, -0.04, 0, 0.06, 0, [[0, '#8e2a26'], [0.5, '#a5352d'], [1, '#6c1c1c']]);
  ctx.fill();
  ctx.strokeStyle = '#3c1d14';
  ctx.lineWidth = 0.011;
  ctx.stroke();
  ctx.strokeStyle = '#2f7a48';
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  ctx.arc(0.01, -0.34, 0.022, 0, Math.PI * 2);
  ctx.stroke();
  circle(ctx, 0.01, -0.362, 0.007, '#e8434a');
  circle(ctx, 0.042, -0.39, 0.0065, '#f2c66a');

  // Snow banked against the wall.
  ctx.fillStyle = linear(ctx, 0, base + 0.02, 0, base - 0.03, [[0, '#ffffff'], [1, '#c9d8f2']]);
  ctx.beginPath();
  ctx.moveTo(-0.27, base - 0.022);
  ctx.quadraticCurveTo(-0.22, base + 0.03, -0.13, base + 0.012);
  ctx.quadraticCurveTo(-0.08, base + 0.022, -0.045, base - 0.002);
  ctx.lineTo(0.065, base - 0.002);
  ctx.quadraticCurveTo(0.14, base + 0.026, 0.21, base + 0.012);
  ctx.quadraticCurveTo(0.31, base + 0.072, 0.39, base + 0.008);
  ctx.quadraticCurveTo(0.2, base - 0.05, -0.27, base - 0.022);
  ctx.fill();
}

function snowman(ctx: Ctx, x: number, base: number): void {
  const snow = (cx: number, cy: number, r: number): void =>
    circle(ctx, cx, cy, r, radial(ctx, cx - r * 0.3, cy + r * 0.35, r * 1.5, [[0, '#ffffff'], [0.55, '#eef3fd'], [1, '#aebfe2']]));
  snow(x, base + 0.056, 0.062);
  snow(x + 0.004, base + 0.14, 0.043);
  line(ctx, [[x - 0.058, base + 0.07], [x - 0.105, base + 0.12]], '#4a2f22', 0.008);
  line(ctx, [[x - 0.088, base + 0.102], [x - 0.108, base + 0.1]], '#4a2f22', 0.006);
  line(ctx, [[x + 0.058, base + 0.072], [x + 0.102, base + 0.112]], '#4a2f22', 0.008);
  circle(ctx, x - 0.01, base + 0.152, 0.0058, '#1c2030');
  circle(ctx, x + 0.02, base + 0.153, 0.0058, '#1c2030');
  poly(ctx, [[x + 0.004, base + 0.143], [x + 0.06, base + 0.133], [x + 0.004, base + 0.13]], '#ff8a2c');
  ctx.strokeStyle = '#c8323f';
  ctx.lineWidth = 0.022;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 0.033, base + 0.108);
  ctx.quadraticCurveTo(x + 0.004, base + 0.088, x + 0.042, base + 0.11);
  ctx.stroke();
  line(ctx, [[x - 0.022, base + 0.1], [x - 0.034, base + 0.058]], '#b42a37', 0.019);
  circle(ctx, x + 0.012, base + 0.072, 0.0055, '#2a2f42');
  circle(ctx, x + 0.013, base + 0.048, 0.0055, '#2a2f42');
  ctx.fillStyle = '#20243a';
  ctx.fillRect(x - 0.024, base + 0.176, 0.056, 0.045);
  ctx.fillRect(x - 0.043, base + 0.17, 0.094, 0.011);
  ctx.fillStyle = '#c8323f';
  ctx.fillRect(x - 0.024, base + 0.182, 0.056, 0.01);
}

function lamp(ctx: Ctx, x: number, base: number, glow: Rgb): void {
  const top = base + 0.34;
  glowSpot(ctx, x, top + 0.03, 0.2, glow, 0.5);
  ctx.fillStyle = linear(ctx, x - 0.008, 0, x + 0.008, 0, [[0, '#3a4563'], [1, '#141929']]);
  ctx.fillRect(x - 0.0065, base, 0.013, 0.34);
  blot(ctx, x, base + 0.006, 0.034, 0.012, [20, 26, 48], 1);
  poly(ctx, [[x - 0.026, top], [x + 0.026, top], [x + 0.037, top + 0.06], [x - 0.037, top + 0.06]], radial(ctx, x, top + 0.028, 0.045, [[0, '#fff7dc'], [1, rgba(glow)]]));
  line(ctx, [[x - 0.026, top], [x + 0.026, top], [x + 0.037, top + 0.06], [x - 0.037, top + 0.06], [x - 0.026, top]], '#161b2c', 0.008);
  line(ctx, [[x, top], [x, top + 0.06]], '#161b2c', 0.005);
  poly(ctx, [[x - 0.05, top + 0.058], [x + 0.05, top + 0.058], [x, top + 0.098]], '#1a2036');
  ctx.fillStyle = '#f5f8ff';
  ctx.beginPath();
  ctx.moveTo(x - 0.046, top + 0.064);
  ctx.quadraticCurveTo(x - 0.02, top + 0.095, x, top + 0.112);
  ctx.quadraticCurveTo(x + 0.024, top + 0.094, x + 0.046, top + 0.064);
  ctx.quadraticCurveTo(x + 0.006, top + 0.084, x - 0.046, top + 0.064);
  ctx.fill();
}

function festiveTree(ctx: Ctx, glow: Rgb, rnd: Random): void {
  const base = -0.47;
  const h = 0.86;
  pine(ctx, 0, base, h, { dark: '#0b2a22', mid: '#1f5a3e', snow: '#f4f8ff', shade: '#a9c0e4' }, rnd, 0.62);
  const half = (f: number): number => h * (0.27 * (1 - f * 0.82) + 0.01);
  for (const f of [0.16, 0.37, 0.57, 0.75]) {
    const y = base + h * (0.09 + 0.74 * f);
    const w = half(f);
    const points: Array<[number, number]> = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      points.push([-w + 2 * w * u, y + 0.052 * (u - 0.5) - 0.03 * Math.sin(Math.PI * u)]);
    }
    line(ctx, points, 'rgba(255,214,130,.55)', 0.005);
    points.forEach(([x, py], i) => {
      glowSpot(ctx, x, py, 0.022, i % 2 ? [255, 214, 130] : glow, 0.7);
      circle(ctx, x, py, 0.0065, i % 2 ? '#fff3c8' : '#ffe09a');
    });
  }
  const colors = ['#e23b47', '#f4bb3f', '#3f82e6', '#e8eefc', '#e23b47', '#f4bb3f'];
  const spots: Array<[number, number]> = [[-0.13, 0.12], [0.11, 0.1], [0.0, 0.24], [-0.07, 0.34], [0.09, 0.36], [0.17, 0.2], [-0.16, 0.26], [0.02, 0.47], [-0.06, 0.6], [0.07, 0.58], [0.04, 0.13], [-0.03, 0.72]];
  spots.forEach(([dx, f], i) => {
    const x = dx * (1 - f * 0.25);
    const y = base + h * (0.09 + 0.74 * f) + 0.02;
    const r = 0.026 - f * 0.008;
    const color = colors[i % colors.length]!;
    circle(ctx, x, y, r, radial(ctx, x - r * 0.35, y + r * 0.4, r * 1.6, [[0, '#ffffff'], [0.22, color], [1, '#1a0c10']]));
    ctx.fillStyle = '#d9b36a';
    ctx.fillRect(x - r * 0.25, y + r * 0.85, r * 0.5, r * 0.35);
  });
  // Star.
  const sy = base + h + 0.015;
  glowSpot(ctx, 0, sy, 0.2, [255, 214, 120], 0.6);
  const star: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.03 : 0.072;
    star.push([Math.cos(a) * r, sy + Math.sin(a) * r]);
  }
  poly(ctx, star, radial(ctx, -0.01, sy + 0.015, 0.08, [[0, '#fffbe6'], [0.5, '#ffd86b'], [1, '#e79a22']]));
  // Presents.
  const gift = (x: number, y: number, w: number, hh: number, box: string, ribbon: string): void => {
    ctx.fillStyle = box;
    ctx.fillRect(x, y, w, hh);
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.fillRect(x + w * 0.68, y, w * 0.32, hh);
    ctx.fillStyle = ribbon;
    ctx.fillRect(x + w * 0.4, y, w * 0.14, hh);
    ctx.fillRect(x, y + hh * 0.78, w, hh * 0.12);
    ctx.strokeStyle = ribbon;
    ctx.lineWidth = 0.009;
    ctx.beginPath();
    ctx.ellipse(x + w * 0.36, y + hh + 0.014, 0.022, 0.012, 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + w * 0.6, y + hh + 0.014, 0.022, 0.012, -0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f6f9ff';
    ctx.fillRect(x - 0.004, y + hh - 0.004, w * 0.3, 0.012);
  };
  gift(-0.27, -0.52, 0.13, 0.09, '#b62c3a', '#f2c96b');
  gift(0.13, -0.545, 0.15, 0.11, '#27549e', '#eef3ff');
  gift(0.01, -0.56, 0.09, 0.07, '#2f7c55', '#ff9aa6');
}

/** White snow along the upper edges of whatever is on `art`. */
function capWithSnow(art: HTMLCanvasElement, target: Ctx, depth: number): void {
  const size = art.width;
  const rim = sheet(size);
  if (!rim) return;
  const c = rim.ctx;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(art, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = '#f6f9ff';
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = 'destination-out';
  c.drawImage(art, 0, depth);
  target.save();
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.drawImage(rim.canvas, 0, -depth * 0.25);
  target.restore();
}

function figure(ctx: Ctx, size: number, text: string): void {
  const art = sheet(size);
  if (!art) return;
  const c = art.ctx;
  const u = size / 2;
  c.setTransform(1, 0, 0, 1, 0, 0);
  // Not Georgia: its old-style figures would leave "2027" at uneven heights.
  const font = (px: number): string => `900 ${px}px "Cooper Black", "Arial Rounded MT Bold", Cambria, "Times New Roman", serif`;
  c.font = font(100);
  const wide = c.measureText(text).width || 100;
  const px = Math.min((1.16 * u * 100) / wide, 0.56 * u);
  c.font = font(px);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  const x = u;
  // High enough to stand on the bank rather than sink into it.
  const y = u + 0.385 * u;
  const depth = Math.max(4, Math.round(px * 0.09));
  for (let i = depth; i > 0; i--) {
    c.fillStyle = i > depth * 0.6 ? '#5d3608' : '#8a5612';
    c.fillText(text, x + i * 0.55, y + i * 0.45);
  }
  const gold = c.createLinearGradient(0, y - px * 0.75, 0, y);
  for (const [at, color] of [[0, '#fff1bd'], [0.3, '#f6c656'], [0.52, '#c98a1e'], [0.66, '#ffe08a'], [1, '#a96d12']] as const) gold.addColorStop(at, color);
  c.fillStyle = gold;
  c.fillText(text, x, y);
  c.lineWidth = Math.max(1, px * 0.012);
  c.strokeStyle = 'rgba(255,246,208,.85)';
  c.strokeText(text, x, y);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(art.canvas, 0, 0);
  ctx.restore();
  capWithSnow(art.canvas, ctx, Math.round(px * 0.075));
  // A bank of snow to stand in.
  blot(ctx, 0, -0.455, 0.72, 0.07, [240, 246, 255], 1);
  blot(ctx, -0.3, -0.45, 0.28, 0.06, [255, 255, 255], 1);
  blot(ctx, 0.34, -0.46, 0.26, 0.055, [255, 255, 255], 1);
}

function picture(ctx: Ctx, size: number, image: HTMLImageElement): void {
  const art = sheet(size);
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  if (!art || !w || !h) return;
  const u = size / 2;
  const scale = Math.min((1.0 * u) / w, (0.82 * u) / h);
  art.ctx.setTransform(1, 0, 0, 1, 0, 0);
  art.ctx.drawImage(image, u - (w * scale) / 2, u + 0.47 * u - h * scale, w * scale, h * scale);
  blot(ctx, 0, -0.465, Math.min(0.6, ((w * scale) / u) * 0.62), 0.06, [40, 60, 112], 0.7);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(art.canvas, 0, 0);
  ctx.restore();
  capWithSnow(art.canvas, ctx, Math.max(3, Math.round(size * 0.012)));
  blot(ctx, 0, -0.478, 0.5, 0.035, [244, 248, 255], 1);
}

/* ------------------------------------------------------------------ assembly */

/** Highest solid pixel in each column, in screen units. */
function outline(ctx: Ctx, size: number, z: number): Profile {
  const points: Array<[number, number]> = [];
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return { z, points };
  }
  const step = Math.max(2, Math.round(size / 180));
  for (let x = 0; x < size; x += step) {
    for (let y = 0; y < size; y++) {
      if (data[(y * size + x) * 4 + 3]! > 205) {
        points.push([(x / size) * 2 - 1, 1 - (y / size) * 2]);
        break;
      }
    }
  }
  return { z, points };
}

export function paintDiorama(o: DioramaOptions): Diorama {
  const size = o.size;
  const sky = sheet(size);
  const ground = sheet(size);
  const back = sheet(size, true);
  const middle = sheet(size, true);
  const front = sheet(size, true);
  if (!sky || !ground || !back || !middle || !front) return { layers: [], profiles: [] };
  const rnd = createRandom(o.seed * 613 + 29);
  const custom = !!o.image || !!o.figure;
  const scene = custom ? 'custom' : o.scene;

  paintSky(sky.ctx, size, o.sky, o.glow, rnd);

  const shadows: Array<[number, number, number]> = [];
  const trees: Array<[number, number, number, Tone, Ctx, number]> = [];
  const plant = (ctx: Ctx, x: number, base: number, h: number, tone: Tone, snow = 1): void => {
    trees.push([x, base, h, tone, ctx, snow]);
    shadows.push([x - 0.03, base + 0.004, h * 0.34]);
  };

  for (const [x, base, h] of [[-0.7, -0.43, 0.34], [-0.5, -0.41, 0.24], [-0.34, -0.4, 0.3], [0.4, -0.4, 0.27], [0.54, -0.42, 0.44], [0.72, -0.45, 0.3]] as const) {
    plant(back.ctx, x, base, h, BACK, 0.85);
  }
  if (scene === 'cabin') {
    plant(front.ctx, -0.55, -0.6, 0.82, NEAR);
    plant(front.ctx, 0.62, -0.62, 0.46, NEAR);
    shadows.push([0.05, -0.45, 0.4], [-0.22, -0.66, 0.1], [0.44, -0.655, 0.08]);
  } else if (scene === 'tree') {
    plant(front.ctx, -0.62, -0.6, 0.46, NEAR);
    plant(front.ctx, 0.64, -0.62, 0.36, NEAR);
    shadows.push([0, -0.48, 0.36]);
  } else if (scene === 'pines') {
    plant(middle.ctx, -0.27, -0.47, 0.6, MIDDLE);
    plant(middle.ctx, 0.3, -0.49, 0.5, MIDDLE);
    plant(middle.ctx, 0.04, -0.45, 0.82, MIDDLE);
    plant(front.ctx, -0.6, -0.62, 0.5, NEAR);
    plant(front.ctx, 0.56, -0.63, 0.38, NEAR);
    shadows.push([0.3, -0.66, 0.1]);
  } else if (scene === 'custom') {
    plant(front.ctx, -0.66, -0.6, 0.42, NEAR);
    plant(front.ctx, 0.68, -0.62, 0.32, NEAR);
  }

  paintGround(ground.ctx, o, shadows, rnd);
  for (const [x, base, h, tone, ctx, snow] of trees) pine(ctx, x, base, h, tone, rnd, snow);

  if (o.image) picture(middle.ctx, size, o.image);
  else if (o.figure) figure(middle.ctx, size, o.figure);
  else if (scene === 'cabin') cabin(middle.ctx, o.glow);
  else if (scene === 'tree') festiveTree(middle.ctx, o.glow, rnd);

  if (scene === 'cabin') {
    snowman(front.ctx, -0.23, -0.665);
    lamp(front.ctx, 0.44, -0.655, o.glow);
  } else if (scene === 'pines') {
    snowman(front.ctx, 0.29, -0.665);
  }

  // Outlines before any atmosphere is added, then a little haze so the back row sits further away.
  const profiles = [outline(back.ctx, size, -0.55), outline(middle.ctx, size, -0.1), outline(front.ctx, size, 0.3)];
  back.ctx.globalCompositeOperation = 'source-atop';
  back.ctx.fillStyle = rgba(mix(o.sky, [120, 150, 210], 0.35), 0.22);
  back.ctx.fillRect(-1.1, -1.1, 2.2, 2.2);

  return {
    layers: [
      { canvas: sky.canvas, z: -2 },
      { canvas: ground.canvas, z: -1.5 },
      { canvas: back.canvas, z: -0.55 },
      { canvas: middle.canvas, z: -0.1 },
      { canvas: front.canvas, z: 0.3 },
    ],
    profiles,
  };
}
