/**
 * Procedural Canvas 2D sprites for `<ane-string-lights>`, painted once per size and colour and then stamped:
 * - a bulb in three layers: `unlit` (socket, collar, clear glass with reflections; drawn normally), `lit` (the
 *   glowing glass, white-hot filament and the socket's lit underside; added) and `ember` (a filament that is
 *   only just glowing red; added while it warms up or cools down);
 * - a soft `halo` (glare around a light, also used for the low-resolution haze);
 * - a `bokeh` disc: what a point light becomes out of focus, flat with a slightly brighter rim.
 */
import type { BulbStyle, RGB } from './lights-model';
import { EMBER, mixRgb } from './lights-model';

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** Where the bulb hangs from the wire (or the bead's centre), in sprite pixels. */
  ox: number;
  oy: number;
}

export interface BulbSprites {
  unlit: Sprite;
  lit: Sprite;
  ember: Sprite;
}

/** Distance from the wire to the centre of the glass, in bulb diameters (the pendulum length). */
export const BULB_DROP: Record<BulbStyle, number> = { globe: 1.04, edison: 1.36, fairy: 0 };

const WARM_WHITE: RGB = [255, 247, 232];
const rgba = (c: RGB, a: number): string => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
  return [canvas, ctx];
}

type Mode = 'unlit' | 'lit' | 'ember';

/** Paints the three layers of a bulb `d` device pixels across (the globe, the widest part of an Edison, a bead's length). */
export function bulbSprites(style: BulbStyle, d: number, color: RGB): BulbSprites | null {
  const size = Math.max(3, d);
  const out: Partial<BulbSprites> = {};
  for (const mode of ['unlit', 'lit', 'ember'] as const) {
    const sprite = style === 'fairy' ? bead(size, mode, color) : style === 'edison' ? edison(size, mode, color) : globe(size, mode, color);
    if (!sprite) return null;
    out[mode] = sprite;
  }
  return out as BulbSprites;
}

// --- shared parts -------------------------------------------------------------------------

/** Black ribbed socket hanging from the wire at (cx, top), with a brass collar below it. Returns the collar's bottom. */
function socket(ctx: CanvasRenderingContext2D, cx: number, top: number, d: number, width: number, height: number): number {
  const w = width * d;
  const h = height * d;
  const y0 = top - 0.07 * d;
  const body = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  body.addColorStop(0, '#050404');
  body.addColorStop(0.2, '#1b1816');
  body.addColorStop(0.34, '#3a3532');
  body.addColorStop(0.48, '#1e1b19');
  body.addColorStop(1, '#040303');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.36, y0);
  ctx.quadraticCurveTo(cx, y0 - 0.05 * d, cx + w * 0.36, y0);
  ctx.lineTo(cx + w / 2, y0 + h * 0.24);
  ctx.lineTo(cx + w / 2, y0 + h);
  ctx.lineTo(cx - w / 2, y0 + h);
  ctx.lineTo(cx - w / 2, y0 + h * 0.24);
  ctx.closePath();
  ctx.fill();
  // Ribs: a dark groove with a faint lit edge under it.
  const line = Math.max(0.7, 0.022 * d);
  for (const f of [0.46, 0.62, 0.78]) {
    const y = y0 + h * f;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(cx - w / 2, y - line, w, line);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(cx - w / 2, y, w, line * 0.8);
  }
  // Brass collar.
  const cw = w * 0.74;
  const ch = 0.09 * d;
  const cy = y0 + h;
  const brass = ctx.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0);
  brass.addColorStop(0, '#120c07');
  brass.addColorStop(0.3, '#6a5132');
  brass.addColorStop(0.45, '#9a7a4c');
  brass.addColorStop(0.62, '#3a2b1a');
  brass.addColorStop(1, '#0d0905');
  ctx.fillStyle = brass;
  ctx.fillRect(cx - cw / 2, cy, cw, ch);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(cx - cw / 2, cy + ch * 0.45, cw, Math.max(0.6, ch * 0.18));
  return cy + ch;
}

