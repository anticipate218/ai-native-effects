/**
 * A string of lights as a Verlet rope: wire particles joined by distance links, bulbs hanging from the wire on
 * short links (pendulums that pull the wire down a little), fixed anchors, a grab handle, and an exact rest
 * pose that the rope snaps back to once it has calmed down, so it can stop simulating.
 */
import { clamp } from '../../core/math';

/** Fixed simulation rate: deterministic for recordings and tests. */
export const SIM_HZ = 120;
const DT = 1 / SIM_HZ;

/** Below these (CSS px of drift from rest / px per step) the rope counts as still and snaps to rest. */
export const REST_DRIFT = 0.06;
export const REST_SPEED = 0.008;

/** (x, y) moved onto the disc of radius `r` around (cx, cy) if it lies outside. */
function within(x: number, y: number, cx: number, cy: number, r: number): [number, number] {
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d <= r || d < 1e-9) return [x, y];
  return [cx + (dx * r) / d, cy + (dy * r) / d];
}

export interface RopeSpec {
  /** Initial wire points (x0, y0, x1, y1, …) in CSS px. */
  wire: ArrayLike<number>;
  /** Fixed wire ends. */
  pinStart: boolean;
  pinEnd: boolean;
  /** Wire index each bulb hangs from. */
  bulbAt: ArrayLike<number>;
  /** Pendulum length (CSS px) from the wire to a bulb's centre; `0` means the bulbs sit on the wire. */
  drop: number;
  /** Bulb mass relative to one wire particle. */
  bulbMass: number;
  /** Gravity in CSS px / s². */
  gravity: number;
  /** Constraint iterations per step (stiffness). */
  iterations?: number;
}

export class Rope {
  readonly wireCount: number;
  readonly bulbCount: number;
  /** Particles: the wire first, then one per hanging bulb (if `drop` > 0). */
  readonly count: number;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly px: Float64Array;
  readonly py: Float64Array;
  /** Rest pose. */
  readonly rx: Float64Array;
  readonly ry: Float64Array;
  /** Inverse masses (0 = fixed) and their unpinned values. */
  readonly w: Float64Array;
  readonly w0: Float64Array;
  /** Velocity kept per step (air drag). */
  readonly drag: Float64Array;
  readonly bulbAt: Int32Array;
  readonly drop: number;
  readonly iterations: number;
  gravity: number;
  /** Longest pull (CSS px) away from rest while grabbed; further pulls are softened like a rubber band. */
  reach = Number.POSITIVE_INFINITY;
  /** `false` once the rope rests exactly in its rest pose (nothing to simulate). */
  active = false;

  readonly #la: Int32Array;
  readonly #lb: Int32Array;
  readonly #len: Float64Array;
  /** Longest allowed distance from each particle to the start and end anchors (rest arc length). */
  readonly #fromStart: Float64Array;
  readonly #fromEnd: Float64Array | null;
  #grab = -1;
  #gx = 0;
  #gy = 0;
  #tethered = true;

