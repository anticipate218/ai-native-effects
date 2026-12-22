/**
 * Pure model of `<ane-string-lights>`: where the strings hang, how a lens blurs them, the ambient breeze, the
 * light patterns and the power-on schedule. No DOM here, so every rule is unit-tested.
 */
import { clamp, createRandom, lerp } from '../../core/math';

/** Every ambient motion (sway, swing, gusts, twinkle, chase, wave) repeats exactly after this many ms at speed 1. */
export const AMBIENT_PERIOD = 12000;

/** The farthest string is `1 + DEPTH_RANGE` times as far away as the nearest one. */
export const DEPTH_RANGE = 2;

export type Layout = 'canopy' | 'curtain';
export type BulbStyle = 'globe' | 'edison' | 'fairy';
export type Pattern = 'steady' | 'twinkle' | 'chase' | 'wave';
export type RGB = [number, number, number];

export const LAYOUTS: readonly Layout[] = ['canopy', 'curtain'];
export const BULBS: readonly BulbStyle[] = ['globe', 'edison', 'fairy'];
export const PATTERNS: readonly Pattern[] = ['steady', 'twinkle', 'chase', 'wave'];

const TAU = Math.PI * 2;

/** Picks a keyword attribute value, falling back on anything unknown. */
export function pick<T extends string>(value: string | null | undefined, options: readonly T[], fallback: T): T {
  const v = (value ?? '').trim().toLowerCase();
  return (options as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** On-screen scale of something at depth `z` (0 nearest, 1 farthest): 1 / distance. */
export const scaleAt = (z: number): number => 1 / (1 + DEPTH_RANGE * clamp(z, 0, 1));

/**
 * Radius (CSS px) of the blur disc of a point light at depth `z` when the lens focuses at depth `focus`.
 * A thin lens blurs in proportion to |1/d − 1/d_focus|, so foreground lights balloon when you focus far away.
 */
export const cocRadius = (z: number, focus: number, blur: number, k: number): number =>
  Math.max(0, blur) * k * Math.abs(scaleAt(z) - scaleAt(focus));

export interface Strand {
  /** Depth: 0 nearest … 1 farthest. */
  z: number;
  /** On-screen scale at this depth. */
  scale: number;
  /** Start anchor (CSS px): the left end of a canopy string, the top of a curtain strand. */
  ax: number;
  ay: number;
  /** End anchor of a canopy string; for a curtain strand, where its free end would hang. */
  bx: number;
  by: number;
  /** Wire length (CSS px, on screen). */
  length: number;
  /** How far the middle of a swag hangs below the straight line between its anchors (0 for curtain strands). */
  dip: number;
  /** `true` for curtain strands, fixed only at the top. */
  hanging: boolean;
  /** Bulb spacing along the wire and bulb diameter, CSS px at this depth. */
  spacing: number;
  bulb: number;
  /** Ambient phase offset (radians). */
  phase: number;
  /** Lighting order when the power comes on (0 first). */
  order: number;
}

export interface LayoutOptions {
  /** Diameter (CSS px) of the nearest bulbs. */
  bulb: number;
  /** Spacing (CSS px) of the nearest bulbs. */
  spacing: number;
  /** Sag multiplier, 1 = default. */
  sag: number;
}

/** Arc length of a parabolic swag with chord `span` and mid-chord `dip` (a close fit to a catenary). */
export const swagLength = (span: number, dip: number): number => span + (8 * dip * dip) / (3 * Math.max(span, 1));

/** Canopy templates: [left height, right height, dip] in band units (0 = top edge, 1 = bottom of the band). */
const CANOPY_NEAR: [number, number, number] = [-0.08, 0.04, 0.66];
const CANOPY_BEHIND: Array<[number, number, number]> = [
  [0.66, -0.1, 0.22],
  [-0.08, 0.6, 0.2],
  [0.14, 0.2, 0.26],
  [0.46, 0.0, 0.18],
  [0.0, 0.42, 0.18],
  [0.3, 0.12, 0.16],
  [0.08, 0.24, 0.14],
];

/**
 * Festoon strings swagged across the top of the element, nearest first. Anchors sit just outside the left and
 * right edges; the nearest string swags deep, the ones behind cross it at other heights or hang high and shallow
 * (templates with a seeded jitter, mirrored for half the seeds). Everything stays in the top band so content below
 * keeps a calm background.
 */
export function canopyLayout(width: number, height: number, count: number, seed: number, options: LayoutOptions): Strand[] {
  const random = createRandom(Math.round(seed) * 9973 + 17);
  const n = clamp(Math.round(count), 1, 8);
  // The lights live in the top band; everything below it stays calm for content.
  const band = Math.max(40, Math.min(height * 0.5, width * 0.6));
  const mirror = random() < 0.5;
  const strands: Strand[] = [];
  for (let i = 0; i < n; i++) {
    const z = n === 1 ? 0 : i / (n - 1);
    const scale = scaleAt(z);
    // Left height, right height and dip in band units: the nearest string swags deep across the top, the
    // ones behind cross it (rising, falling) or hang high and shallow.
    const [l, r, d] = i === 0 ? CANOPY_NEAR : CANOPY_BEHIND[(i - 1) % CANOPY_BEHIND.length]!;
    const jitter = (): number => (random() - 0.5) * 0.12;
    const left = band * (l + jitter());
    const right = band * (r + jitter());
    const ax = -width * (0.05 + random() * 0.05);
    const bx = width * (1.05 + random() * 0.05);
    const ay = mirror ? right : left;
    const by = mirror ? left : right;
    const span = Math.hypot(bx - ax, by - ay);
    const dip = Math.max(span * 0.012, band * d * clamp(options.sag, 0, 2) * (0.9 + random() * 0.2));
    strands.push({
      z,
      scale,
      ax,
      ay,
      bx,
      by,
      length: swagLength(span, dip),
      dip,
      hanging: false,
      spacing: options.spacing * scale,
      bulb: options.bulb * scale,
      phase: random() * TAU,
      order: i,
    });
  }
  return strands;
}

/** Depths for curtain strands, interleaved so neighbours sit at different distances. */
const CURTAIN_DEPTHS = [0.05, 0.62, 0.28, 0.92, 0.12, 0.78, 0.4, 1, 0.2, 0.55, 0.0, 0.7, 0.34, 0.86];

/**
 * A curtain of strands hanging from the top edge, nearest strands spread among far ones. They are shorter in the
 * middle (a valance) so a headline below stays clear.
 */
export function curtainLayout(width: number, height: number, count: number, seed: number, options: LayoutOptions): Strand[] {
  const random = createRandom(Math.round(seed) * 7919 + 5);
  const n = clamp(Math.round(count), 1, 48);
  const offset = Math.floor(random() * CURTAIN_DEPTHS.length);
  const strands: Strand[] = [];
  for (let i = 0; i < n; i++) {
    const z = clamp(CURTAIN_DEPTHS[(i + offset) % CURTAIN_DEPTHS.length]! + (random() - 0.5) * 0.08, 0, 1);
    const scale = scaleAt(z);
    const x = ((i + 0.5) / n) * width + (random() - 0.5) * (width / n) * 0.6;
    const edge = Math.min(1, Math.abs(x / width - 0.5) * 2);
    const length = height * clamp(options.sag, 0.2, 2) * (0.3 + 0.36 * edge ** 1.6) * (0.85 + random() * 0.3);
    const top = -4;
    strands.push({
      z,
      scale,
      ax: x,
      ay: top,
      bx: x,
      by: top + length,
      length,
      dip: 0,
      hanging: true,
      // Beads stay a little farther apart than strict perspective would put them, so blurred strands read as
      // separate discs rather than one smear.
      spacing: options.spacing * Math.pow(scale, 0.4),
      bulb: options.bulb * scale,
      phase: random() * TAU,
      order: i,
    });
  }
  return strands;
}

/**
 * `segments + 1` points spaced evenly along the strand's initial curve: a parabolic swag between the anchors,
 * or a straight drop for a hanging strand. Returned as x0, y0, x1, y1, …
 */
export function strandPoints(strand: Strand, segments: number): Float64Array {
  const n = Math.max(1, Math.round(segments));
  const out = new Float64Array((n + 1) * 2);
  if (strand.hanging) {
    for (let j = 0; j <= n; j++) {
      out[j * 2] = strand.ax;
      out[j * 2 + 1] = strand.ay + (strand.length * j) / n;
    }
    return out;
  }
  // Sample the parabola finely, then walk it by arc length.
  const fine = Math.max(64, n * 8);
  const xs = new Float64Array(fine + 1);
  const ys = new Float64Array(fine + 1);
  const acc = new Float64Array(fine + 1);
  for (let i = 0; i <= fine; i++) {
    const v = i / fine;
    xs[i] = lerp(strand.ax, strand.bx, v);
    ys[i] = lerp(strand.ay, strand.by, v) + 4 * strand.dip * v * (1 - v);
    if (i > 0) acc[i] = acc[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!);
  }
  const total = acc[fine]!;
  let i = 1;
  for (let j = 0; j <= n; j++) {
    const target = (total * j) / n;
    while (i < fine && acc[i]! < target) i++;
    const span = acc[i]! - acc[i - 1]! || 1;
    const f = clamp((target - acc[i - 1]!) / span, 0, 1);
    out[j * 2] = lerp(xs[i - 1]!, xs[i]!, f);
    out[j * 2 + 1] = lerp(ys[i - 1]!, ys[i]!, f);
  }
  return out;
}

/** Strings to draw, farthest first (painter's order). */
export const paintOrder = (strands: readonly Strand[]): number[] =>
  strands.map((_, i) => i).sort((a, b) => strands[b]!.z - strands[a]!.z || a - b);

// --- ambient breeze -----------------------------------------------------------------------

/** Angular rate (rad per ms) of `n` cycles per ambient period. */
const rate = (n: number): number => (TAU * n) / AMBIENT_PERIOD;

/** Gust envelope between 0.55 and 1, one cycle per period. */
export const gust = (t: number, phase: number): number => 0.775 + 0.225 * Math.sin(rate(1) * t + phase);

/**
 * Ambient displacement (CSS px) of the wire at arc position `u` (0 at the start anchor, 1 at the end) at time
 * `t` (ms). Standing-wave modes for swags, a swing that grows downwards for hanging strands. Exactly periodic.
 */
export function swayOffset(strand: Strand, u: number, t: number, amount: number): [number, number] {
  if (amount <= 0) return [0, 0];
  const g = gust(t, strand.phase) * amount * strand.scale;
  if (strand.hanging) {
    const reach = Math.pow(clamp(u, 0, 1), 1.25);
    const dx = 10 * reach * g * (0.6 * Math.sin(rate(2) * t + strand.phase) + 0.4 * Math.sin(rate(3) * t + 1.7 * strand.phase + 2.4 * u));
    return [dx, 0];
  }
  const m1 = Math.sin(Math.PI * u);
  const m2 = Math.sin(TAU * u);
  const dx = 7 * g * (0.65 * m1 * Math.sin(rate(2) * t + strand.phase) + 0.35 * m2 * Math.sin(rate(3) * t + 1.3 * strand.phase));
  const dy = 4 * g * m1 * Math.sin(rate(2) * t + strand.phase + 1.2);
  return [dx, dy];
}

/** Ambient swing (radians) of a bulb hanging at arc position `u`: a gust wave that runs along the string. */
export function swingAngle(strand: Strand, u: number, t: number, amount: number): number {
  if (amount <= 0) return 0;
  const g = gust(t, strand.phase + 0.8) * amount;
  const k = u * 9.4 + strand.phase;
  return 0.075 * g * (0.6 * Math.sin(rate(5) * t - k) + 0.4 * Math.sin(rate(7) * t - 1.4 * k + 0.6));
}

// --- light patterns -----------------------------------------------------------------------

/** Integer hash to [0, 1) (lowbias32 by Chris Wellons, public domain). */
export function hash01(i: number, salt: number): number {
  let x = (Math.imul(i | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca77)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Brightness (0–1) the pattern asks of bulb `index` (its position on its string, `u` along the string) at
 * time `t` (ms). All patterns repeat exactly every AMBIENT_PERIOD.
 */
export function patternLevel(pattern: Pattern, index: number, u: number, t: number, seed: number): number {
  const cycles = t / AMBIENT_PERIOD;
  switch (pattern) {
    case 'twinkle': {
      // Each bulb dips 2–4 times a period, at its own moment, down to a faint glow and back.
      const n = 2 + Math.floor(hash01(index, seed) * 3);
      const f = (((cycles * n + hash01(index, seed + 1)) % 1) + 1) % 1;
      const width = 0.18;
      const dip = f < width ? Math.sin((Math.PI * f) / width) : 0;
      return 1 - 0.86 * dip * dip;
    }
    case 'chase': {
      // Theatre chase: every third bulb, stepping along twice a second, with a quick warm-up and afterglow.
      const steps = cycles * 24;
      const g = (((steps - index) % 3) + 3) % 3;
      const on = g < 1 ? smooth(0, 0.12, g) : 1 - smooth(1, 1.35, g);
      return 0.1 + 0.9 * on;
    }
    case 'wave': {
      // A swell of light rolling along every string, four times a period.
      const v = 0.5 + 0.5 * Math.cos(TAU * (u * 1.5 - cycles * 4));
      return 0.28 + 0.72 * v * Math.sqrt(v);
    }
    default: {
      // Steady incandescent light with a slow, barely-there shimmer.
      const n = 3 + Math.floor(hash01(index, seed) * 4);
      return 0.965 + 0.035 * Math.sin(TAU * cycles * n + hash01(index, seed + 2) * TAU);
    }
  }
}

/** A loose contact after a pluck: 45 ms slots that are on, dim or off. */
export function flickerLevel(index: number, ms: number, seed: number): number {
  const h = hash01(index * 131 + Math.floor(ms / 45), seed + 7);
  return h < 0.32 ? 0.06 : h < 0.52 ? 0.45 : 1;
}

// --- power ---------------------------------------------------------------------------------

/** Filament heat-up and cool-down time constants (ms). */
export const HEAT_UP_MS = 85;
export const COOL_DOWN_MS = 110;

/** When (ms after the switch) a bulb gets current: string by string, along each string like a current front. */
export function powerOnDelay(strand: Strand, u: number, index: number, seed: number, width: number): number {
  const jitter = hash01(index, seed + 11) * 40;
  if (strand.hanging) return 650 * clamp(strand.ax / Math.max(width, 1), 0, 1) + 380 * u + jitter;
  return 140 * strand.order + 1000 * u + jitter;
}

/** About a quarter of the bulbs stutter as they come on (a cold contact): true while such a bulb is cut. */
export function stutterOff(index: number, sinceOn: number, seed: number): boolean {
  if (hash01(index, seed + 23) > 0.26) return false;
  const a = 50 + hash01(index, seed + 29) * 50;
  return (sinceOn > a && sinceOn < a + 55) || (sinceOn > a + 120 && sinceOn < a + 150);
}

/** Last moment (ms after the switch) at which any stutter can still happen. */
export const STUTTER_END = 300;

/** LEDs (fairy beads) switch almost at once. */
export const LED_MS = 28;

/** One heat step towards the target (1 with current, 0 without): exponential, faster to heat than to cool. */
export const heatStep = (heat: number, target: number, ms: number, led = false): number =>
  heat + (target - heat) * (1 - Math.exp(-ms / (led ? LED_MS : target > heat ? HEAT_UP_MS : COOL_DOWN_MS)));

/** Light output of a filament at `heat` (0–1): dim and red while warming, full at 1. */
export const lightOutput = (heat: number): number => Math.pow(clamp(heat, 0, 1), 2.2);

/** How strongly the red-hot "ember" tint shows at `heat` (peaks while the filament warms up or cools down). */
export const emberAmount = (heat: number): number => smooth(0.02, 0.45, heat) * (1 - smooth(0.4, 0.92, heat));

// --- colours -------------------------------------------------------------------------------

/** Splits `color` into one or more CSS colours ("#ffb35c" or "#e63946, #ffd166, #06d6a0"). */
export function splitColors(value: string | null | undefined): string[] {
  if (!value) return [];
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0) {
      out.push(value.slice(start, i));
      start = i + 1;
    }
  }
  out.push(value.slice(start));
  return out.map((s) => s.trim()).filter(Boolean).slice(0, 8);
}

/** Parses `#rgb`, `#rrggbb` and `rgb()/rgba()` strings (as canvas `fillStyle` normalises them). */
export function parseRgb(value: string): RGB | null {
  const v = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h = hex[1]!;
    const full = h.length === 3 ? h.replace(/(.)/g, '$1$1') : h;
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
  if (fn) return [Number(fn[1]), Number(fn[2]), Number(fn[3])].map((c) => clamp(Math.round(c), 0, 255)) as RGB;
  return null;
}

/** Mixes two colours. */
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(lerp(a[0], b[0], t)),
  Math.round(lerp(a[1], b[1], t)),
  Math.round(lerp(a[2], b[2], t)),
];

/** The red-orange of a filament that is only just glowing. */
export const EMBER: RGB = [255, 72, 18];
