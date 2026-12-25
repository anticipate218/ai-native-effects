import { GLYPHS, glyphWidth, STROKE } from './balloon-font';
import { CELL, PAD } from './balloon-layout';
import { buildBalloon, type BalloonMap } from './inflate';

const FALLBACK_FONT = `900 104px 'Arial Black', 'Segoe UI Black', 'Noto Sans CJK SC', 'Microsoft YaHei', 'PingFang SC', sans-serif`;

/** Draws a glyph's brush strokes (or system-font fallback) in glyph units, centre-line box at the origin. */
export function paintGlyph(ctx: CanvasRenderingContext2D, key: string, paint: string | CanvasGradient): void {
  const glyph = GLYPHS[key];
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = paint;
  ctx.fillStyle = paint;
  if (glyph && typeof Path2D === 'function') {
    const path = new Path2D(glyph.d);
    ctx.lineWidth = glyph.stroke ?? STROKE;
    if (glyph.fill) ctx.fill(path);
    ctx.stroke(path);
    return;
  }
  // A light outline only: thick strokes would fill the counters of dense characters such as 福.
  ctx.font = FALLBACK_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  const x = glyphWidth(key) / 2;
  ctx.strokeText(key, x, 54, glyphWidth(key) + 16);
  ctx.fillText(key, x, 54, glyphWidth(key) + 16);
}

/** Anti-aliased coverage of one glyph at `texH` texels per cell. Null without Canvas 2D. */
export function rasterise(key: string, texH: number): { coverage: Float32Array; width: number; height: number; scale: number } | null {
  if (typeof document === 'undefined') return null;
  const k = texH / CELL;
  const width = Math.ceil((glyphWidth(key) + STROKE + PAD * 2) * k);
  const height = texH;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.setTransform(k, 0, 0, k, (PAD + STROKE / 2) * k, (PAD + STROKE / 2) * k);
    paintGlyph(ctx, key, '#fff');
    const data = ctx.getImageData(0, 0, width, height).data;
    const coverage = new Float32Array(width * height);
    for (let i = 0; i < coverage.length; i++) coverage[i] = (data[i * 4 + 3] ?? 0) / 255;
    return { coverage, width, height, scale: k };
  } catch {
    return null;
  }
}

const cache = new Map<string, BalloonMap>();

/**
 * The inflated surface of one balloon. `variant` gives repeated characters their own creases.
 * Built surfaces are cached, so relayouts and repeated elements stay cheap.
 */
export function balloonSurface(key: string, texH: number, seed: number, variant: number): BalloonMap | null {
  const id = `${key}|${texH}|${seed}|${variant}`;
  const hit = cache.get(id);
  if (hit) {
    // Re-insert so the least recently used surface is evicted first.
    cache.delete(id);
    cache.set(id, hit);
    return hit;
  }
  const raster = rasterise(key, texH);
  if (!raster) return null;
  const glyph = GLYPHS[key];
  const map = buildBalloon(raster.coverage, raster.width, raster.height, {
    scale: raster.scale,
    radius: glyph?.fill ? 25 : STROKE / 2,
    seed: seed * 31 + (key.codePointAt(0) ?? 0) + variant * 101,
  });
  cache.set(id, map);
  // About 2.5 MB per surface at full size.
  if (cache.size > 20) cache.delete(cache.keys().next().value!);
  return map;
}
