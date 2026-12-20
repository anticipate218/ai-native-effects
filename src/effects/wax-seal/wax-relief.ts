import { createRandom } from '../../core/math';

export const WAX_MOTIFS = ['wreath', 'ring', 'star', 'none'] as const;
export type WaxMotif = (typeof WAX_MOTIFS)[number];

export interface PuddleHarmonics {
  /** Four (amplitude, phase) pairs for angular frequencies 2, 3, 4, 5. */
  lobes: [number, number, number, number, number, number, number, number];
}

export interface CrackAngles {
  /** Three radial crack angles (radians) radiating from near the centre. */
  angles: [number, number, number];
  /** Slight centre offset of the fracture hub, in normalised seal radius. */
  hub: [number, number];
}

/** Sanitises the monogram text (up to 3 visible characters, uppercased for Latin). */
export function formatMonogram(raw: string | null | undefined): string {
  const trimmed = (raw ?? 'A').trim();
  if (!trimmed) return 'A';
  return Array.from(trimmed).slice(0, 3).join('').toUpperCase();
}

/** Deterministic organic edge lobes for the wax puddle. */
export function puddleHarmonics(seed: number): PuddleHarmonics {
  const rnd = createRandom(seed * 131 + 17);
  const a2 = 0.022 + rnd() * 0.024;
  const p2 = rnd() * Math.PI * 2;
  const a3 = 0.018 + rnd() * 0.022;
  const p3 = rnd() * Math.PI * 2;
  const a4 = 0.012 + rnd() * 0.016;
  const p4 = rnd() * Math.PI * 2;
  const a5 = 0.008 + rnd() * 0.012;
  const p5 = rnd() * Math.PI * 2;
  return { lobes: [a2, p2, a3, p3, a4, p4, a5, p5] };
}

/** Deterministic 3-way fracture hub and ray angles for the broken-seal state. */
export function crackGeometry(seed: number): CrackAngles {
  const rnd = createRandom(seed * 257 + 53);
  const base = rnd() * Math.PI * 2;
  const step1 = (Math.PI * 2) / 3 + (rnd() - 0.5) * 0.45;
  const step2 = (Math.PI * 2) / 3 + (rnd() - 0.5) * 0.45;
  const hubX = (rnd() - 0.5) * 0.12;
  const hubY = (rnd() - 0.5) * 0.12;
  return {
    angles: [base, base + step1, base + step1 + step2],
    hub: [hubX, hubY],
  };
}

/** Side of the relief texture in texels (a power of two, so it has a full mip chain). */
export const RELIEF_SIZE = 512;
/** Seal-space radius of the circular die impression (the puddle edge is at about 1). */
export const DIE_RADIUS = 0.7;
/** The relief texture maps seal space as `uv = q * RELIEF_SPAN + 0.5`. */
export const RELIEF_SPAN = 0.64;

/** The engraved die face, ready to upload: a mip chain of (height, wide blur of height) pairs. */
export interface ReliefField {
  size: number;
  /** Level 0 first; every level holds `side * side * 2` floats (height 0..1, blurred height). */
  levels: Float32Array[];
}

const FAR = 1e20;

/** Squared distance transform of one line (Felzenszwalb & Huttenlocher's lower envelope of parabolas). */
function edt1d(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, n: number): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) {
      k--;
      s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const dq = q - v[k]!;
    d[q] = dq * dq + f[v[k]!]!;
  }
}

/**
 * Distance in texels from every covered texel (coverage >= 0.5) to the edge of the shape, using an exact
 * Euclidean distance transform; uncovered texels get 0. Partly covered edge texels use their coverage, so
 * the result is continuous across the anti-aliased outline.
 */