  constructor(spec: RopeSpec) {
    const wireCount = Math.floor(spec.wire.length / 2);
    if (wireCount < 2) throw new Error('A rope needs at least two points.');
    this.wireCount = wireCount;
    this.bulbAt = Int32Array.from(spec.bulbAt, (i) => clamp(Math.round(i), 0, wireCount - 1));
    this.bulbCount = this.bulbAt.length;
    this.drop = Math.max(0, spec.drop);
    const hanging = this.drop > 0 ? this.bulbCount : 0;
    this.count = wireCount + hanging;
    this.iterations = clamp(Math.round(spec.iterations ?? 10), 1, 40);
    this.gravity = spec.gravity;
    const n = this.count;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.rx = new Float64Array(n);
    this.ry = new Float64Array(n);
    this.w = new Float64Array(n);
    this.drag = new Float64Array(n);
    for (let i = 0; i < wireCount; i++) {
      this.x[i] = spec.wire[i * 2]!;
      this.y[i] = spec.wire[i * 2 + 1]!;
      this.w[i] = 1;
      this.drag[i] = 0.992;
    }
    const bulbW = 1 / Math.max(0.05, spec.bulbMass);
    if (this.drop > 0) {
      for (let k = 0; k < this.bulbCount; k++) {
        const i = wireCount + k;
        const at = this.bulbAt[k]!;
        this.x[i] = this.x[at]!;
        this.y[i] = this.y[at]! + this.drop;
        this.w[i] = bulbW;
        // Bulbs swing on a little longer than the wire ripples.
        this.drag[i] = 0.994;
      }
    } else {
      // Beads on the wire make it heavier there.
      for (let k = 0; k < this.bulbCount; k++) this.w[this.bulbAt[k]!] = 1 / (1 + Math.max(0.05, spec.bulbMass) * 0.5);
    }
    if (spec.pinStart) this.w[0] = 0;
    if (spec.pinEnd) this.w[wireCount - 1] = 0;
    this.w0 = this.w.slice();

    const links = wireCount - 1 + hanging;
    this.#la = new Int32Array(links);
    this.#lb = new Int32Array(links);
    this.#len = new Float64Array(links);
    let total = 0;
    for (let i = 0; i < wireCount - 1; i++) total += Math.hypot(this.x[i + 1]! - this.x[i]!, this.y[i + 1]! - this.y[i]!);
    // Every wire segment gets the same length: the initial curve's length shared out evenly.
    const seg = total / (wireCount - 1);
    for (let i = 0; i < wireCount - 1; i++) {
      this.#la[i] = i;
      this.#lb[i] = i + 1;
      this.#len[i] = seg;
    }
    for (let k = 0; k < hanging; k++) {
      const j = wireCount - 1 + k;
      this.#la[j] = this.bulbAt[k]!;
      this.#lb[j] = wireCount + k;
      this.#len[j] = this.drop;
    }
    // Long-range attachments (tethers): no particle may be farther from a fixed end than the wire between them.
    // Cheap, and it stops a long Verlet chain from stretching under its own weight.
    this.#fromStart = new Float64Array(n);
    this.#fromEnd = spec.pinEnd ? new Float64Array(n) : null;
    for (let i = 0; i < wireCount; i++) {
      this.#fromStart[i] = i * seg;
      if (this.#fromEnd) this.#fromEnd[i] = (wireCount - 1 - i) * seg;
    }
    // Bulbs get a little leeway, so a wire stretched by a fraction of a pixel never tugs them off the vertical.
    for (let k = 0; k < hanging; k++) {
      const at = this.bulbAt[k]!;
      this.#fromStart[wireCount + k] = (at * seg + this.drop) * 1.05;
      if (this.#fromEnd) this.#fromEnd[wireCount + k] = ((wireCount - 1 - at) * seg + this.drop) * 1.05;
    }
    this.#tethered = spec.pinStart;
    this.px.set(this.x);
    this.py.set(this.y);
    this.rx.set(this.x);
    this.ry.set(this.y);
  }

  /** Particle index of bulb `k`: its own pendulum particle, or the wire point it sits on. */
  bulbParticle(k: number): number {
    return this.drop > 0 ? this.wireCount + k : this.bulbAt[k]!;
  }

  /** Index of the grabbed particle, or -1. */
  get grabbed(): number {
    return this.#grab;
  }

  /** One fixed step: Verlet integration, then the links are relaxed a few times (alternating directions). */
  step(): void {
    const { x, y, px, py, w, drag } = this;
    const g = this.gravity * DT * DT;
    for (let i = 0; i < this.count; i++) {
      if (w[i] === 0) continue;
      const vx = (x[i]! - px[i]!) * drag[i]!;
      const vy = (y[i]! - py[i]!) * drag[i]!;
      px[i] = x[i]!;
      py[i] = y[i]!;
      x[i] = x[i]! + vx;
      y[i] = y[i]! + vy + g;
    }
    const held = this.#grab;
    if (held >= 0) {
      // The held particle follows the hand; its last move becomes its velocity when it is let go.
      px[held] = x[held]!;
      py[held] = y[held]!;
      x[held] = this.#gx;
      y[held] = this.#gy;
    }
    const la = this.#la;
    const lb = this.#lb;
    const len = this.#len;
    const links = len.length;
    for (let it = 0; it < this.iterations; it++) {
      const forward = (it & 1) === 0;
      for (let k = 0; k < links; k++) {
        const j = forward ? k : links - 1 - k;
        const a = la[j]!;
        const b = lb[j]!;
        const wa = w[a]!;
        const wb = w[b]!;
        const ws = wa + wb;
        if (ws === 0) continue;
        const dx = x[b]! - x[a]!;
        const dy = y[b]! - y[a]!;
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-9;
        const diff = (d - len[j]!) / (d * ws);
        x[a] = x[a]! + dx * diff * wa;
        y[a] = y[a]! + dy * diff * wa;
        x[b] = x[b]! - dx * diff * wb;
        y[b] = y[b]! - dy * diff * wb;
      }
    }
    if (this.#tethered) {
      this.#tether(this.#fromStart, x[0]!, y[0]!);
      if (this.#fromEnd) this.#tether(this.#fromEnd, x[this.wireCount - 1]!, y[this.wireCount - 1]!);
    }
    // The tethers may have moved sockets: re-hang each bulb at exactly its drop below its socket.
    if (this.drop > 0) {
      for (let k = 0; k < this.bulbCount; k++) {
        const i = this.wireCount + k;
        if (w[i] === 0) continue;
        const at = this.bulbAt[k]!;
        const dx = x[i]! - x[at]!;
        const dy = y[i]! - y[at]!;
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-9;
        x[i] = x[at]! + (dx * this.drop) / d;
        y[i] = y[at]! + (dy * this.drop) / d;
      }
    }
  }

  #tether(limit: Float64Array, ax: number, ay: number): void {
    const { x, y, w } = this;
    for (let i = 0; i < this.count; i++) {
      if (w[i] === 0) continue;
      const dx = x[i]! - ax;
      const dy = y[i]! - ay;
      const d2 = dx * dx + dy * dy;
      const max = limit[i]!;
      if (d2 <= max * max) continue;
      const k = max / Math.sqrt(d2);
      x[i] = ax + dx * k;
      y[i] = ay + dy * k;
    }
  }

  /**
   * Lets the rope hang still under heavy damping and records the result as its exact rest pose. The pose is a
   * fixed point of `step()` (same iterations, same gravity), so a disturbed rope settles back into it.
   */
  settle(steps = 360): void {
    const saved = this.drag.slice();
    this.drag.fill(0.86);
    const held = this.#grab;
    this.#grab = -1;
    for (let s = 0; s < steps; s++) this.step();
    this.drag.set(saved);
    this.#grab = held;
    this.rx.set(this.x);
    this.ry.set(this.y);
    this.px.set(this.x);
    this.py.set(this.y);
    this.active = held >= 0;
  }

  /** Largest drift from rest (CSS px) and largest speed (px per step) right now. */
  motion(): { drift: number; speed: number } {
    let drift = 0;
    let speed = 0;
    const { x, y, px, py, rx, ry } = this;
    for (let i = 0; i < this.count; i++) {
      drift = Math.max(drift, Math.abs(x[i]! - rx[i]!) + Math.abs(y[i]! - ry[i]!));
      speed = Math.max(speed, Math.abs(x[i]! - px[i]!) + Math.abs(y[i]! - py[i]!));
    }
    return { drift, speed };
  }

  /** Runs `steps` steps if the rope is moving; snaps it to rest once it is still. Returns `active`. */
  advance(steps: number): boolean {
    if (!this.active) return false;
    for (let s = 0; s < steps; s++) this.step();
    if (this.#grab < 0) {
      const { drift, speed } = this.motion();
      if (drift < REST_DRIFT && speed < REST_SPEED) this.rest();
    }
    return this.active;
  }

  /** Puts the rope exactly in its rest pose, at rest. */
  rest(): void {
    this.x.set(this.rx);
    this.y.set(this.ry);
    this.px.set(this.rx);
    this.py.set(this.ry);
    this.active = this.#grab >= 0;
  }

  /** Adds a velocity (CSS px / s) to particle `i`. */
  push(i: number, vx: number, vy: number): void {
    if (i < 0 || i >= this.count || this.w[i] === 0) return;
    this.px[i] = this.px[i]! - vx * DT;
    this.py[i] = this.py[i]! - vy * DT;
    this.active = true;
  }

  /**
   * A hand sweeping from (x0, y0) to (x1, y1): particles within `radius` of that path pick up `gain` times its
   * movement per step (strongest on the path, fading to nothing at the radius), at most `cap` px per step from
   * one sweep. Returns whether it touched any.
   */
  brush(x0: number, y0: number, x1: number, y1: number, radius: number, gain: number, cap = Number.POSITIVE_INFINITY): boolean {
    const mx = x1 - x0;
    const my = y1 - y0;
    const len2 = mx * mx + my * my;
    if (len2 < 0.01 || radius <= 0 || gain <= 0) return false;
    const r2 = radius * radius;
    const { x, y, px, py, w } = this;
    const length = Math.sqrt(len2);
    let touched = false;
    for (let i = 0; i < this.count; i++) {
      if (w[i] === 0) continue;
      const t = clamp(((x[i]! - x0) * mx + (y[i]! - y0) * my) / len2, 0, 1);
      const dx = x[i]! - (x0 + mx * t);
      const dy = y[i]! - (y0 + my * t);
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const f = 1 - d2 / r2;
      const k = Math.min(gain * f * f, cap / length);
      px[i] = px[i]! - mx * k;
      py[i] = py[i]! - my * k;
      touched = true;
    }
    if (touched) this.active = true;
    return touched;
  }

  /** Holds particle `i` at (x, y) until `release()`. */
  grab(i: number, x: number, y: number): void {
    if (i < 0 || i >= this.count || this.w0[i] === 0) return;
    this.release();
    this.#grab = i;
    this.w[i] = 0;
    this.active = true;
    this.moveGrab(x, y);
  }

  /**
   * Moves the held particle. Pulls beyond `reach` from its rest point are softened, and the particle never
   * goes farther from a fixed end than the wire allows (plus 3 %): a taut string resists instead of
   * stretching, so letting go does not catapult it.
   */
  moveGrab(x: number, y: number): void {
    const i = this.#grab;
    if (i < 0) return;
    let dx = x - this.rx[i]!;
    let dy = y - this.ry[i]!;
    const d = Math.hypot(dx, dy);
    if (Number.isFinite(this.reach) && d > 1e-6) {
      const k = (this.reach * Math.tanh(d / this.reach)) / d;
      dx *= k;
      dy *= k;
    }
    let tx = this.rx[i]! + dx;
    let ty = this.ry[i]! + dy;
    if (this.#tethered) {
      const last = this.wireCount - 1;
      for (let pass = 0; pass < 4; pass++) {
        [tx, ty] = within(tx, ty, this.x[0]!, this.y[0]!, this.#fromStart[i]! * 1.03);
        if (this.#fromEnd) [tx, ty] = within(tx, ty, this.x[last]!, this.y[last]!, this.#fromEnd[i]! * 1.03);
      }
    }
    this.#gx = tx;
    this.#gy = ty;
  }

  /** Lets go of the held particle (it keeps its last velocity). */
  release(): void {
    const i = this.#grab;
    if (i < 0) return;
    this.w[i] = this.w0[i]!;
    this.#grab = -1;
  }
}