/** The underside of the socket and collar catching the bulb's light. */
function socketGlow(ctx: CanvasRenderingContext2D, cx: number, top: number, d: number, width: number, height: number, color: RGB, k: number): void {
  const w = width * d;
  const y1 = top - 0.07 * d + height * d + 0.09 * d;
  const g = ctx.createLinearGradient(0, y1, 0, y1 - 0.3 * d);
  g.addColorStop(0, rgba(color, 0.75 * k));
  g.addColorStop(0.35, rgba(color, 0.22 * k));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(cx - w / 2, y1 - 0.3 * d, w, 0.3 * d);
}

/** A small coiled filament between (x0, y) and (x1, y). */
function coil(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, amp: number, turns: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y);
  const n = turns * 2;
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    ctx.lineTo(x, y + (i % 2 ? -amp : amp) * (i === n ? 0 : 1));
  }
  ctx.stroke();
}

// --- globe (G40 festoon) ------------------------------------------------------------------

function globe(d: number, mode: Mode, color: RGB): Sprite | null {
  const pad = Math.max(2, Math.ceil(0.1 * d));
  const w = d + pad * 2;
  const h = 1.62 * d + pad * 2;
  const made = canvas2d(w, h);
  if (!made) return null;
  const [canvas, ctx] = made;
  const cx = canvas.width / 2;
  const top = pad + 0.07 * d;
  const r = 0.5 * d;
  const gy = top + 1.04 * d;
  const collar = top - 0.07 * d + 0.54 * d + 0.09 * d;
  const fy = gy - 0.05 * d;
  const fw = 0.11 * d;

  if (mode === 'unlit') {
    socket(ctx, cx, top, d, 0.4, 0.54);
    // Clear glass: nearly invisible in the middle, more reflective towards the rim (Fresnel).
    const glass = ctx.createRadialGradient(cx - 0.1 * d, gy - 0.12 * d, 0, cx, gy, r);
    glass.addColorStop(0, 'rgba(225,232,250,0.04)');
    glass.addColorStop(0.72, 'rgba(205,214,238,0.07)');
    glass.addColorStop(0.93, 'rgba(220,228,250,0.17)');
    glass.addColorStop(1, 'rgba(232,238,255,0.3)');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.arc(cx, gy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,232,252,0.32)';
    ctx.lineWidth = Math.max(0.6, 0.024 * d);
    ctx.stroke();
    // Supports and filament (cold).
    ctx.strokeStyle = 'rgba(150,140,128,0.55)';
    ctx.lineWidth = Math.max(0.5, 0.018 * d);
    ctx.beginPath();
    ctx.moveTo(cx - 0.04 * d, collar);
    ctx.lineTo(cx - fw, fy);
    ctx.moveTo(cx + 0.04 * d, collar);
    ctx.lineTo(cx + fw, fy);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110,98,86,0.85)';
    ctx.lineWidth = Math.max(0.6, 0.026 * d);
    coil(ctx, cx - fw, cx + fw, fy, 0.022 * d, 4);
    // Window reflections.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(cx - 0.22 * d, gy - 0.21 * d, 0.1 * d, 0.05 * d, -0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx + 0.27 * d, gy + 0.2 * d, 0.05 * d, 0.022 * d, -0.9, 0, Math.PI * 2);
    ctx.fill();
    return { canvas, ox: cx, oy: top };
  }

  const hot = mode === 'lit';
  const base: RGB = hot ? color : EMBER;
  // Light inside the glass, centred on the filament.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, gy, r, 0, Math.PI * 2);
  ctx.clip();
  const fill = ctx.createRadialGradient(cx, fy, 0, cx, fy, r * 1.08);
  if (hot) {
    fill.addColorStop(0, rgba(WARM_WHITE, 1));
    fill.addColorStop(0.1, rgba(mixRgb(color, WARM_WHITE, 0.7), 0.96));
    fill.addColorStop(0.28, rgba(mixRgb(color, WARM_WHITE, 0.3), 0.72));
    fill.addColorStop(0.6, rgba(color, 0.44));
    fill.addColorStop(0.86, rgba(color, 0.32));
    fill.addColorStop(1, rgba(color, 0.4));
  } else {
    fill.addColorStop(0, rgba(EMBER, 0.75));
    fill.addColorStop(0.25, rgba(EMBER, 0.22));
    fill.addColorStop(1, rgba(EMBER, 0.04));
  }
  ctx.fillStyle = fill;
  ctx.fillRect(cx - r, gy - r, d, d);
  ctx.restore();
  // Light caught by the glass rim, brightest at the bottom.
  const rim = ctx.createLinearGradient(0, gy - r, 0, gy + r);
  rim.addColorStop(0, rgba(base, hot ? 0.16 : 0.05));
  rim.addColorStop(0.55, rgba(base, hot ? 0.34 : 0.1));
  rim.addColorStop(1, rgba(hot ? mixRgb(color, WARM_WHITE, 0.3) : EMBER, hot ? 0.75 : 0.2));
  ctx.strokeStyle = rim;
  ctx.lineWidth = Math.max(0.8, 0.045 * d);
  ctx.beginPath();
  ctx.arc(cx, gy, r * 0.965, 0, Math.PI * 2);
  ctx.stroke();
  // Reflections of the filament in the glass.
  if (hot) {
    ctx.strokeStyle = rgba(mixRgb(color, WARM_WHITE, 0.5), 0.4);
    ctx.lineWidth = Math.max(0.6, 0.03 * d);
    ctx.beginPath();
    ctx.arc(cx, gy, r * 0.8, Math.PI * 0.22, Math.PI * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, gy, r * 0.8, Math.PI * 1.12, Math.PI * 1.3);
    ctx.stroke();
  }
  // Supports, glowing filament and its bloom.
  ctx.strokeStyle = rgba(hot ? mixRgb(color, WARM_WHITE, 0.5) : EMBER, hot ? 0.55 : 0.25);
  ctx.lineWidth = Math.max(0.5, 0.018 * d);
  ctx.beginPath();
  ctx.moveTo(cx - 0.04 * d, collar);
  ctx.lineTo(cx - fw, fy);
  ctx.moveTo(cx + 0.04 * d, collar);
  ctx.lineTo(cx + fw, fy);
  ctx.stroke();
  const bloom = ctx.createRadialGradient(cx, fy, 0, cx, fy, 0.26 * d);
  bloom.addColorStop(0, rgba(hot ? WARM_WHITE : [255, 120, 50], hot ? 1 : 0.85));
  bloom.addColorStop(0.4, rgba(hot ? mixRgb(color, WARM_WHITE, 0.6) : EMBER, hot ? 0.55 : 0.35));
  bloom.addColorStop(1, rgba(base, 0));
  ctx.fillStyle = bloom;
  ctx.fillRect(cx - 0.26 * d, fy - 0.26 * d, 0.52 * d, 0.52 * d);
  ctx.strokeStyle = hot ? 'rgba(255,253,246,1)' : 'rgba(255,140,70,1)';
  ctx.lineWidth = Math.max(0.8, 0.04 * d);
  coil(ctx, cx - fw, cx + fw, fy, 0.022 * d, 4);
  if (hot) socketGlow(ctx, cx, top, d, 0.4, 0.54, color, 1);
  return { canvas, ox: cx, oy: top };
}