export function insideDistance(coverage: Float32Array, size: number): Float32Array {
  const n = size;
  const grid = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) grid[i] = coverage[i]! >= 0.5 ? FAR : 0;
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = grid[y * n + x]!;
    edt1d(f, d, v, z, n);
    for (let y = 0; y < n; y++) grid[y * n + x] = d[y]!;
  }
  for (let y = 0; y < n; y++) {
    const row = y * n;
    for (let x = 0; x < n; x++) f[x] = grid[row + x]!;
    edt1d(f, d, v, z, n);
    for (let x = 0; x < n; x++) grid[row + x] = d[x]!;
  }
  const out = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const c = coverage[i]!;
    if (c < 0.5) continue;
    out[i] = c < 0.999 ? c - 0.5 : Math.max(c - 0.5, Math.sqrt(grid[i]!) - 0.5);
  }
  return out;
}

/**
 * Die-struck relief profile: a steep wall that rounds over into a flat top within `bevel` texels,
 * with wide strokes crowned slightly higher than hairlines.
 */
export function reliefProfile(distance: Float32Array, bevel: number): Float32Array {
  const out = new Float32Array(distance.length);
  for (let i = 0; i < distance.length; i++) {
    const dist = distance[i]!;
    if (dist <= 0) continue;
    const t = Math.min(1, dist / bevel);
    const shoulder = 1 - (1 - t) * (1 - t);
    out[i] = shoulder * (0.86 + 0.14 * Math.min(1, dist / (bevel * 3)));
  }
  return out;
}

/** Separable box blur (radius in texels), applied twice for a soft tent-like falloff. */
function blur(src: Float32Array, size: number, radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius));
  let a = src;
  for (let pass = 0; pass < 2; pass++) {
    const h = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const row = y * size;
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += a[row + Math.min(size - 1, Math.max(0, x))]!;
      for (let x = 0; x < size; x++) {
        h[row + x] = acc / (2 * r + 1);
        acc += a[row + Math.min(size - 1, x + r + 1)]! - a[row + Math.max(0, x - r)]!;
      }
    }
    const vt = new Float32Array(size * size);
    for (let x = 0; x < size; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += h[Math.min(size - 1, Math.max(0, y)) * size + x]!;
      for (let y = 0; y < size; y++) {
        vt[y * size + x] = acc / (2 * r + 1);
        acc += h[Math.min(size - 1, y + r + 1) * size + x]! - h[Math.max(0, y - r) * size + x]!;
      }
    }
    a = vt;
  }
  return a;
}

/** Box-filtered mip chain down to 1×1 for interleaved `channels`-wide texels (`size` must be a power of two). */
export function mipChain(level0: Float32Array, size: number, channels: number): Float32Array[] {
  const levels = [level0];
  let side = size;
  let src = level0;
  while (side > 1) {
    const half = side >> 1;
    const dst = new Float32Array(half * half * channels);
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const o = (y * half + x) * channels;
        const a = (2 * y * side + 2 * x) * channels;
        const b = a + channels;
        const c = a + side * channels;
        const e = c + channels;
        for (let k = 0; k < channels; k++) dst[o + k] = (src[a + k]! + src[b + k]! + src[c + k]! + src[e + k]!) * 0.25;
      }
    }
    levels.push(dst);
    src = dst;
    side = half;
  }
  return levels;
}

