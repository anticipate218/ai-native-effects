/**
 * The satin ribbon hanging from a balloon: a short Verlet chain with a gentle memory of its curl,
 * built as a twisting strip (narrow where it turns edge-on, darker on its back).
 */

export type Rgb = [number, number, number];

const STEP = 1 / 60;
/** Floats per ribbon vertex: x, y, offset from the centre line, half width, r, g, b (0..1). */
export const RIBBON_STRIDE = 7;

function putVertex(out: Float32Array, index: number, x: number, y: number, offset: number, half: number, color: Rgb, light: number): void {
  const mix = (c: number): number => Math.max(0, Math.min(1, (light > 1 ? c + (255 - c) * (light - 1) : c * light) / 255));
  out.set([x, y, offset, half, mix(color[0]), mix(color[1]), mix(color[2])], index * RIBBON_STRIDE);
}

/** The little foil neck a ribbon is tied around, as a 4-vertex strip below (x, y). */
export function knotGeometry(out: Float32Array, at: number, x: number, y: number, r: number, color: Rgb): number {
  const rows = [
    [y - r * 0.3, r * 0.55, 1.08],
    [y + r * 1.25, r, 0.86],
  ] as const;
  rows.forEach(([py, half, light], row) => {
    for (const side of [-1, 1]) {
      const reach = side * (half + 1);
      putVertex(out, at + row * 2 + (side + 1) / 2, x + reach, py, reach, half, color, light);
    }
  });
  return 4;
}

export class Ribbon {
  readonly points: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  #px: Float32Array;
  #py: Float32Array;
  #segment: number;
  #amplitude: number;
  #frequency: number;
  #phase: number;
  #clock = 0;
  #moved = 0;

  constructor(length: number, phase: number, amplitude: number, points = 24) {
    this.points = points;
    this.x = new Float32Array(points);
    this.y = new Float32Array(points);
    this.#px = new Float32Array(points);
    this.#py = new Float32Array(points);
    this.#segment = length / (points - 1);
    this.#amplitude = amplitude;
    this.#frequency = (Math.PI * 2 * 1.55) / points;
    this.#phase = phase;
  }

  get length(): number {
    return this.#segment * (this.points - 1);
  }

  #restX(i: number): number {
    const t = i / (this.points - 1);
    return Math.sin(i * this.#frequency + this.#phase) * this.#amplitude * Math.min(1, t * 3) * (0.55 + 0.45 * t) - Math.sin(this.#phase) * this.#amplitude * Math.min(1, t * 3) * 0.55;
  }

  /** Places the ribbon below the knot and lets it hang to rest, so it starts where it would settle. */
  reset(ax: number, ay: number): void {
    for (let i = 0; i < this.points; i++) {
      this.x[i] = this.#px[i] = ax + this.#restX(i);
      this.y[i] = this.#py[i] = ay + i * this.#segment * 0.985;
    }
    for (let step = 0; step < 150; step++) this.#integrate(ax, ay, 0.9);
    this.#clock = 0;
    this.#moved = 0;
  }

  /** Advances by `seconds` in fixed steps with the knot at (ax, ay); `damping` is the speed kept per step. */
  step(ax: number, ay: number, seconds: number, damping = 0.94): void {
    this.#clock += seconds;
    let steps = 0;
    while (this.#clock >= STEP - 1e-6 && steps < 6) {
      this.#clock -= STEP;
      steps++;
      this.#integrate(ax, ay, damping);
    }
    if (steps === 6) this.#clock = 0;
    this.x[0] = ax;
    this.y[0] = ay;
  }

  #integrate(ax: number, ay: number, damping: number): void {
    const gravity = 420 * STEP * STEP;
    for (let i = 1; i < this.points; i++) {
      const x = this.x[i]!;
      const y = this.y[i]!;
      const vx = (x - this.#px[i]!) * damping;
      const vy = (y - this.#py[i]!) * damping;
      this.#px[i] = x;
      this.#py[i] = y;
      // A light curl memory keeps the spiral; gravity does the rest.
      const rx = ax + this.#restX(i);
      this.x[i] = x + vx + (rx - x) * 0.03;
      this.y[i] = y + vy + gravity;
    }
    this.x[0] = ax;
    this.y[0] = ay;
    this.#moved = 0;
    // Follow-the-leader from the knot down keeps every segment at its length however fast the knot
    // moves; feeding each correction back into the point above stops it adding energy (Müller 2012).
    for (let i = 1; i < this.points; i++) {
      const dx = this.x[i]! - this.x[i - 1]!;
      const dy = this.y[i]! - this.y[i - 1]!;
      const k = this.#segment / (Math.hypot(dx, dy) || 1);
      const x = this.x[i - 1]! + dx * k;
      const y = this.y[i - 1]! + dy * k;
      this.#moved = Math.max(this.#moved, Math.abs(x - this.#px[i]!) + Math.abs(y - this.#py[i]!));
      if (i > 1) {
        this.#px[i - 1] = this.#px[i - 1]! + (x - this.x[i]!) * 0.9;
        this.#py[i - 1] = this.#py[i - 1]! + (y - this.y[i]!) * 0.9;
      }
      this.x[i] = x;
      this.y[i] = y;
    }
  }

  /** Pushes points near (px, py) along the pointer's motion. */
  brush(px: number, py: number, vx: number, vy: number, radius: number): void {
    for (let i = 2; i < this.points; i++) {
      const d = Math.hypot(this.x[i]! - px, this.y[i]! - py);
      if (d > radius) continue;
      const k = (1 - d / radius) * 0.18;
      this.#px[i] = this.#px[i]! - Math.max(-6, Math.min(6, vx * k));
      this.#py[i] = this.#py[i]! - Math.max(-6, Math.min(6, vy * k));
    }
  }

  /** Largest movement in the last step (px), for idle detection. */
  speed(): number {
    return this.#moved;
  }

  /**
   * Writes a triangle strip (two vertices per point, widened by 1 px for anti-aliasing) into `out`
   * from vertex `at`; returns the number of vertices. See `RIBBON_STRIDE` for the layout.
   */
  geometry(out: Float32Array, at: number, color: Rgb, width: number): number {
    const n = this.points;
    for (let i = 0; i < n; i++) {
      // Turning edge-on narrows the strip; its back is darker.
      const turn = Math.cos(i * this.#frequency + this.#phase + 0.6);
      const half = width * 0.5 * (0.22 + 0.78 * Math.abs(turn));
      const light = turn >= 0 ? 0.86 + 0.52 * turn * turn : 0.76 + 0.2 * turn;
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      const dx = this.x[b]! - this.x[a]!;
      const dy = this.y[b]! - this.y[a]!;
      const d = Math.hypot(dx, dy) || 1;
      const nx = -dy / d;
      const ny = dx / d;
      for (const side of [-1, 1]) {
        const reach = side * (half + 1);
        putVertex(out, at + i * 2 + (side + 1) / 2, this.x[i]! + nx * reach, this.y[i]! + ny * reach, reach, half, color, light);
      }
    }
    return n * 2;
  }
}
