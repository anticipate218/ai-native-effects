import { clamp, createRandom } from '../../core/math';

/**
 * Pure helpers for `<ane-caustics>`: the ambient swell (a small set of wave trains), the colour
 * conversions the shader needs and the Canvas 2D painter for the pool floor. No WebGL in here,
 * so all of it is unit-testable.
 */

/** Seconds after which the ambient swell repeats exactly (at `speed="1"`). Recordings loop on it. */
export const SWELL_PERIOD = 10;
/** Number of wave trains in the swell (the shader has a fixed-size uniform array). */
export const MAX_WAVES = 7;

export type RGB = [number, number, number];

/** One wave train: wave vector (rad per CSS px), amplitude (CSS px), angular frequency (rad/s), phase. */
export interface Wave {
  kx: number;
  ky: number;
  amp: number;
  omega: number;
  phase: number;
}

/**
 * The trains: [wavelength (CSS px), slope, cycles per period]. Long waves carry most of the slope,
 * shorter ones add the fine web; every train makes a whole number of cycles per `SWELL_PERIOD`,
 * so the water state at `t` and `t + SWELL_PERIOD` is identical.
 */
const TRAINS: Array<[number, number, number]> = [
  [130, 0.035, 3],
  [108, 0.033, 3],
  [92, 0.03, 4],
  [78, 0.028, 4],
  [64, 0.024, 5],
  [52, 0.02, 6],
  [40, 0.015, 7],
];

/**
 * Builds the ambient swell for a seed. Directions fan out around a random "wind" heading by a
 * golden-angle step, so the trains cross at many angles and focus light into a cellular web
 * rather than parallel stripes. `scale` stretches the wavelengths, `amount` scales the slopes.
 */
export function swellWaves(seed: number, scale = 1, amount = 1): Wave[] {
  const rnd = createRandom(Math.round(seed) * 92821 + 7);
  const wind = rnd() * Math.PI * 2;
  const s = clamp(scale, 0.2, 5);
  return TRAINS.map(([length, slope, cycles], i) => {
    const lambda = length * s * (0.92 + 0.16 * rnd());
    const k = (Math.PI * 2) / lambda;
    const dir = wind + i * 2.39996 + (rnd() - 0.5) * 0.5;
    return {
      kx: Math.cos(dir) * k,
      ky: Math.sin(dir) * k,
      amp: (slope * Math.max(0, amount)) / k,
      omega: (Math.PI * 2 * cycles) / SWELL_PERIOD,
      phase: rnd() * Math.PI * 2,
    };
  });
}

/** Height (CSS px) and slope of the swell at `(x, y)` and time `t` (s): `[h, dh/dx, dh/dy]`. */
export function swellAt(waves: Wave[], x: number, y: number, t: number): RGB {
  let h = 0;
  let gx = 0;
  let gy = 0;
  for (const w of waves) {
    const ph = w.kx * x + w.ky * y + w.phase - w.omega * t;
    h += w.amp * Math.sin(ph);
    const c = w.amp * Math.cos(ph);
    gx += c * w.kx;
    gy += c * w.ky;
  }
  return [h, gx, gy];
}

/** The per-train phase the shader needs at time `t` (s), wrapped to `[0, 2π)`. */
export function wavePhase(w: Wave, t: number): number {
  const tau = Math.PI * 2;
  return (((w.phase - w.omega * t) % tau) + tau) % tau;
}

/** sRGB 0..255 → linear 0..1. */
export const toLinear = (c: RGB): RGB => c.map((v) => {
  const x = clamp(v / 255, 0, 1);
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}) as RGB;