/** Paints the die face as crisp coverage (0..1). Returns null when Canvas 2D is unavailable. */
function paintDie(monogram: string, motif: WaxMotif, size: number): Float32Array | null {
  if (typeof document === 'undefined') return null;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    return null;
  }
  if (!ctx) return null;

  const c = size / 2;
  // Die radius in texels; everything below is laid out in fractions of it.
  const R = DIE_RADIUS * RELIEF_SPAN * size;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const ring = (radius: number, width: number) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, Math.PI * 2);
    ctx.stroke();
  };

  if (motif !== 'none') ring(R * 0.9, R * 0.045);

  if (motif === 'ring') {
    ring(R * 0.66, R * 0.025);
    const beads = 28;
    for (let i = 0; i < beads; i++) {
      const a = (i / beads) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * R * 0.775, c + Math.sin(a) * R * 0.775, R * 0.038, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (motif === 'wreath') {
    // Two laurel branches rising from a tie at the bottom, leaves in pairs that shrink towards the tips.
    // side -1 grows up the left (angle increasing from the bottom), +1 up the right (decreasing).
    const br = R * 0.74;
    for (const side of [-1, 1]) {
      ctx.lineWidth = R * 0.026;
      ctx.beginPath();
      ctx.arc(c, c, br, Math.PI * 0.5 - side * 0.2, Math.PI * 0.5 - side * (Math.PI - 0.36), side > 0);
      ctx.stroke();
      const leaves = 8;
      for (let i = 0; i < leaves; i++) {
        const t = (i + 0.5) / leaves;
        const ang = Math.PI * 0.5 - side * (0.3 + t * (Math.PI - 0.72));
        const x = c + Math.cos(ang) * br;
        const y = c + Math.sin(ang) * br;
        const along = ang - side * Math.PI * 0.5;
        const len = R * (0.18 - 0.05 * t);
        for (const out of [-1, 1]) {
          const dir = along + out * 0.62;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(dir);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(len * 0.45, -len * 0.42, len, 0);
          ctx.quadraticCurveTo(len * 0.45, len * 0.42, 0, 0);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    // Tie knot at the bottom.
    ctx.beginPath();
    ctx.ellipse(c, c + br, R * 0.05, R * 0.035, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 'star') {
    const rays = 24;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 - Math.PI / 2;
      const long = i % 2 === 0;
      const inner = R * 0.62;
      const outer = long ? R * 0.82 : R * 0.74;
      const half = (long ? 0.045 : 0.03) * R;
      const nx = -Math.sin(a);
      const ny = Math.cos(a);
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * inner + nx * half, c + Math.sin(a) * inner + ny * half);
      ctx.lineTo(c + Math.cos(a) * outer, c + Math.sin(a) * outer);
      ctx.lineTo(c + Math.cos(a) * inner - nx * half, c + Math.sin(a) * inner - ny * half);
      ctx.closePath();
      ctx.fill();
    }
    ring(R * 0.6, R * 0.022);
  }

  // Monogram, centred on its real ink box when the browser can measure it.
  const text = formatMonogram(monogram);
  const chars = Array.from(text).length;
  const fontSize = R * (chars === 1 ? 0.98 : chars === 2 ? 0.7 : 0.52);
  ctx.font = `700 ${Math.round(fontSize)}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let y = c + fontSize * 0.34;
  try {
    const m = ctx.measureText(text);
    if (m.actualBoundingBoxAscent > 0) y = c + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  } catch {
    /* keep the estimate */
  }
  ctx.fillText(text, c, y);

  try {
    const img = ctx.getImageData(0, 0, size, size).data;
    const out = new Float32Array(size * size);
    for (let i = 0; i < out.length; i++) out[i] = (img[i * 4] ?? 0) / 255;
    return out;
  } catch {
    return null;
  }
}

/**
 * Builds the brass-die relief: the engraving is painted crisply in Canvas 2D, turned into a bevelled
 * heightfield with an exact distance transform, paired with a wide blur (for cavity shading) and
 * box-filtered into a mip chain (the shader melts the seal by sampling blurrier levels).
 */
export function buildReliefField(monogram: string, motif: WaxMotif, size = RELIEF_SIZE): ReliefField {
  const coverage = paintDie(monogram, motif, size);
  const height = coverage ? reliefProfile(insideDistance(coverage, size), size * 0.0125) : new Float32Array(size * size);
  const wide = blur(height, size, size * 0.02);
  const rg = new Float32Array(size * size * 2);
  for (let i = 0; i < size * size; i++) {
    rg[i * 2] = height[i]!;
    rg[i * 2 + 1] = wide[i]!;
  }
  return { size, levels: mipChain(rg, size, 2) };
}
