import { describe, expect, it } from 'vitest';
import { loopDelta, RoundRectPath, wrap } from './path';

describe('RoundRectPath', () => {
  it('has the perimeter of a rounded rectangle', () => {
    const p = new RoundRectPath(0, 0, 200, 100, 20);
    expect(p.length).toBeCloseTo(2 * (160 + 60) + 2 * Math.PI * 20, 6);
  });

  it('clamps the radius to half the shorter side', () => {
    const p = new RoundRectPath(0, 0, 100, 40, 999);
    expect(p.radius).toBe(20);
    expect(p.length).toBeCloseTo(2 * 60 + 2 * Math.PI * 20, 6);
  });

  it('handles a zero radius (sharp rectangle)', () => {
    const p = new RoundRectPath(0, 0, 100, 50, 0);
    expect(p.length).toBeCloseTo(300, 6);
    expect(p.at(100)).toMatchObject({ x: 100, y: 0 });
  });

  it('starts at the top edge and walks clockwise', () => {
    const p = new RoundRectPath(0, 0, 200, 100, 20);
    const a = p.at(0);
    expect(a.x).toBeCloseTo(20);
    expect(a.y).toBeCloseTo(0);
    expect(a.tx).toBeCloseTo(1);
    expect(a.ty).toBeCloseTo(0);
    // Past the top edge and the first corner: on the right edge heading down.
    const b = p.at(160 + (Math.PI / 2) * 20 + 10);
    expect(b.x).toBeCloseTo(200);
    expect(b.y).toBeCloseTo(30);
    expect(b.ty).toBeCloseTo(1);
  });

  it('moves at constant on-screen speed, corners included', () => {
    const p = new RoundRectPath(0, 0, 240, 120, 30);
    const step = 0.5;
    let prev = p.at(0);
    for (let s = step; s < p.length; s += step) {
      const cur = p.at(s);
      const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      // Chord vs arc on a 30px radius: well within 0.1 % for a 0.5px step.
      expect(Math.abs(d - step)).toBeLessThan(step * 1e-3);
      prev = cur;
    }
  });

  it('keeps tangents unit length', () => {
    const p = new RoundRectPath(0, 0, 240, 120, 30);
    for (let s = 0; s < p.length; s += 7) {
      const { tx, ty } = p.at(s);
      expect(Math.hypot(tx, ty)).toBeCloseTo(1, 9);
    }
  });

  it('wraps arc lengths outside the loop', () => {
    const p = new RoundRectPath(0, 0, 200, 100, 20);
    expect(p.at(p.length + 5)).toEqual(p.at(5));
    expect(p.at(-5).x).toBeCloseTo(p.at(p.length - 5).x);
  });

  it('finds the nearest outline point (round trip)', () => {
    const p = new RoundRectPath(10, 10, 240, 120, 30);
    for (let s = 0; s < p.length; s += 11) {
      const { x, y, tx, ty } = p.at(s);
      // Push the probe outward along the normal (tx, ty) rotated -90°: (ty, -tx).
      const probe = p.nearest(x + ty * 15, y - tx * 15);
      expect(Math.abs(loopDelta(s, probe, p.length))).toBeLessThan(1e-6);
    }
  });

  it('maps far-away points to the closest side', () => {
    const p = new RoundRectPath(0, 0, 200, 100, 20);
    expect(p.at(p.nearest(100, -500))).toMatchObject({ x: 100, y: 0 });
    expect(p.at(p.nearest(900, 50)).x).toBeCloseTo(200);
  });
});

describe('wrap / loopDelta', () => {
  it('wraps into [0, length)', () => {
    expect(wrap(-1, 10)).toBe(9);
    expect(wrap(25, 10)).toBe(5);
    expect(wrap(3, 0)).toBe(0);
  });

  it('takes the short way round', () => {
    expect(loopDelta(1, 9, 10)).toBe(-2);
    expect(loopDelta(9, 1, 10)).toBe(2);
    expect(loopDelta(2, 4, 10)).toBe(2);
  });
});
