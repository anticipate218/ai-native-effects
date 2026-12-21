/**
 * Procedural greyscale textures for `<ane-bookshelf>`: book cloth and wood grain.
 * Drawn once per page into a canvas and shared as data URLs; they are blended over
 * the real colours with `background-blend-mode: overlay`, so one tile serves every book.
 * Every noise term is periodic over the tile, so the tiles repeat without seams.
 */
import { createRandom } from '../../core/math';

const cache = new Map<string, string>();

/** Smooth 1D value noise with an integer `period` (in lattice cells), from a seeded table. */
export function periodicNoise(table: Float32Array, x: number, period: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const n = table.length;
  const a = table[(((i % period) + period) % period) % n]!;
  const b = table[((((i + 1) % period) + period) % period) % n]!;
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

function canvas(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext('2d');
  } catch {
    return null;
  }
}

function finish(ctx: CanvasRenderingContext2D, key: string): string {
  let url = '';
  try {
    url = ctx.canvas.toDataURL('image/png');
  } catch {
    url = '';
  }
  cache.set(key, url);
  return url;
}

/**
 * Bookcloth: a fine plain weave (warp over weft where x + y is even), slubby threads and soft
 * mottling. Mid-grey on average, so `overlay` keeps the hue of the cloth underneath.
 */
export function clothTexture(): string {
  const hit = cache.get('cloth');
  if (hit !== undefined) return hit;
  const size = 96;
  const ctx = canvas(size, size);
  if (!ctx) {
    cache.set('cloth', '');
    return '';
  }
  const rnd = createRandom(1931);
  const table = new Float32Array(64).map(() => rnd());
  const rows = new Float32Array(size).map(() => (rnd() - 0.5) * 18);
  const cols = new Float32Array(size).map(() => (rnd() - 0.5) * 14);
  const img = ctx.createImageData(size, size);
  const k = 8 / size; // 8 noise cells per tile
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = (x + y) % 2 === 0;
      const thread = warp ? cols[x]! : rows[y]!;
      const mottle = (periodicNoise(table, (x + 3 * y) * k, 8) + periodicNoise(table, (2 * x - y) * k + 17, 8) - 1) * 16;
      const v = 128 + (warp ? 9 : -9) + thread + mottle + (rnd() - 0.5) * 22;
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.max(0, Math.min(255, v));
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(ctx, 'cloth');
}

/**
 * Wood grain running along x: long, slowly wandering growth lines with darker latewood,
 * a little figure and fine pores.
 */
export function woodTexture(): string {
  const hit = cache.get('wood');
  if (hit !== undefined) return hit;
  const w = 512;
  const h = 96;
  const ctx = canvas(w, h);
  if (!ctx) {
    cache.set('wood', '');
    return '';
  }
  const rnd = createRandom(4417);
  const table = new Float32Array(128).map(() => rnd());
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      // Grain lines bend with low-frequency noise along the board (6 and 23 cells per tile).
      const bend = (periodicNoise(table, u * 6 + y * 0.004, 6) - 0.5) * 18 + (periodicNoise(table, u * 23 + 40, 23) - 0.5) * 5;
      const ring = (y + bend) * 0.42;
      const late = Math.pow(0.5 + 0.5 * Math.sin(ring + (periodicNoise(table, u * 3 + 70, 3) - 0.5) * 3), 6);
      const figure = (periodicNoise(table, u * 96 + y * 0.35, 96) - 0.5) * 10;
      const pore = rnd() < 0.05 ? -18 : 0;
      const v = 150 - late * 52 + figure + pore + (rnd() - 0.5) * 8;
      const o = (y * w + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.max(0, Math.min(255, v));
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(ctx, 'wood');
}
