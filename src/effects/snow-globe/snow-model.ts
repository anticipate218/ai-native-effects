/**
 * The snow inside the globe: where flakes rest, how the water carries them after a shake and how they
 * settle again. Pure data and math, so it can be tested without a canvas.
 *
 * World units: the glass sphere has radius 1, y is up and z points at the viewer. The camera looks
 * slightly down, so "screen" units (also -1..1, y up) come from `project`.
 */
import { clamp, createRandom } from '../../core/math';

export const TILT = 0.2;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);

/** Flakes stay inside this radius. */
export const WALL = 0.95;
/** Drifting flakes and glints repeat exactly after this many seconds. */
export const DRIFT_PERIOD = 12;
/** Fixed physics step, so the same input always gives the same snow. */
const STEP = 1 / 120;

export const REST = 0;
export const FREE = 1;
export const DRIFT = 2;

/** Depth slices the renderer draws flakes in: behind the back trees, behind the middle, behind the front, in front. */
export const SLICES = [-0.55, -0.1, 0.3] as const;
export const FLAKE_STRIDE = 8;

/** Top edge of a painted object, in screen units, at depth `z`. Snow lands on it. */
export interface Profile {
  z: number;
  points: ReadonlyArray<readonly [number, number]>;
}

export const depthScale = (z: number): number => 1 + z * 0.06;

export function project(x: number, y: number, z: number): [number, number] {
  const s = depthScale(z);
  return [x * s, (y * COS - z * SIN) * s];
}

/** World x/y of a screen point at depth z. */
export function unproject(sx: number, sy: number, z: number): [number, number] {
  const s = depthScale(z);
  return [sx / s, (sy / s + z * SIN) / COS];
}

/** Height of the snowy mound the diorama stands on. */
export function groundY(x: number, z: number): number {
  const r2 = x * x + z * z;
  return -0.56 + 0.1 * Math.exp(-r2 * 2.4) + 0.022 * Math.cos(x * 5 + 0.7) * Math.cos(z * 4) - 0.035 * r2;
}

/** Above this height no flake can be near the ground, so `groundY` need not be asked. */
const CLEAR = -0.15;

const smooth01 = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export interface SnowOptions {
  count: number;
  /** Share of flakes that are gold glitter, 0..1. */
  glitter: number;
  /** How many flakes keep drifting while everything else rests, 0..1. */
  ambient: number;
  /** Seconds the snow takes to settle after a good shake. */
  settle: number;
  seed: number;
  profiles?: readonly Profile[];
}

interface Eddy {
  x: number;
  y: number;
  z: number;
  ax: number;
  ay: number;
  az: number;
  k: number;
}

export class SnowField {
  readonly count: number;
  /** Flakes that have a resting place: all but the drifting ones. */
  readonly restable: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  /** Rest spot (x, y, z); for drifting flakes the column they fall through. */
  readonly home: Float32Array;
  readonly mode: Uint8Array;
  /** 1 for flakes that keep drifting instead of resting. */
  readonly drifter: Uint8Array;
  readonly glint: Uint8Array;
  readonly size: Float32Array;
  readonly phase: Float32Array;
  readonly #fall: Float32Array;
  /** Where in the water each flake is flung to by the last shake, so snow fills the whole globe. */
  readonly #loft: Float32Array;
  /** How fully each flake is carried by the turning water, so they shear apart. */
  readonly #carried: Float32Array;
  readonly #drag: Float32Array;
  readonly #settle: number;
  readonly #rnd: () => number;
  readonly #eddies: Eddy[] = [];

  /** Turbulence left in the water, 0 (still) to about 1.4. */
  energy = 0;
  /** Seconds simulated so far. */
  time = 0;
  #omega: [number, number, number] = [0, 0, 0];
  #calmFor = 0;
  #carry = 0;
  #turn = 1;

