import { createRandom } from '../../core/math';
import { glyphWidth, STROKE } from './balloon-font';

/** Empty margin around each glyph in its texture, in glyph units. */
export const PAD = 6;
/** Texture cell height in glyph units. */
export const CELL = 100 + STROKE + PAD * 2;
const SPACE = 40;
const LINE_GAP = 6;

export interface Placed {
  key: string;
  line: number;
  /** Rest centre (CSS px). */
  x: number;
  y: number;
  /** Half size of the glyph's texture cell (CSS px). */
  hw: number;
  hh: number;
  /** CSS px per glyph unit. */
  unit: number;
  /** Resting tilt (radians). */
  roll: number;
  /** Random 0..1 values for phases. */
  rand: [number, number, number, number];
}

export interface LayoutOptions {
  /** Space between neighbouring glyphs in glyph units. */
  gap: number;
  /** Share of the height kept free below the balloons for ribbons. */
  tail: number;
  seed: number;
}

/** Centres lines of glyphs in a box, as large as they fit, with a little hand-tied irregularity. */
export function layoutBalloons(lines: string[][], width: number, height: number, options: LayoutOptions): Placed[] {
  if (!lines.length || width <= 0 || height <= 0) return [];
  const advance = (key: string): number => (key === ' ' ? SPACE : glyphWidth(key) + STROKE + options.gap);
  const widths = lines.map((line) => line.reduce((sum, key) => sum + advance(key), 0) - options.gap);
  const top = height * 0.04;
  const areaH = height * (1 - options.tail) - top;
  const block = lines.length * (100 + STROKE) + (lines.length - 1) * LINE_GAP;
  const unit = Math.max(0.01, Math.min((width * 0.92) / Math.max(1, ...widths), (areaH * 0.94) / block));
  const rnd = createRandom(options.seed * 977 + 11);
  const out: Placed[] = [];
  const y0 = top + (areaH - block * unit) / 2;
  lines.forEach((line, l) => {
    let x = (width - widths[l]! * unit) / 2;
    line.forEach((key, i) => {
      if (key !== ' ') {
        const w = glyphWidth(key) + STROKE;
        const rand: [number, number, number, number] = [rnd(), rnd(), rnd(), rnd()];
        out.push({
          key,
          line: l,
          x: x + (w / 2) * unit,
          y: y0 + (l * (100 + STROKE + LINE_GAP) + (100 + STROKE) / 2) * unit + (rand[0] - 0.5) * 6 * unit,
          hw: ((w + PAD * 2) / 2) * unit,
          hh: (CELL / 2) * unit,
          unit,
          roll: (i % 2 ? 1 : -1) * (0.015 + rand[1] * 0.04),
          rand,
        });
      }
      x += advance(key) * unit;
    });
  });
  return out;
}

/** Texture height (texels) for a cell shown `cssHeight` tall: stepped so small resizes reuse glyphs. */
export function textureHeight(cssHeight: number, dpr: number): number {
  const wanted = cssHeight * dpr;
  return Math.max(96, Math.min(352, Math.ceil(wanted / 32) * 32));
}
