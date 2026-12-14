/**
 * Arc-length parameterised rounded rectangle, walked clockwise from the start of the top edge.
 * `at(s)` maps a distance along the outline to a point + unit tangent, so anything moving at a
 * constant `ds/dt` moves at constant on-screen speed, corners included.
 */

export interface PathPoint {
  x: number;
  y: number;
  /** Unit tangent (direction of travel). */
  tx: number;
  ty: number;
}

type SegmentInit =
  | { kind: 'line'; len: number; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'arc'; len: number; cx: number; cy: number; r: number; a0: number };

type Segment = SegmentInit & { start: number };

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;

/** Wraps `s` into `[0, length)`. */
export function wrap(s: number, length: number): number {
  if (length <= 0) return 0;
  const m = s % length;
  return m < 0 ? m + length : m;
}

/** Shortest signed distance from `from` to `to` on a loop of `length` (in `[-length/2, length/2]`). */
export function loopDelta(from: number, to: number, length: number): number {
  if (length <= 0) return 0;
  let d = wrap(to - from, length);
  if (d > length / 2) d -= length;
  return d;
}

export class RoundRectPath {
  readonly length: number;
  readonly radius: number;
  #segments: Segment[] = [];

  constructor(x: number, y: number, w: number, h: number, radius: number) {
    w = Math.max(0, w);
    h = Math.max(0, h);
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    this.radius = r;
    const arc = HALF_PI * r;
    const segs: SegmentInit[] = [
      { kind: 'line', len: w - 2 * r, x0: x + r, y0: y, x1: x + w - r, y1: y },
      { kind: 'arc', len: arc, cx: x + w - r, cy: y + r, r, a0: -HALF_PI },
      { kind: 'line', len: h - 2 * r, x0: x + w, y0: y + r, x1: x + w, y1: y + h - r },
      { kind: 'arc', len: arc, cx: x + w - r, cy: y + h - r, r, a0: 0 },
      { kind: 'line', len: w - 2 * r, x0: x + w - r, y0: y + h, x1: x + r, y1: y + h },
      { kind: 'arc', len: arc, cx: x + r, cy: y + h - r, r, a0: HALF_PI },
      { kind: 'line', len: h - 2 * r, x0: x, y0: y + h - r, x1: x, y1: y + r },
      { kind: 'arc', len: arc, cx: x + r, cy: y + r, r, a0: Math.PI },
    ];
    let start = 0;
    for (const seg of segs) {
      if (seg.len <= 1e-9) continue;
      this.#segments.push({ ...seg, start } as Segment);
      start += seg.len;
    }
    this.length = start;
  }

  /** Point and tangent at arc length `s` (wrapped onto the loop). */
  at(s: number): PathPoint {
    const segs = this.#segments;
    if (!segs.length) return { x: 0, y: 0, tx: 1, ty: 0 };
    s = wrap(s, this.length);
    let seg = segs[segs.length - 1]!;
    for (const candidate of segs) {
      if (s < candidate.start + candidate.len) {
        seg = candidate;
        break;
      }
    }
    const u = Math.min(1, Math.max(0, (s - seg.start) / seg.len));
    if (seg.kind === 'line') {
      const dx = seg.x1 - seg.x0;
      const dy = seg.y1 - seg.y0;
      return { x: seg.x0 + dx * u, y: seg.y0 + dy * u, tx: dx / seg.len, ty: dy / seg.len };
    }
    const a = seg.a0 + u * HALF_PI;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    // Clockwise in screen space (y down) means increasing angle; tangent is (-sin, cos).
    return { x: seg.cx + seg.r * c, y: seg.cy + seg.r * sn, tx: -sn, ty: c };
  }

  /** Arc length of the outline point closest to (`px`, `py`). */
  nearest(px: number, py: number): number {
    let best = 0;
    let bestDist = Infinity;
    for (const seg of this.#segments) {
      let s: number;
      let qx: number;
      let qy: number;
      if (seg.kind === 'line') {
        const dx = seg.x1 - seg.x0;
        const dy = seg.y1 - seg.y0;
        const u = Math.min(1, Math.max(0, ((px - seg.x0) * dx + (py - seg.y0) * dy) / (seg.len * seg.len)));
        qx = seg.x0 + dx * u;
        qy = seg.y0 + dy * u;
        s = seg.start + u * seg.len;
      } else {
        let d = wrap(Math.atan2(py - seg.cy, px - seg.cx) - seg.a0, TAU);
        if (d > HALF_PI) d = d - HALF_PI < TAU - d ? HALF_PI : 0;
        const a = seg.a0 + d;
        qx = seg.cx + seg.r * Math.cos(a);
        qy = seg.cy + seg.r * Math.sin(a);
        s = seg.start + (d / HALF_PI) * seg.len;
      }
      const dist = (qx - px) ** 2 + (qy - py) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = s;
      }
    }
    return wrap(best, this.length);
  }
}