  constructor(options: SnowOptions) {
    const n = Math.max(0, Math.round(options.count));
    this.count = n;
    this.#settle = clamp(options.settle, 2, 30);
    this.#rnd = createRandom(options.seed * 7919 + 17);
    const rnd = createRandom(options.seed * 104729 + 3);
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.home = new Float32Array(n * 3);
    this.mode = new Uint8Array(n);
    this.drifter = new Uint8Array(n);
    this.glint = new Uint8Array(n);
    this.size = new Float32Array(n);
    this.phase = new Float32Array(n);
    this.#fall = new Float32Array(n);
    this.#carried = new Float32Array(n);
    this.#loft = new Float32Array(n * 3);
    this.#drag = new Float32Array(n);

    const surfaces = surfaceSampler(options.profiles ?? []);
    const drifting = Math.round(n * clamp(options.ambient, 0, 1) * 0.16);
    this.restable = n - drifting;
    const onObjects = surfaces ? Math.round(n * 0.3) : 0;
    for (let i = 0; i < n; i++) {
      const glint = rnd() < options.glitter;
      this.glint[i] = glint ? 1 : 0;
      // Mostly fine flakes with a few fat ones.
      this.size[i] = 0.6 + rnd() * rnd() * 1.1;
      this.phase[i] = rnd();
      this.#fall[i] = (1.6 / this.#settle) * (0.65 + rnd() * 0.8) * (glint ? 1.15 : 1);
      this.#drag[i] = 2.8 + rnd() * 2.6;
      this.#carried[i] = 0.35 + rnd() * 0.75;
      const h = i * 3;
      if (i < drifting) {
        this.drifter[i] = 1;
        const r = 0.72 * Math.sqrt(rnd());
        const a = rnd() * Math.PI * 2;
        this.home[h] = Math.cos(a) * r;
        this.home[h + 2] = Math.sin(a) * r;
      } else if (surfaces && i < drifting + onObjects) {
        const [x, y, z] = surfaces(rnd);
        // A rest spot must be inside the glass, or its flake could never get there.
        const k = Math.min(1, (WALL - 0.02) / Math.hypot(x, y, z));
        this.home[h] = x * k;
        this.home[h + 1] = y * k;
        this.home[h + 2] = z * k;
      } else {
        let x = 0;
        let y = 0;
        let z = 0;
        do {
          const r = 0.82 * Math.sqrt(rnd());
          const a = rnd() * Math.PI * 2;
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          y = groundY(x, z) + rnd() * 0.012;
        } while (Math.hypot(x, y, z) > WALL - 0.02);
        this.home[h] = x;
        this.home[h + 1] = y;
        this.home[h + 2] = z;
      }
    }
    for (let e = 0; e < 3; e++) this.#eddies.push({ x: 0, y: 0, z: 0, ax: 0, ay: 1, az: 0, k: 0 });
    this.#stir();
    this.calm();
  }

  /** True when nothing but the drifting flakes is moving. */
  get settled(): boolean {
    if (this.energy > 0) return false;
    for (let i = 0; i < this.count; i++) if (this.mode[i] !== (this.drifter[i] ? DRIFT : REST)) return false;
    return true;
  }

  /** Resting flakes knocked loose and not yet back. */
  get airborne(): number {
    let n = 0;
    for (let i = 0; i < this.count; i++) if (!this.drifter[i] && this.mode[i] === FREE) n++;
    return n;
  }

  /** Puts every flake where it belongs, at once. */
  calm(): void {
    this.energy = 0;
    this.#omega = [0, 0, 0];
    this.#carry = 0;
    for (let i = 0; i < this.count; i++) {
      this.vel.fill(0, i * 3, i * 3 + 3);
      if (this.drifter[i]) {
        this.mode[i] = DRIFT;
        this.#setPath(i, this.time);
      } else {
        this.mode[i] = REST;
        this.pos.set(this.home.subarray(i * 3, i * 3 + 3), i * 3);
      }
    }
  }