// --- Edison (ST-style teardrop, squirrel-cage filament) -------------------------------------

function edisonPath(ctx: CanvasRenderingContext2D, cx: number, y0: number, d: number): void {
  const r = 0.5 * d;
  const cy = y0 + 0.95 * d;
  ctx.beginPath();
  ctx.moveTo(cx - 0.16 * d, y0);
  ctx.bezierCurveTo(cx - 0.17 * d, y0 + 0.24 * d, cx - r, cy - 0.46 * d, cx - r, cy);
  ctx.arc(cx, cy, r, Math.PI, 0, true);
  ctx.bezierCurveTo(cx + r, cy - 0.46 * d, cx + 0.17 * d, y0 + 0.24 * d, cx + 0.16 * d, y0);
  ctx.closePath();
}

function cage(ctx: CanvasRenderingContext2D, cx: number, y0: number, d: number): void {
  // Five loops strung between a top and a bottom spider, bulging outwards.
  const top = y0 + 0.5 * d;
  const bottom = y0 + 1.12 * d;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const f = (i - 2) / 2;
    const xt = cx + f * 0.06 * d;
    const xb = cx + f * 0.13 * d;
    ctx.moveTo(xt, top);
    ctx.bezierCurveTo(xt + f * 0.2 * d, top + 0.2 * d, xb + f * 0.16 * d, bottom - 0.2 * d, xb, bottom);
  }
  ctx.stroke();
}

