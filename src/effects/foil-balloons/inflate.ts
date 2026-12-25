/**
 * Turns a flat glyph mask into a foil balloon: a heat-sealed flange around the edge, a body whose
 * height solves a Poisson equation (a straight tube comes out exactly round), the creases that radiate
 * from the seam, and the sharp facets of an empty, crumpled bag. Everything here is pure, so it is
 * unit tested; the shader only has to read the slopes back.
 */

export interface BalloonMap {
  width: number;
  height: number;
  /** Per texel: dH/dx, dH/dy (inflated body), dW/dx, dW/dy (wrinkles). Slopes are dimensionless. */
  slopes: Float32Array;
  /** Per texel: dC/dx, dC/dy (crumpled state), flange (1 in the sealed edge), coverage. */
  surface: Float32Array;
  /**
   * Blurred, downsampled coverage for the drop shadow, with a margin so the blur is not clipped:
   * `scale` is its size and `shift` its centre offset, both relative to the glyph texture.
   */
  shadow: { width: number; height: number; data: Uint8Array; scale: [number, number]; shift: [number, number] };
  /** Where the ribbon ties on: the lowest covered point near the middle, in 0..1 texture coordinates. */
  anchor: [number, number];
  /** Downsampled coverage for pointer hit tests. */
  hit: { width: number; height: number; data: Uint8Array };
}

export interface Nearest {
  /** Euclidean distance (texels) from each inside texel to the nearest outside texel centre. */
  dist: Float32Array;
  /** Index of that outside texel (`-1` if the mask has none). */
  index: Int32Array;
}

const FAR = 1e20;

/** One line of Felzenszwalb & Huttenlocher's lower envelope; `arg` receives the winning source. */
function envelope(f: Float64Array, d: Float64Array, arg: Int32Array, v: Int32Array, z: Float64Array, n: number): void {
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
    const p = v[k]!;
    d[q] = (q - p) * (q - p) + f[p]!;
    arg[q] = p;
  }
}

/** Exact Euclidean distance transform with the nearest outside texel (feature transform). */
export function nearestOutside(mask: Uint8Array, width: number, height: number): Nearest {
  const n = Math.max(width, height);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const arg = new Int32Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const column = new Float64Array(width * height);
  const columnSource = new Int32Array(width * height);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = mask[y * width + x] ? FAR : 0;
    envelope(f, d, arg, v, z, height);
    for (let y = 0; y < height; y++) {
      column[y * width + x] = d[y]!;
      columnSource[y * width + x] = arg[y]!;
    }
  }
  const dist = new Float32Array(width * height);
  const index = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) f[x] = column[row + x]!;
    envelope(f, d, arg, v, z, width);
    for (let x = 0; x < width; x++) {
      const sx = arg[x]!;
      dist[row + x] = Math.sqrt(d[x]!);
      index[row + x] = d[x]! >= FAR / 2 ? -1 : columnSource[row + sx]! * width + sx;
    }
  }
  return { dist, index };
}

/**
 * Solves ∇²u = -2 inside `mask` with u = 0 outside, coarse grid first. For a straight strip of
 * half-width r the solution is r² - x², so √u is a half circle.
 */
export function solveDome(mask: Uint8Array, width: number, height: number): Float32Array {
  let prev: { u: Float32Array; w: number; h: number; f: number } | null = null;
  for (const [factor, iterations] of [
    [4, 140],
    [2, 70],
    [1, 50],
  ] as const) {
    const w = Math.ceil(width / factor);
    const h = Math.ceil(height / factor);
    const inside = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let count = 0;
        let total = 0;
        for (let j = y * factor; j < Math.min(height, (y + 1) * factor); j++) {
          for (let i = x * factor; i < Math.min(width, (x + 1) * factor); i++) {
            count += mask[j * width + i]!;
            total++;
          }
        }
        inside[y * w + x] = count * 2 >= total && x > 0 && y > 0 && x < w - 1 && y < h - 1 ? 1 : 0;
      }
    }
    const u = new Float32Array(w * h);
    if (prev) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!inside[y * w + x]) continue;
          u[y * w + x] = sample(prev.u, prev.w, prev.h, ((x + 0.5) * factor) / prev.f - 0.5, ((y + 0.5) * factor) / prev.f - 0.5);
        }
      }
    }
    const source = 2 * factor * factor;
    const omega = 1.82;
    for (let it = 0; it < iterations; it++) {
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          if (!inside[i]) continue;
          const next = (u[i - 1]! + u[i + 1]! + u[i - w]! + u[i + w]! + source) * 0.25;
          u[i] = u[i]! + (next - u[i]!) * omega;
        }
      }
    }
    prev = { u, w, h, f: factor };
  }
  return prev!.u;
}

/** Bilinear read with clamped edges. */
export function sample(data: Float32Array, w: number, h: number, x: number, y: number): number {
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(y)));
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, x - x0));
  const ty = Math.max(0, Math.min(1, y - y0));
  const a = data[y0 * w + x0]!;
  const b = data[y0 * w + x1]!;
  const c = data[y1 * w + x0]!;
  const e = data[y1 * w + x1]!;
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + e) * tx * ty;
}