  /** A still picture of a shaken globe (used when motion is reduced). */
  scatter(): void {
    for (let i = 0; i < this.count; i++) {
      if (this.drifter[i] || this.#rnd() > 0.55) continue;
      let x = 0;
      let y = 0;
      let z = 0;
      do {
        x = this.#rnd() * 1.8 - 0.9;
        y = this.#rnd() * 1.4 - 0.5;
        z = this.#rnd() * 1.8 - 0.9;
      } while (x * x + y * y + z * z > 0.82 || y < groundY(x, z));
      this.pos.set([x, y, z], i * 3);
      this.vel.fill(0, i * 3, i * 3 + 3);
      this.mode[i] = FREE;
    }
  }

  /** A sharp shake: `strength` 1 throws nearly everything into the water. */
  shake(strength = 1): void {
    const s = clamp(strength, 0, 1.5);
    if (s <= 0) return;
    this.energy = Math.min(1.4, this.energy + s);
    const rnd = this.#rnd;
    const turn = rnd() < 0.5 ? -1 : 1;
    this.#omega[0] += (rnd() - 0.5) * 1.6 * s;
    this.#omega[1] += turn * (2.2 + rnd()) * s;
    this.#omega[2] += -turn * (1 + rnd() * 1.2) * s;
    this.#limitSpin();
    this.#stir();
    for (let i = 0; i < this.count; i++) if (this.mode[i] === REST && rnd() < 0.9 * s) this.#lift(i, s);
  }

  /**
   * The globe was accelerated by (ax, ay), in radii per second squared, for `dt` seconds. Snow lags
   * behind and hard enough jolts stir the water.
   */
  nudge(ax: number, ay: number, dt: number): void {
    const a = Math.min(Math.hypot(ax, ay), 260);
    if (dt <= 0 || a <= 0) return;
    const jolt = Math.max(0, a - 9);
    if (jolt > 0) {
      const before = this.energy;
      this.energy = Math.min(1.4, this.energy + jolt * 0.014 * dt);
      if (before < 0.15 && this.energy >= 0.15) this.#stir();
      const cx = clamp(ax, -260, 260);
      const cy = clamp(ay, -260, 260);
      this.#omega[0] += cy * 0.012 * dt;
      this.#omega[1] += Math.abs(cx) * 0.012 * dt;
      // Back-and-forth strokes slosh the water; the tumble keeps one direction so snow climbs the glass.
      this.#omega[2] += this.#turn * jolt * 0.009 * dt - cx * 0.01 * dt;
      this.#limitSpin();
      const push = 0.009 * dt;
      for (let i = 0; i < this.count; i++) {
        if (this.mode[i] !== FREE) continue;
        this.vel[i * 3] = this.vel[i * 3]! - cx * push;
        this.vel[i * 3 + 1] = this.vel[i * 3 + 1]! - cy * push;
      }
    }
  }

  step(dt: number): void {
    this.#carry += Math.min(dt, 0.25);
    while (this.#carry >= STEP - 1e-9) {
      this.#carry -= STEP;
      this.#advance(STEP);
    }
  }

  /**
   * Writes a vertex per flake (screen x, y, size px, r, g, b, alpha, kind), back to front by depth slice,
   * and returns how many landed in each slice.
   */
  pack(out: Float32Array, unit: number, snow: readonly [number, number, number], gold: readonly [number, number, number]): number[] {
    const slices = SLICES.length + 1;
    const counts = new Array<number>(slices).fill(0);
    for (let i = 0; i < this.count; i++) counts[slice(this.pos[i * 3 + 2]!)]!++;
    const next = new Array<number>(slices).fill(0);
    for (let s = 1; s < slices; s++) next[s] = next[s - 1]! + counts[s - 1]!;
    const beat = (this.time / DRIFT_PERIOD) * Math.PI * 2;
    for (let i = 0; i < this.count; i++) {
      const p = i * 3;
      const x = this.pos[p]!;
      const y = this.pos[p + 1]!;
      const z = this.pos[p + 2]!;
      const k = slice(z);
      const o = next[k]!++ * FLAKE_STRIDE;
      const s = depthScale(z);
      const resting = this.mode[i] === REST;
      const glint = this.glint[i] === 1;
      let alpha = (resting ? 0.66 : 0.9) * (0.82 + 0.18 * Math.min(1, z + 0.9));
      if (this.mode[i] === DRIFT) {
        const u = this.#pathU(i, this.time);
        alpha *= smooth01(u / 0.08) * (1 - smooth01((u - 0.92) / 0.08));
      }
      let size = unit * 0.021 * this.size[i]! * (1 + z * 0.3) * (resting ? 0.72 : 1);
      let color = snow;
      if (glint) {
        // A glint flashes when its facet catches the light; the flash rate is a whole number per period.
        const flash = Math.max(0, Math.sin(this.phase[i]! * Math.PI * 2 + beat * (7 + (i % 5)))) ** 12;
        alpha = Math.min(1, alpha * (0.75 + flash));
        size *= 1.05 + flash * 1.5;
        color = gold;
      }
      out[o] = x * s;
      out[o + 1] = (y * COS - z * SIN) * s;
      out[o + 2] = Math.max(1, size);
      out[o + 3] = color[0];
      out[o + 4] = color[1];
      out[o + 5] = color[2];
      out[o + 6] = alpha;
      out[o + 7] = glint ? 1 : 0;
    }
    return counts;
  }

  #limitSpin(): void {
    const w = Math.hypot(...this.#omega);
    if (w <= 3.6) return;
    const k = 3.6 / w;
    const [x, y, z] = this.#omega;
    this.#omega = [x * k, y * k, z * k];
  }

  #stir(): void {
    const rnd = this.#rnd;
    this.#turn = rnd() < 0.5 ? -1 : 1;
    for (const e of this.#eddies) {
      e.x = rnd() * 0.9 - 0.45;
      e.y = rnd() * 0.8 - 0.35;
      e.z = rnd() * 0.9 - 0.45;
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      e.ax = r * Math.cos(a);
      e.ay = u;
      e.az = r * Math.sin(a);
      e.k = (rnd() < 0.5 ? -1 : 1) * (3.2 + rnd() * 2);
    }
  }