function edison(d: number, mode: Mode, color: RGB): Sprite | null {
  const pad = Math.max(2, Math.ceil(0.1 * d));
  const w = d + pad * 2;
  const h = 2.08 * d + pad * 2;
  const made = canvas2d(w, h);
  if (!made) return null;
  const [canvas, ctx] = made;
  const cx = canvas.width / 2;
  const top = pad + 0.07 * d;
  const y0 = top - 0.07 * d + 0.54 * d + 0.09 * d;
  const cy = y0 + 0.95 * d;
  const amber: RGB = [255, 168, 72];

  if (mode === 'unlit') {
    socket(ctx, cx, top, d, 0.42, 0.54);
    edisonPath(ctx, cx, y0, d);
    const glass = ctx.createRadialGradient(cx - 0.1 * d, cy - 0.2 * d, 0, cx, cy - 0.1 * d, 0.75 * d);
    glass.addColorStop(0, 'rgba(200,150,80,0.06)');
    glass.addColorStop(0.7, 'rgba(190,140,70,0.1)');
    glass.addColorStop(1, 'rgba(225,180,110,0.26)');
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.strokeStyle = 'rgba(235,205,160,0.3)';
    ctx.lineWidth = Math.max(0.6, 0.024 * d);
    ctx.stroke();
    // Glass stem and the cold cage.
    ctx.strokeStyle = 'rgba(170,150,120,0.5)';
    ctx.lineWidth = Math.max(0.5, 0.02 * d);
    ctx.beginPath();
    ctx.moveTo(cx, y0);
    ctx.lineTo(cx, y0 + 1.12 * d);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,100,80,0.8)';
    ctx.lineWidth = Math.max(0.5, 0.02 * d);
    cage(ctx, cx, y0, d);
    ctx.fillStyle = 'rgba(255,250,240,0.45)';
    ctx.beginPath();
    ctx.ellipse(cx - 0.3 * d, cy - 0.12 * d, 0.045 * d, 0.2 * d, 0.25, 0, Math.PI * 2);
    ctx.fill();
    return { canvas, ox: cx, oy: top };
  }

  const hot = mode === 'lit';
  const tint: RGB = hot ? mixRgb(color, amber, 0.3) : EMBER;
  ctx.save();
  edisonPath(ctx, cx, y0, d);
  ctx.clip();
  const fill = ctx.createRadialGradient(cx, y0 + 0.82 * d, 0, cx, y0 + 0.82 * d, 0.85 * d);
  if (hot) {
    fill.addColorStop(0, rgba(mixRgb(tint, WARM_WHITE, 0.55), 0.95));
    fill.addColorStop(0.3, rgba(tint, 0.62));
    fill.addColorStop(0.7, rgba(tint, 0.34));
    fill.addColorStop(1, rgba(tint, 0.42));
  } else {
    fill.addColorStop(0, rgba(EMBER, 0.5));
    fill.addColorStop(0.4, rgba(EMBER, 0.12));
    fill.addColorStop(1, rgba(EMBER, 0.03));
  }
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  edisonPath(ctx, cx, y0, d);
  ctx.strokeStyle = rgba(tint, hot ? 0.5 : 0.14);
  ctx.lineWidth = Math.max(0.8, 0.04 * d);
  ctx.stroke();
  // The glowing cage: a soft wide pass, then the bright wires.
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(hot ? mixRgb(tint, WARM_WHITE, 0.4) : EMBER, hot ? 0.35 : 0.3);
  ctx.lineWidth = Math.max(1.5, 0.11 * d);
  cage(ctx, cx, y0, d);
  ctx.strokeStyle = hot ? 'rgba(255,246,222,1)' : 'rgba(255,128,60,1)';
  ctx.lineWidth = Math.max(0.6, 0.03 * d);
  cage(ctx, cx, y0, d);
  if (hot) socketGlow(ctx, cx, top, d, 0.42, 0.54, tint, 1);
  return { canvas, ox: cx, oy: top };
}