/** Resolves any CSS colour to `[r, g, b]` (0..255) through a 2D context; `fallback` when it can't. */
export function cssRgb(ctx: CanvasRenderingContext2D | null, value: string | null, fallback: RGB): RGB {
  if (!ctx || !value) return fallback;
  ctx.fillStyle = '#000000';
  ctx.fillStyle = value;
  const v = String(ctx.fillStyle);
  if (/^#[0-9a-f]{6}$/i.test(v)) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
  const parts = v.match(/[0-9.]+/g);
  return parts && parts.length >= 3 ? [+parts[0]!, +parts[1]!, +parts[2]!] : fallback;
}

/** Integer hash → 0..1 (stable per tile, so a resize never reshuffles the mosaic). */
export function tileHash(i: number, j: number, seed: number): number {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface FloorOptions {
  /** Tile size in CSS px; below 4 the floor is plain. */
  tile: number;
  floor: RGB;
  accent: RGB;
  /** Lane lines across the floor (0–8). */
  lanes: number;
  /** Text laid into the floor in accent tiles. */
  mark: string;
  seed: number;
}

/** Tile grid of a `w` × `h` (CSS px) floor: count and offset that centre the grid. */
export function tileGrid(w: number, h: number, tile: number): { cols: number; rows: number; ox: number; oy: number } {
  const cols = Math.max(1, Math.ceil(w / tile) + 1);
  const rows = Math.max(1, Math.ceil(h / tile) + 1);
  return { cols, rows, ox: (w - cols * tile) / 2, oy: (h - rows * tile) / 2 };
}

/**
 * Lane lines as tile cells: dark stripes along the floor that end in a T short of each wall,
 * like a competition pool. Returns a `cols × rows` mask (1 = accent tile).
 */
export function laneMask(cols: number, rows: number, tile: number, lanes: number): Uint8Array {
  const mask = new Uint8Array(cols * rows);
  const n = Math.round(clamp(lanes, 0, 8));
  if (!n || cols < 8 || rows < 3) return mask;
  const width = Math.max(1, Math.round(30 / tile));
  const end = Math.max(2, Math.round(cols * 0.08));
  const bar = Math.max(1, Math.round(width * 0.9));
  // The crossbar spans about a third of the lane spacing (a real T is ~1 m on 2.5 m lanes).
  const half = Math.max(1, Math.round((rows / n) * 0.17));
  for (let k = 0; k < n; k++) {
    const centre = Math.round(((k + 0.5) / n) * rows - width / 2);
    for (let j = centre; j < centre + width; j++) {
      if (j < 0 || j >= rows) continue;
      for (let i = end; i < cols - end; i++) mask[j * cols + i] = 1;
    }
    // The T: a short crossbar at each end.
    const mid = centre + (width - 1) / 2;
    for (let j = Math.round(mid - half); j <= Math.round(mid + half); j++) {
      if (j < 0 || j >= rows) continue;
      for (let i = end; i < end + bar; i++) mask[j * cols + i] = 1;
      for (let i = cols - end - bar; i < cols - end; i++) mask[j * cols + i] = 1;
    }
  }
  return mask;
}

/**
 * Lays `text` into the tile grid: the text is drawn at 4× the tile resolution and every tile it
 * covers by more than 40 % becomes an accent tile, like lettering set in pool mosaic.
 * Returns null when there is no text or no 2D canvas.
 */
export function markMask(cols: number, rows: number, text: string): Uint8Array | null {
  const label = text.trim().slice(0, 24);
  if (!label || typeof document === 'undefined') return null;
  const ss = 4;
  const canvas = document.createElement('canvas');
  canvas.width = cols * ss;
  canvas.height = rows * ss;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    ctx = null;
  }
  if (!ctx || typeof ctx.fillText !== 'function' || typeof ctx.getImageData !== 'function') return null;
  try {
    // Cap height about seven tiles: enough for open counters in D, O and A at one tile per stroke.
    const height = Math.min(rows * 0.5, 10) * ss;
    const font = (px: number): string => `700 ${px}px 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif`;
    ctx.font = font(height);
    const width = ctx.measureText(label).width || 1;
    const fit = Math.min(1, ((cols - 2) * ss * 0.84) / width);
    ctx.font = font(height * fit);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, (cols * ss) / 2, (rows * ss) / 2);
    const data = ctx.getImageData(0, 0, cols * ss, rows * ss).data;
    const mask = new Uint8Array(cols * rows);
    let any = false;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let sum = 0;
        for (let y = 0; y < ss; y++) {
          for (let x = 0; x < ss; x++) sum += data[((j * ss + y) * cols * ss + i * ss + x) * 4 + 3]!;
        }
        if (sum / (ss * ss * 255) > 0.5) {
          mask[j * cols + i] = 1;
          any = true;
        }
      }
    }
    return any ? mask : null;
  } catch {
    return null;
  }
}

const css = (c: RGB): string => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const shade = (c: RGB, k: number): RGB => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];

/**
 * Paints the pool floor into a canvas of `w` × `h` CSS px drawn at `k` canvas px per CSS px:
 * grout, then one tile at a time with a slight per-tile tone so the mosaic reads as real tiles,
 * then lane lines and the lettering in the accent colour. Plain floor when `tile` < 4.
 */
export function paintFloor(ctx: CanvasRenderingContext2D, w: number, h: number, k: number, o: FloorOptions): void {
  ctx.save();
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const plain = o.tile < 4;
  // Grout behind the tiles (or the whole floor when it is plain).
  ctx.fillStyle = css(plain ? o.floor : shade(o.floor, 0.84));
  ctx.fillRect(0, 0, w, h);
  if (plain) {
    ctx.restore();
    return;
  }
  const t = o.tile;
  const { cols, rows, ox, oy } = tileGrid(w, h, t);
  const lanes = laneMask(cols, rows, t, o.lanes);
  const mark = markMask(cols, rows, o.mark);
  const gap = clamp(t * 0.075, 0.9, 3);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = ox + i * t;
      const y = oy + j * t;
      if (x > w || y > h || x + t < 0 || y + t < 0) continue;
      const on = lanes[j * cols + i] || (mark && mark[j * cols + i]);
      const n = tileHash(i, j, o.seed);
      const base = on ? o.accent : o.floor;
      ctx.fillStyle = css(shade(base, 0.955 + n * 0.075 + (on ? 0.02 : 0)));
      ctx.fillRect(x + gap / 2, y + gap / 2, t - gap, t - gap);
    }
  }
  // A soft sheen across each tile face keeps the mosaic from looking flat under the caustics.
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = '#ffffff';
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) ctx.fillRect(ox + i * t + gap / 2, oy + j * t + gap / 2, t - gap, (t - gap) * 0.32);
  }
  ctx.restore();
}