  #lift(i: number, strength: number): void {
    const rnd = this.#rnd;
    this.mode[i] = FREE;
    this.#aim(i);
    this.vel[i * 3] = (rnd() - 0.5) * 2.4 * strength;
    this.vel[i * 3 + 1] = (0.2 + rnd() * 1.9) * strength;
    this.vel[i * 3 + 2] = (rnd() - 0.5) * 2 * strength;
  }

  /** A random spot in the water, evenly by volume. */
  #aim(i: number): void {
    const rnd = this.#rnd;
    let x = 0;
    let y = 0;
    let z = 0;
    do {
      x = rnd() * 1.8 - 0.9;
      y = rnd() * 1.36 - 0.48;
      z = rnd() * 1.8 - 0.9;
    } while (x * x + y * y + z * z > 0.8);
    this.#loft[i * 3] = x;
    this.#loft[i * 3 + 1] = y;
    this.#loft[i * 3 + 2] = z;
  }

  #pathU(i: number, t: number): number {
    const u = t / DRIFT_PERIOD + this.phase[i]!;
    return u - Math.floor(u);
  }

  /** Position of drifting flake i on its path at time t. */
  path(i: number, t: number): [number, number, number] {
    const x0 = this.home[i * 3]!;
    const z0 = this.home[i * 3 + 2]!;
    const top = Math.sqrt(Math.max(0, 0.86 - x0 * x0 - z0 * z0));
    const bottom = groundY(x0, z0);
    const sway = Math.sin((t / DRIFT_PERIOD) * Math.PI * 4 + this.phase[i]! * 19) * 0.045;
    return [x0 + sway, top + (bottom - top) * this.#pathU(i, t), z0];
  }

  #setPath(i: number, t: number): void {
    this.pos.set(this.path(i, t), i * 3);
  }

  #advance(h: number): void {
    this.time += h;
    const energy = this.energy;
    this.energy *= Math.exp(-h / (this.#settle * 0.23));
    if (this.energy < 0.006) this.energy = 0;
    const spin = Math.exp(-h / (this.#settle * 0.26));
    let [wx, wy, wz] = this.#omega;
    this.#omega = Math.hypot(wx, wy, wz) < 0.02 ? [0, 0, 0] : [wx * spin, wy * spin, wz * spin];
    [wx, wy, wz] = this.#omega;
    this.#calmFor = energy < 0.1 ? this.#calmFor + h : 0;
    const calm = 1 - smooth01((energy - 0.03) / 0.27);
    // The longer the water has been still, the more firmly the last flakes come home.
    const rush = 1 + Math.min(this.#calmFor, 6) * 0.3;
    const turn = 0.6 * h;
    for (const e of this.#eddies) {
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      [e.x, e.z] = [e.x * c - e.z * s, e.x * s + e.z * c];
    }

    const turning: [number, number, number] | null = wx || wy || wz ? [wx * h, wy * h, wz * h] : null;

    const { pos, vel, home, mode } = this;
    for (let i = 0; i < this.count; i++) {
      const p = i * 3;
      const m = mode[i];
      if (m === REST) {
        if (energy > 0.18 && this.#rnd() < (energy - 0.18) * 9 * h) this.#lift(i, energy);
        continue;
      }
      const drifter = this.drifter[i] === 1;
      if (m === DRIFT) {
        this.#setPath(i, this.time);
        if (energy > 0.12) {
          mode[i] = FREE;
          this.#aim(i);
          vel.fill(0, p, p + 3);
        }
        continue;
      }
      let x = pos[p]!;
      let y = pos[p + 1]!;
      let z = pos[p + 2]!;
      // Water: a few eddies and an upwash that lifts snow off the floor (the whole body turning comes later).
      let tx = 0;
      let ty = 0;
      let tz = 0;
      if (energy > 0) {
        for (const e of this.#eddies) {
          const dx = x - e.x;
          const dy = y - e.y;
          const dz = z - e.z;
          const fade = e.k * energy * Math.exp(-(dx * dx + dy * dy + dz * dz) * 5);
          tx += (e.ay * dz - e.az * dy) * fade;
          ty += (e.az * dx - e.ax * dz) * fade;
          tz += (e.ax * dy - e.ay * dx) * fade;
        }
        // Flung towards its own spot in the water while the shake lasts.
        const l = i * 3;
        const fling = Math.min(1, energy);
        tx += clamp((this.#loft[l]! - x) * 1.1, -0.9, 0.9) * fling;
        ty += clamp((this.#loft[l + 1]! - y) * 2.6, -0.8, 2.2) * fling;
        tz += clamp((this.#loft[l + 2]! - z) * 1.1, -0.9, 0.9) * fling;
        // And lifted clear of the floor.
        if (y < CLEAR) ty += energy * 1.2 * Math.max(0, 1 - (y - groundY(x, z)) * 3.5);
        // Churn, different for every flake, so the cloud spreads instead of travelling as one.
        const churn = energy * 0.85;
        const wave = this.phase[i]! * 97;
        tx += Math.sin(this.time * (2.1 + (i % 7) * 0.45) + wave) * churn;
        ty += Math.cos(this.time * (2.6 + (i % 5) * 0.6) + wave * 1.7) * churn;
        tz += Math.sin(this.time * (1.8 + (i % 3) * 0.7) + wave * 2.3) * churn;
      }
      const fall = this.#fall[i]! * rush;
      ty -= fall;

      let hx = home[p]!;
      let hy = home[p + 1]!;
      let hz = home[p + 2]!;
      let pathVy = 0;
      if (drifter) {
        [hx, hy, hz] = this.path(i, this.time);
        pathVy = (groundY(home[p]!, home[p + 2]!) - Math.sqrt(Math.max(0, 0.86 - home[p]! ** 2 - home[p + 2]! ** 2))) / DRIFT_PERIOD;
      }
      const dx = hx - x;
      const dy = hy - y;
      const dz = hz - z;
      if (calm > 0) {
        tx += clamp(dx * 1.1 * rush, -0.45, 0.45) * calm;
        tz += clamp(dz * 1.1 * rush, -0.45, 0.45) * calm;
        if (drifter) {
          // Its path wrapped back to the top while it lay on the floor: start the next fall up there.
          if (dy > 0.6 && y - groundY(x, z) < 0.05 && calm > 0.6) {
            mode[i] = DRIFT;
            this.#setPath(i, this.time);
            vel.fill(0, p, p + 3);
            continue;
          }
          ty += (pathVy + clamp(dy * 1.5 * rush, -0.5, 0.5) - ty) * calm;
        } else {
          // Hover until over the spot, and climb back up if the spot is higher than the flake.
          const off = Math.sqrt(dx * dx + dz * dz);
          if (dy > 0) ty += (Math.min(0.35, dy * 1.6) - ty) * calm;
          else if (-dy < 0.2 && off > 0.08) ty *= 1 - 0.75 * calm;
        }
      }
      const pull = 1 - Math.exp(-this.#drag[i]! * h);
      let vx = vel[p]! + (tx - vel[p]!) * pull;
      let vy = vel[p + 1]! + (ty - vel[p + 1]!) * pull;
      let vz = vel[p + 2]! + (tz - vel[p + 2]!) * pull;
      x += vx * h;
      y += vy * h;
      z += vz * h;
      if (turning) {
        // Carried round by the whole body of water: a rotation, so flakes do not spiral out to the glass.
        // The angle per step is tiny (under 0.04 rad), so cos and sin are taken from their first terms.
        const share = this.#carried[i]!;
        const az = turning[2] * share;
        const cz = 1 - az * az * 0.5;
        let a = x * cz - y * az;
        y = x * az + y * cz;
        x = a;
        const ay = turning[1] * share;
        const cy = 1 - ay * ay * 0.5;
        a = z * cy - x * ay;
        x = z * ay + x * cy;
        z = a;
        const ax = turning[0] * share;
        const cx = 1 - ax * ax * 0.5;
        a = y * cx - z * ax;
        z = y * ax + z * cx;
        y = a;
      }

      const r = Math.sqrt(x * x + y * y + z * z);
      if (r > WALL) {
        const nx = x / r;
        const ny = y / r;
        const nz = z / r;
        x = nx * WALL;
        y = ny * WALL;
        z = nz * WALL;
        const out = vx * nx + vy * ny + vz * nz;
        if (out > 0) {
          vx -= nx * out * 1.3;
          vy -= ny * out * 1.3;
          vz -= nz * out * 1.3;
        }
      }
      if (y < CLEAR) {
        const floor = groundY(x, z);
        if (y < floor) {
          y = floor;
          if (vy < 0) vy = energy > 0.3 ? -vy * 0.3 : 0;
        }
      }
      // Close enough counts, more generously the longer the water has been still.
      const near = 0.022 * rush * rush;
      if (calm > 0.6 && Math.abs(hx - x) < near && Math.abs(hy - y) < near * 1.3 && Math.abs(hz - z) < near) {
        if (drifter) {
          mode[i] = DRIFT;
          this.#setPath(i, this.time);
        } else {
          mode[i] = REST;
          pos[p] = home[p]!;
          pos[p + 1] = home[p + 1]!;
          pos[p + 2] = home[p + 2]!;
        }
        vel.fill(0, p, p + 3);
        continue;
      }
      pos[p] = x;
      pos[p + 1] = y;
      pos[p + 2] = z;
      vel[p] = vx;
      vel[p + 1] = vy;
      vel[p + 2] = vz;
    }
  }
}

function slice(z: number): number {
  let k = 0;
  while (k < SLICES.length && z >= SLICES[k]!) k++;
  return k;
}

/** Picks points along object outlines, favouring the flatter parts where snow would stay. */
export function surfaceSampler(profiles: readonly Profile[]): ((rnd: () => number) => [number, number, number]) | null {
  const segments: Array<{ z: number; a: readonly [number, number]; b: readonly [number, number]; end: number }> = [];
  let total = 0;
  for (const profile of profiles) {
    for (let i = 1; i < profile.points.length; i++) {
      const a = profile.points[i - 1]!;
      const b = profile.points[i]!;
      const dx = Math.abs(b[0] - a[0]);
      const dy = Math.abs(b[1] - a[1]);
      // A jump between two separate objects, or a wall, holds no snow.
      if (dx > 0.03 || dy > 0.05) continue;
      total += Math.hypot(dx, dy) / (1 + (dy / Math.max(dx, 1e-4)) * 0.6);
      segments.push({ z: profile.z, a, b, end: total });
    }
  }
  if (!segments.length) return null;
  return (rnd) => {
    const target = rnd() * total;
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (segments[mid]!.end < target) lo = mid + 1;
      else hi = mid;
    }
    const s = segments[lo]!;
    const u = rnd();
    const z = s.z + 0.012 + rnd() * 0.012;
    const sx = s.a[0] + (s.b[0] - s.a[0]) * u;
    const sy = s.a[1] + (s.b[1] - s.a[1]) * u + 0.006 - rnd() * 0.016;
    const [x, y] = unproject(sx, sy, z);
    return [x, y, z];
  };
}