// --- fairy bead (micro LED on copper wire) --------------------------------------------------

function bead(d: number, mode: Mode, color: RGB): Sprite | null {
  const pad = Math.max(2, Math.ceil(0.15 * d));
  const s = d * 1.1 + pad * 2;
  const made = canvas2d(s, s);
  if (!made) return null;
  const [canvas, ctx] = made;
  const c = canvas.width / 2;
  const rx = 0.5 * d;
  const ry = 0.3 * d;
  if (mode === 'unlit') {
    ctx.fillStyle = 'rgba(225,232,245,0.22)';
    ctx.beginPath();
    ctx.ellipse(c, c, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,244,255,0.32)';
    ctx.lineWidth = Math.max(0.5, 0.06 * d);
    ctx.stroke();
    ctx.fillStyle = 'rgba(40,38,36,0.7)';
    ctx.fillRect(c - 0.12 * d, c - 0.08 * d, 0.24 * d, 0.16 * d);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(c - 0.2 * d, c - 0.12 * d, 0.1 * d, 0.05 * d, 0, 0, Math.PI * 2);
    ctx.fill();
    return { canvas, ox: c, oy: c };
  }
  if (mode === 'ember') {
    // LEDs do not glow red while switching: the ember layer is simply a dim lit bead.
    const g = ctx.createRadialGradient(c, c, 0, c, c, rx);
    g.addColorStop(0, rgba(color, 0.4));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return { canvas, ox: c, oy: c };
  }
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(c, c, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createRadialGradient(c, c, 0, c, c, rx);
  g.addColorStop(0, rgba(WARM_WHITE, 1));
  g.addColorStop(0.35, rgba(mixRgb(color, WARM_WHITE, 0.55), 0.95));
  g.addColorStop(1, rgba(color, 0.85));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  return { canvas, ox: c, oy: c };
}

// --- light ----------------------------------------------------------------------------------

/** A soft round glare (128 px), for halos and the haze. */
export function haloSprite(color: RGB): HTMLCanvasElement | null {
  const made = canvas2d(128, 128);
  if (!made) return null;
  const [canvas, ctx] = made;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, rgba(mixRgb(color, WARM_WHITE, 0.25), 0.95));
  g.addColorStop(0.05, rgba(color, 0.68));
  g.addColorStop(0.14, rgba(color, 0.34));
  g.addColorStop(0.3, rgba(color, 0.13));
  g.addColorStop(0.52, rgba(color, 0.045));
  g.addColorStop(0.78, rgba(color, 0.012));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

/** An out-of-focus light (128 px): a flat disc with a slightly brighter rim and a crisp, anti-aliased edge. */
export function bokehSprite(color: RGB): HTMLCanvasElement | null {
  const made = canvas2d(128, 128);
  if (!made) return null;
  const [canvas, ctx] = made;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  // Bright lights read golden rather than brown when spread out: lift the colour towards warm white.
  const base = mixRgb(color, WARM_WHITE, 0.18);
  g.addColorStop(0, rgba(mixRgb(color, WARM_WHITE, 0.3), 0.62));
  g.addColorStop(0.55, rgba(base, 0.64));
  g.addColorStop(0.82, rgba(base, 0.72));
  g.addColorStop(0.93, rgba(mixRgb(color, WARM_WHITE, 0.36), 0.92));
  g.addColorStop(0.955, rgba(base, 0.86));
  g.addColorStop(0.978, rgba(base, 0.26));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}