const hash = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth value noise in 0..1. */
export function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Worley F2 - F1 (0 on cell borders): the crease pattern of crumpled film. */
export function crease(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i;
      const cy = iy + j;
      const d = Math.hypot(cx + hash(cx, cy, seed) - x, cy + hash(cx, cy, seed + 7) - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return f2 - f1;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height with a soft knee: large shapes (hearts) stay flatter than their Poisson dome. */
export function softCap(h: number, knee: number, cap: number): number {
  return h <= knee ? h : knee + (cap - knee) * Math.tanh((h - knee) / (cap - knee));
}

function slopes(height: Float32Array, w: number, h: number, out: Float32Array, offset: number, limit: number): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const gx = (height[y * w + Math.min(w - 1, x + 1)]! - height[y * w + Math.max(0, x - 1)]!) * 0.5;
      const gy = (height[Math.min(h - 1, y + 1) * w + x]! - height[Math.max(0, y - 1) * w + x]!) * 0.5;
      const len = Math.hypot(gx, gy);
      const k = len > limit ? limit / len : 1;
      out[i * 4 + offset] = gx * k;
      out[i * 4 + offset + 1] = gy * k;
    }
  }
}

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const pass = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[y * w + Math.max(0, Math.min(w - 1, x + k))]!;
      pass[y * w + x] = sum / (2 * r + 1);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += pass[Math.max(0, Math.min(h - 1, y + k)) * w + x]!;
      out[y * w + x] = sum / (2 * r + 1);
    }
  }
  return out;
}

export interface InflateOptions {
  /** Texels per glyph unit. */
  scale: number;
  /** Half the brush width in glyph units (sets how puffy the body gets). */
  radius: number;
  /** Width of the heat-sealed flange in glyph units. */
  seal?: number;
  seed?: number;
}

/**
 * Builds the balloon surface from a glyph's anti-aliased coverage (0..1). The mask needs an empty
 * border (the glyph renderer leaves one), since the dome and the distance field are zero outside it.
 */
export function buildBalloon(coverage: Float32Array, width: number, height: number, options: InflateOptions): BalloonMap {
  const { scale: k, radius } = options;
  const seed = options.seed ?? 1;
  const seal = (options.seal ?? 2.6) * k;
  const count = width * height;

  const inside = new Uint8Array(count);
  for (let i = 0; i < count; i++) inside[i] = coverage[i]! >= 0.5 ? 1 : 0;
  const outline = nearestOutside(inside, width, height);
  const body = new Uint8Array(count);
  for (let i = 0; i < count; i++) body[i] = outline.dist[i]! > seal ? 1 : 0;
  const seam = nearestOutside(body, width, height);

  // Inflated height, softly capped, then smoothed so the seam has no stair steps.
  const dome = solveDome(body, width, height);
  const tube = Math.max(1, radius * k - seal);
  let inflated: Float32Array = new Float32Array(count);
  for (let i = 0; i < count; i++) inflated[i] = body[i] ? 0.82 * softCap(Math.sqrt(Math.max(0, dome[i]!)), tube * 1.05, tube * 1.6) : 0;
  inflated = boxBlur(inflated, width, height, Math.max(1, Math.round(k * 0.5)));

  const wrinkles = new Float32Array(count);
  const crumple = new Float32Array(count);
  const folds = foldLines(width, height, k, seed);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (coverage[i]! <= 0.02) continue;
      const u = x / k;
      const v = y / k;
      // Crumpled: an empty bag folds into broad, slightly curved plates with a few finer creases.
      crumple[i] = k * (3.2 * crease(u / 34, v / 34, seed + 31) + 0.9 * crease(u / 15, v / 15, seed + 53) + 2.4 * valueNoise(u / 19, v / 19, seed + 41));
      const d = outline.dist[i]!;
      const tick = outline.index[i]!;
      if (!body[i]) {
        // The sealed edge: fine crimp ticks running across it.
        if (tick >= 0) wrinkles[i] = 0.045 * k * (valueNoise((tick % width) / (1.9 * k), Math.floor(tick / width) / (1.9 * k), seed + 3) - 0.5);
        continue;
      }
      let w = -0.45 * k * Math.exp(-(((d - seal) / (1.1 * k)) ** 2));
      // Puckers: the film gathers at the seam and the creases run inwards from it.
      const near = seam.index[i]!;
      if (near >= 0) {
        const bx = (near % width) / k;
        const by = Math.floor(near / width) / k;
        const reach = Math.exp(-seam.dist[i]! / (6.5 * k));
        const where = smoothstep(0.34, 0.7, valueNoise(u / 24, v / 24, seed + 11));
        const ridge = 1 - Math.abs(2 * valueNoise(bx / 4.2, by / 4.2, seed + 5) - 1);
        w += 2.2 * k * reach * where * (ridge ** 3 - 0.3);
      }
      // Gentle unevenness of the film and a few longer folds.
      w += 1.5 * k * (valueNoise(u / 21, v / 21, seed + 17) - 0.5) + 0.5 * k * (valueNoise(u / 9, v / 9, seed + 23) - 0.5);
      for (const [x0, y0, x1, y1, depth] of folds) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
        const off = Math.hypot(x - x0 - dx * t, y - y0 - dy * t) / (3.6 * k);
        if (off < 1) w -= depth * k * (1 - off) ** 2 * Math.sin(Math.PI * (0.1 + 0.8 * t));
      }
      wrinkles[i] = w * smoothstep(seal - 0.5, seal + 2 * k, d);
    }
  }

  const slopeData = new Float32Array(count * 4);
  slopes(inflated, width, height, slopeData, 0, 3.5);
  slopes(boxBlur(wrinkles, width, height, 1), width, height, slopeData, 2, 1.2);
  const surface = new Float32Array(count * 4);
  slopes(boxBlur(crumple, width, height, 1), width, height, surface, 0, 2);
  for (let i = 0; i < count; i++) {
    surface[i * 4 + 2] = 1 - smoothstep(seal - 1, seal + 1.5, outline.dist[i]!);
    surface[i * 4 + 3] = coverage[i]!;
  }

  return {
    width,
    height,
    slopes: slopeData,
    surface,
    shadow: softShadow(coverage, width, height),
    anchor: findAnchor(coverage, width, height),
    hit: downsample(coverage, width, height, 4, 0),
  };
}

