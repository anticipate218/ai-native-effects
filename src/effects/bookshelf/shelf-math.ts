/**
 * Pure geometry for `<ane-bookshelf>`: where books stand, how far a neighbour tips into a gap,
 * and the path a book takes from the shelf to an open spread. No DOM here, so it is unit-tested.
 *
 * Coordinates follow CSS: x to the right, y down, z towards the viewer, lengths in px.
 * A book's anchor is the bottom edge of its spine, centred: it stands on the shelf at y = 0
 * with its spine at z = 0 and its covers reaching back to z = -depth.
 */
import { clamp } from '../../core/math';

/** 0 → 1 over [a, b], clamped. */
export function seg(p: number, a: number, b: number): number {
  return clamp((p - a) / (b - a), 0, 1);
}

/** Smootherstep: zero velocity and acceleration at both ends, so phases hand over without a jolt. */
export function smoother(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/**
 * A cover swinging open: starts from rest (a hand lifts it), speeds up, carries a few percent past
 * its resting angle and settles back (follow-through), ending exactly at 1 with zero velocity.
 */
export function swing(t: number, overshoot = 0.15): number {
  const u = clamp(t, 0, 1);
  return smoother(u) + overshoot * Math.sin(Math.PI * u) ** 2 * u * u;
}

export interface RowLayout {
  /** Spine centre of every book, relative to the middle of the row. */
  x: number[];
  /** Full width including the bookends. */
  width: number;
  /** Centre of the left and right bookend. */
  ends: [number, number];
}

/**
 * Lays books out left to right, `gap` px apart, with a bookend of `endWidth` px at each end
 * (`endWidth = 0`: none). The row is centred on x = 0.
 */
export function rowLayout(thickness: readonly number[], gap: number, endWidth = 0): RowLayout {
  const xs: number[] = [];
  let x = endWidth > 0 ? endWidth + gap : 0;
  thickness.forEach((t, i) => {
    xs.push(x + t / 2);
    x += t + (i < thickness.length - 1 ? gap : 0);
  });
  const width = x + (endWidth > 0 ? gap + endWidth : 0);
  const half = width / 2;
  return {
    x: xs.map((c) => c - half),
    width,
    ends: [endWidth / 2 - half, half - endWidth / 2],
  };
}

/**
 * How far (radians) a book of height `height` tips into a gap `gap` px wide before it comes to
 * rest on the neighbour across the gap (a book or a bookend `neighbour` px tall). Its top corner
 * either meets the neighbour's side, or, when the neighbour is too short for that, the book's
 * side rests on the neighbour's top corner. `0` when there is nothing to lean on.
 */
export function leanAngle(gap: number, height: number, neighbour: number, max = 0.62): number {
  if (!(gap > 0) || !(height > 0) || !(neighbour > 0)) return 0;
  const corner = Math.asin(Math.min(1, gap / height));
  if (height * Math.cos(corner) <= neighbour) return Math.min(max, corner);
  return Math.min(max, Math.atan(gap / neighbour));
}

/**
 * One step of a book falling about its bottom edge onto its neighbour: a rigid rod tipping over
 * (θ'' = k·sin θ, k = 3g / 2h), stopped at `rest` with a dull, inelastic bounce.
 * Returns the new [angle, angular velocity] in radians and radians per second.
 */
export function fallStep(angle: number, velocity: number, rest: number, dtMs: number, k: number, restitution = 0.26): [number, number] {
  const dt = Math.min(dtMs, 48) / 1000;
  let v = velocity + k * Math.sin(Math.max(angle, 0.02)) * dt;
  let a = angle + v * dt;
  if (a >= rest) {
    a = rest;
    v = Math.abs(v) < 0.35 ? 0 : -v * restitution;
  }
  return [a, v];
}

export interface PoseOptions {
  /** Spine thickness, cover width (depth on the shelf) and height of the book. */
  thickness: number;
  depth: number;
  height: number;
  /** Where the open book's centre goes, relative to the book's own slot (px). */
  to: { x: number; y: number; z: number };
  /** Scale of the open book. */
  scale: number;
  /** Cover angle when fully open, degrees. */
  cover: number;
  /** Backwards tilt of the presented book, degrees (like a book on a lectern). */
  recline: number;
  /** `1`: shift right so the two-page spread is centred; `0`: centre the right-hand page. */
  spread: number;
}

/** Everything `<ane-bookshelf>` needs to place one book. */
export interface BookPose {
  /** Centre of the book relative to its slot anchor. */
  x: number;
  y: number;
  z: number;
  /** Turn around the vertical axis, degrees (-90: front cover faces the viewer). */
  yaw: number;
  /** Lean of the presented book around its horizontal axis, degrees. */
  recline: number;
  scale: number;
  /** Tip towards the viewer around the bottom front edge (a finger hooking the spine), degrees. */
  tip: number;
  /** Cover opening angle, degrees. */
  cover: number;
  /** How far the back of the book has come out past the front of the shelf (px; ≥ 0 means clear). */
  clear: number;
}

/**
 * The single path a book follows from the shelf (`p = 0`) to an open spread (`p = 1`);
 * closing runs it backwards. Phases overlap so the motion never stops between them:
 * hook the spine [0, .14] → slide out [.05, .40] → lift, turn the cover to the viewer and
 * grow [.32, .74] → swing the cover open [.66, 1]. `peek` (0–1) is the hover nudge.
 */
export function bookPose(p: number, o: PoseOptions, peek = 0): BookPose {
  const hook = smoother(seg(p, 0, 0.14));
  const slide = smoother(seg(p, 0.05, 0.4));
  const lift = smoother(seg(p, 0.32, 0.72));
  const turn = smoother(seg(p, 0.38, 0.74));
  const open = seg(p, 0.66, 1);
  const pull = o.depth + 16;
  const out = pull * slide + 10 * peek * (1 - slide);
  const cover = o.cover * swing(open);
  // How far the cover has swung (0–1): the spread re-centres as it opens.
  const opened = (1 - Math.cos((cover * Math.PI) / 180)) / 2;
  const scale = 1 + (o.scale - 1) * lift;
  const restX = 0;
  const restY = -o.height / 2;
  const restZ = -o.depth / 2 + out;
  return {
    x: restX + (o.to.x - restX) * lift + (o.depth / 2) * scale * opened * o.spread,
    y: restY + (o.to.y - restY) * lift,
    z: restZ + (o.to.z - restZ) * lift,
    yaw: -90 * turn,
    recline: o.recline * smoother(seg(p, 0.45, 0.95)),
    scale,
    tip: -9 * hook * (1 - slide) - 5 * peek * (1 - hook),
    cover,
    clear: out - o.depth,
  };
}

/** Pose of a book that is just standing on the shelf, nudged by `peek` (0–1). */
export function restPose(o: Pick<PoseOptions, 'depth' | 'height'>, peek = 0): BookPose {
  return { x: 0, y: -o.height / 2, z: -o.depth / 2 + 10 * peek, yaw: 0, recline: 0, scale: 1, tip: -5 * peek, cover: 0, clear: -o.depth };
}

/**
 * CSS transform for a book body whose transform origin is its anchor. `height` and `depth` are the
 * body's own CSS sizes, built `geo` times larger than the book on the shelf: the body is scaled by
 * `pose.scale / geo`, so a book that is open at `geo` is drawn 1:1 (crisp text) and shrunk elsewhere.
 */
export function poseTransform(pose: BookPose, height: number, depth: number, geo = 1): string {
  const f = (n: number): string => (Math.abs(n) < 1e-4 ? '0' : n.toFixed(4));
  const k = f(pose.scale / geo);
  return (
    `translate3d(${f(pose.x)}px, ${f(pose.y)}px, ${f(pose.z)}px) rotateX(${f(pose.recline)}deg) rotateY(${f(pose.yaw)}deg) ` +
    `scale3d(${k}, ${k}, ${k}) translate3d(0px, ${f(height / 2)}px, ${f(depth / 2)}px) rotateX(${f(pose.tip)}deg)`
  );
}

/** The shelf camera: perspective distance and eye height, where the shelf line sits, its scale and look-down tilt. */
export interface Camera {
  perspective: number;
  /** Perspective origin, px from the top of the element. */
  eye: number;
  /** Shelf line, px from the top of the element. */
  floor: number;
  fit: number;
  /** Degrees; the world is turned by rotateX(-tilt). */
  tilt: number;
}

/** Screen height (px from the element's top) of a point at height `y` and depth `z` on the shelf, and its perspective magnification. */
export function project(y: number, z: number, cam: Camera): { y: number; mag: number } {
  const a = (-cam.tilt * Math.PI) / 180;
  const y1 = y * Math.cos(a) - z * Math.sin(a);
  const z1 = y * Math.sin(a) + z * Math.cos(a);
  const Y = cam.floor + cam.fit * y1;
  const mag = cam.perspective / Math.max(1, cam.perspective - cam.fit * z1);
  return { y: cam.eye + (Y - cam.eye) * mag, mag };
}

/** The height `y` at depth `z` that projects to screen height `target` (Newton's method on `project`). */
export function solveHeight(target: number, z: number, cam: Camera): number {
  let y = (target - cam.floor) / Math.max(1e-3, cam.fit);
  for (let k = 0; k < 8; k++) {
    const at = project(y, z, cam).y;
    const slope = (project(y + 0.5, z, cam).y - at) / 0.5;
    if (!(Math.abs(slope) > 1e-6)) break;
    const step = (at - target) / slope;
    y -= step;
    if (Math.abs(step) < 0.01) break;
  }
  return y;
}

/** Light direction (towards the lamp: up, a little left, in front), normalised. */
const LIGHT = (() => {
  const v = [-0.36, -0.78, 0.62];
  const n = Math.hypot(v[0]!, v[1]!, v[2]!);
  return v.map((c) => c / n) as [number, number, number];
})();

/**
 * Darkening (0 = fully lit, ~0.45 = in shadow) of a face whose local normal is `n`, on a book
 * turned by `yaw` and reclined by `recline` degrees. Ambient plus Lambert from one lamp.
 */
export function faceShade(n: readonly [number, number, number], yaw: number, recline = 0): number {
  const a = (yaw * Math.PI) / 180;
  const r = (recline * Math.PI) / 180;
  // The book turns first (rotateY(yaw)), then reclines about the screen's x axis (CSS matrices, y down).
  const x1 = n[0] * Math.cos(a) + n[2] * Math.sin(a);
  const z1 = -n[0] * Math.sin(a) + n[2] * Math.cos(a);
  const y2 = n[1] * Math.cos(r) - z1 * Math.sin(r);
  const z2 = n[1] * Math.sin(r) + z1 * Math.cos(r);
  const lambert = Math.max(0, x1 * LIGHT[0] + y2 * LIGHT[1] + z2 * LIGHT[2]);
  return clamp(1 - (0.58 + 0.5 * lambert), 0, 0.6);
}