/** The drop shadow texture: coverage downsampled and blurred inside a margin wide enough for the blur. */
export function softShadow(coverage: Float32Array, width: number, height: number, factor = 6, blur = 2): BalloonMap['shadow'] {
  const margin = blur * 2 + 1;
  const map = downsample(coverage, width, height, factor, blur, margin);
  const centre = (size: number, total: number): number => (factor * (size / 2 - margin) - total / 2) / total;
  return {
    ...map,
    scale: [(factor * map.width) / width, (factor * map.height) / height],
    shift: [centre(map.width, width), centre(map.height, height)],
  };
}

/** A few random straight folds across the glyph box: `[x0, y0, x1, y1, depth]` in texels. */
export function foldLines(width: number, height: number, k: number, seed: number): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  for (let n = 0; n < 6; n++) {
    const x0 = hash(n, 1, seed + 71) * width;
    const y0 = hash(n, 2, seed + 71) * height;
    const angle = hash(n, 3, seed + 71) * Math.PI;
    const length = (14 + 22 * hash(n, 4, seed + 71)) * k;
    out.push([x0, y0, x0 + Math.cos(angle) * length, y0 + Math.sin(angle) * length, 0.4 + 0.5 * hash(n, 5, seed + 71)]);
  }
  return out;
}

/** Box-downsamples coverage to bytes, with an optional blur inside `margin` empty texels. */
export function downsample(
  coverage: Float32Array,
  width: number,
  height: number,
  factor: number,
  blur: number,
  margin = 0,
): { width: number; height: number; data: Uint8Array } {
  const cw = Math.max(1, Math.ceil(width / factor));
  const ch = Math.max(1, Math.ceil(height / factor));
  const w = cw + margin * 2;
  const h = ch + margin * 2;
  let small: Float32Array = new Float32Array(w * h);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      let sum = 0;
      let total = 0;
      for (let j = y * factor; j < Math.min(height, (y + 1) * factor); j++) {
        for (let i = x * factor; i < Math.min(width, (x + 1) * factor); i++) {
          sum += coverage[j * width + i]!;
          total++;
        }
      }
      small[(y + margin) * w + x + margin] = sum / Math.max(1, total);
    }
  }
  if (blur > 0) small = boxBlur(boxBlur(small, w, h, blur), w, h, blur);
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(Math.max(0, Math.min(1, small[i]!)) * 255);
  return { width: w, height: h, data };
}

/** The lowest covered point (within 36% of the middle if possible); equally low columns go to the middle. */
export function findAnchor(coverage: Float32Array, width: number, height: number): [number, number] {
  for (const span of [0.36, 0.5]) {
    let best = -1;
    let bx = 0;
    for (let x = Math.max(0, Math.floor(width * (0.5 - span))); x < Math.min(width, Math.ceil(width * (0.5 + span))); x++) {
      let y = height - 1;
      while (y >= 0 && coverage[y * width + x]! < 0.5) y--;
      if (y < 0) continue;
      const nearer = Math.abs(x + 0.5 - width / 2) < Math.abs(bx + 0.5 - width / 2);
      if (best < 0 || y > best + 2 || (y >= best - 2 && nearer)) {
        bx = x;
        best = Math.max(best, y);
      }
    }
    if (best >= 0) return [(bx + 0.5) / width, (best + 0.5) / height];
  }
  return [0.5, 0.95];
}
