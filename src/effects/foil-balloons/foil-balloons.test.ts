import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import { GLYPHS, glyphKey, glyphWidth, parseBalloonText, STROKE } from './balloon-font';
import { CELL, layoutBalloons, textureHeight } from './balloon-layout';
import { FoilBalloonsElement } from './index';
import { buildBalloon, crease, findAnchor, nearestOutside, softCap, solveDome, valueNoise } from './inflate';
import { knotGeometry, Ribbon, RIBBON_STRIDE } from './ribbon';

describe('balloon alphabet', () => {
  it('splits lines, upper-cases, maps aliases and caps the number of balloons', () => {
    expect(parseBalloonText('lo ve|♥')).toEqual([['L', 'O', ' ', 'V', 'E'], ['♥']]);
    expect(parseBalloonText('❤️<*\n☆')).toEqual([['♥', '♥', '★'], ['★']]);
    expect(parseBalloonText('  2027  ')).toEqual([['2', '0', '2', '7']]);
    expect(parseBalloonText('|')).toEqual([]);
    expect(parseBalloonText('ABCDEFGHIJ|KLMNOPQRST').flat()).toHaveLength(16);
    expect(glyphKey('a')).toBe('A');
    expect(glyphKey('福')).toBe('福');
    expect(glyphWidth('福')).toBe(88);
  });

  it('draws every digit, letter and symbol from its own path', () => {
    for (const key of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ!?-+&♥★') {
      expect(GLYPHS[key], key).toBeDefined();
      expect(GLYPHS[key]!.d.startsWith('M'), key).toBe(true);
    }
    expect(STROKE).toBeGreaterThan(20);
  });
});

describe('layout', () => {
  const options = { gap: 5, tail: 0.25, seed: 3 };

  it('centres a line in the space above the ribbons, deterministically', () => {
    const placed = layoutBalloons([['2', '0', '2', '7']], 800, 314, options);
    expect(placed.map((p) => p.key)).toEqual(['2', '0', '2', '7']);
    for (const p of placed) {
      expect(p.x - p.hw).toBeGreaterThanOrEqual(0);
      expect(p.x + p.hw).toBeLessThanOrEqual(800);
      expect(p.y - p.hh).toBeGreaterThanOrEqual(0);
      expect(p.y + (p.unit * (100 + STROKE)) / 2).toBeLessThanOrEqual(314 * 0.75 + 4);
      expect(p.hh).toBeCloseTo((CELL / 2) * p.unit, 9);
    }
    expect(placed[0]!.x).toBeLessThan(placed[1]!.x);
    expect((placed[0]!.x - placed[0]!.hw + placed[3]!.x + placed[3]!.hw) / 2).toBeCloseTo(400, -1);
    expect(layoutBalloons([['2', '0', '2', '7']], 800, 314, options)).toEqual(placed);
    expect(layoutBalloons([['2', '0', '2', '7']], 800, 314, { ...options, seed: 4 })).not.toEqual(placed);
  });

  it('stacks lines and shrinks to fit a narrow box', () => {
    const two = layoutBalloons([['H', 'I'], ['Y', 'O', 'U']], 600, 400, options);
    expect(two[2]!.y).toBeGreaterThan(two[0]!.y + 50);
    const wide = layoutBalloons([['2', '0', '2', '7']], 800, 400, options);
    const narrow = layoutBalloons([['2', '0', '2', '7']], 320, 400, options);
    expect(narrow[0]!.unit).toBeLessThan(wide[0]!.unit);
    expect(layoutBalloons([], 800, 400, options)).toEqual([]);
  });

  it('steps texture heights so small resizes reuse surfaces', () => {
    expect(textureHeight(100, 1)).toBe(128);
    expect(textureHeight(127, 1)).toBe(128);
    expect(textureHeight(20, 1)).toBe(96);
    expect(textureHeight(900, 1.5)).toBe(352);
  });
});

describe('inflation', () => {
  it('finds the exact nearest outside texel', () => {
    const w = 17;
    const h = 13;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = valueNoise(i % w / 2.3, Math.floor(i / w) / 2.3, 9) > 0.42 ? 1 : 0;
    const { dist, index } = nearestOutside(mask, w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let best = Infinity;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!mask[j * w + i]) best = Math.min(best, Math.hypot(i - x, j - y));
        const i = y * w + x;
        expect(dist[i]).toBeCloseTo(best, 4);
        const n = index[i]!;
        expect(mask[n]).toBe(0);
        expect(Math.hypot((n % w) - x, Math.floor(n / w) - y)).toBeCloseTo(best, 4);
      }
    }
  });

  it('rounds a straight tube into a half circle', () => {
    const w = 121;
    const h = 41;
    const mask = new Uint8Array(w * h);
    for (let y = 10; y <= 30; y++) for (let x = 1; x < w - 1; x++) mask[y * w + x] = 1;
    const u = solveDome(mask, w, h);
    const r = 11; // from the middle row to the first row outside
    const height = (y: number): number => Math.sqrt(u[y * w + 60]!);
    expect(height(20)).toBeCloseTo(r, 0);
    expect(height(20 - 6)).toBeCloseTo(Math.sqrt(r * r - 36), 0);
    expect(height(9)).toBe(0);
  });

  it('keeps small shapes round and flattens large ones', () => {
    expect(softCap(3, 10, 16)).toBe(3);
    expect(softCap(10, 10, 16)).toBe(10);
    expect(softCap(100, 10, 16)).toBeLessThanOrEqual(16);
    expect(softCap(100, 10, 16)).toBeGreaterThan(15);
  });

  it('builds a balloon with a sealed edge, outward slopes, a shadow and a knot point', () => {
    const w = 90;
    const h = 70;
    const coverage = new Float32Array(w * h);
    for (let y = 15; y < 55; y++) for (let x = 15; x < 75; x++) coverage[y * w + x] = 1;
    const map = buildBalloon(coverage, w, h, { scale: 2, radius: 13.5, seed: 4 });
    expect(map.slopes).toHaveLength(w * h * 4);
    expect(map.slopes.every(Number.isFinite)).toBe(true);
    expect(map.surface.every(Number.isFinite)).toBe(true);
    const at = (x: number, y: number, c: number): number => map.slopes[(y * w + x) * 4 + c]!;
    const flange = (x: number, y: number): number => map.surface[(y * w + x) * 4 + 2]!;
    // Rises from each side towards the middle.
    expect(at(23, 35, 0)).toBeGreaterThan(0.2);
    expect(at(66, 35, 0)).toBeLessThan(-0.2);
    expect(at(45, 23, 1)).toBeGreaterThan(0.2);
    expect(at(45, 46, 1)).toBeLessThan(-0.2);
    expect(Math.abs(at(45, 35, 0))).toBeLessThan(0.1);
    expect(flange(16, 35)).toBeGreaterThan(0.9);
    expect(flange(45, 35)).toBe(0);
    expect(map.surface[(35 * w + 45) * 4 + 3]).toBe(1);
    expect(Math.max(...map.shadow.data)).toBeGreaterThan(200);
    expect(map.shadow.data[0]).toBe(0);
    expect(map.shadow.scale[0]).toBeGreaterThan(1);
    expect(map.anchor[1]).toBeCloseTo(54.5 / h, 2);
    expect(map.hit.width).toBe(23);
  });

  it('ties the ribbon to the lowest point near the middle', () => {
    const w = 40;
    const h = 40;
    const coverage = new Float32Array(w * h);
    // A "7": a bar across the top and a leg that ends left of centre.
    for (let x = 5; x < 35; x++) coverage[5 * w + x] = 1;
    for (let y = 5; y < 36; y++) coverage[y * w + 14] = 1;
    const [u, v] = findAnchor(coverage, w, h);
    expect(u).toBeCloseTo(14.5 / w, 6);
    expect(v).toBeCloseTo(35.5 / h, 6);
    expect(findAnchor(new Float32Array(w * h), w, h)).toEqual([0.5, 0.95]);
  });

  it('noise and creases are deterministic and bounded', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37;
      const y = i * 0.11;
      const n = valueNoise(x, y, 7);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      expect(crease(x, y, 7)).toBeGreaterThanOrEqual(0);
    }
    expect(valueNoise(3.2, 4.8, 1)).toBe(valueNoise(3.2, 4.8, 1));
  });
});

describe('ribbon', () => {
  it('hangs below its knot and keeps its length while the knot moves', () => {
    const ribbon = new Ribbon(92, 1.3, 14);
    ribbon.reset(100, 50);
    expect(ribbon.x[0]).toBe(100);
    expect(ribbon.y[0]).toBe(50);
    for (let i = 1; i < ribbon.points; i++) expect(ribbon.y[i]).toBeGreaterThan(ribbon.y[i - 1]!);
    for (let step = 0; step < 90; step++) ribbon.step(100 + Math.sin(step / 9) * 20, 50, 1 / 60);
    const segment = ribbon.length / (ribbon.points - 1);
    for (let i = 1; i < ribbon.points; i++) {
      expect(Math.hypot(ribbon.x[i]! - ribbon.x[i - 1]!, ribbon.y[i]! - ribbon.y[i - 1]!) / segment).toBeCloseTo(1, 4);
    }
    // Left alone, it comes to rest.
    for (let step = 0; step < 600; step++) ribbon.step(100, 50, 1 / 60);
    expect(ribbon.speed()).toBeLessThan(0.02);
  });

  it('writes a two-sided strip and a knot', () => {
    const ribbon = new Ribbon(80, 0.4, 10);
    ribbon.reset(0, 0);
    const data = new Float32Array((ribbon.points * 2 + 4) * RIBBON_STRIDE);
    const count = ribbon.geometry(data, 0, [255, 200, 100], 6);
    expect(count).toBe(ribbon.points * 2);
    expect(data[2]!).toBeLessThan(0);
    expect(data[RIBBON_STRIDE + 2]!).toBeGreaterThan(0);
    expect(knotGeometry(data, count, 10, 20, 5, [255, 200, 100])).toBe(4);
    for (const v of data) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('<ane-foil-balloons>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  /** happy-dom has no layout: give the element a size before it connects. */
  const mount = (attrs = '', width = 800, height = 450): FoilBalloonsElement => {
    const holder = document.createElement('div');
    holder.innerHTML = `<ane-foil-balloons ${attrs}></ane-foil-balloons>`;
    const el = holder.firstElementChild as FoilBalloonsElement;
    el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) }) as DOMRect;
    document.body.append(el);
    return el;
  };

  const states = (el: FoilBalloonsElement): string[] => {
    const seen: string[] = [];
    el.addEventListener('ane-foil-balloons-change', (e) => seen.push((e as CustomEvent<{ state: string }>).detail.state));
    return seen;
  };

  const pointer = (el: Element, type: string, x: number, y: number): void => {
    el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, bubbles: true }));
  };

  it('is an image named after its text, and lists its balloons', () => {
    const el = mount('text="hi|2027"');
    expect(el).toBeInstanceOf(FoilBalloonsElement);
    const art = el.shadowRoot!.querySelector('.art')!;
    expect(art.getAttribute('role')).toBe('img');
    expect(art.getAttribute('aria-label')).toBe('hi 2027 in foil balloons');
    expect(el.shadowRoot!.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true');
    el.setAttribute('label', 'Twenty twenty-seven');
    expect(art.getAttribute('aria-label')).toBe('Twenty twenty-seven');
    expect(el.balloons.map((b) => b.char)).toEqual(['H', 'I', '2', '0', '2', '7']);
    expect(el.balloons[0]!.width).toBeGreaterThan(0);
  });

  it('puffs up one balloon after another when first shown', () => {
    const el = mount();
    const seen = states(el);
    expect(el.state).toBe('inflating');
    expect(el.inflation).toBe(0);
    vi.advanceTimersByTime(700);
    expect(el.inflation).toBeGreaterThan(0.05);
    expect(el.inflation).toBeLessThan(0.9);
    vi.advanceTimersByTime(2600);
    expect(el.state).toBe('inflated');
    expect(seen).toEqual(['inflated']);
  });

  it('lets the air out and blows it back, reporting each end', () => {
    const el = mount('intro="false"');
    const seen = states(el);
    expect(el.state).toBe('inflated');
    el.deflate();
    expect(el.state).toBe('deflating');
    vi.advanceTimersByTime(2500);
    expect(el.state).toBe('deflated');
    expect(el.inflation).toBe(0);
    el.toggle();
    vi.advanceTimersByTime(2500);
    expect(el.state).toBe('inflated');
    expect(seen).toEqual(['deflated', 'inflated']);
  });

  it('keeps going when asked for what it is already doing', () => {
    const a = mount();
    const b = mount();
    vi.advanceTimersByTime(900);
    b.inflate();
    vi.advanceTimersByTime(500);
    expect(b.inflation).toBeCloseTo(a.inflation, 6);
  });

  it('switches at once under reduced motion', () => {
    const el = mount('motion="reduce"');
    const seen = states(el);
    expect(el.state).toBe('inflated');
    el.deflate();
    expect(el.state).toBe('deflated');
    el.inflate();
    expect(el.inflation).toBe(1);
    expect(seen).toEqual(['deflated', 'inflated']);
  });

  it('pokes on a click, not on a drag or when interaction is off', () => {
    const el = mount('intro="false"');
    const poked: string[] = [];
    el.addEventListener('ane-foil-balloons-poke', (e) => poked.push((e as CustomEvent<{ char: string }>).detail.char));
    const zero = el.balloons[1]!;
    pointer(el, 'pointerdown', zero.x, zero.y);
    pointer(el, 'pointerup', zero.x, zero.y);
    expect(poked).toEqual(['0']);
    const seven = el.balloons[3]!;
    pointer(el, 'pointerdown', seven.x, seven.y);
    pointer(el, 'pointermove', seven.x - 60, seven.y + 10);
    vi.advanceTimersByTime(200);
    expect(el.balloons[3]!.x).toBeLessThan(seven.x - 20);
    pointer(el, 'pointerup', seven.x - 60, seven.y + 10);
    expect(poked).toEqual(['0']);
    vi.advanceTimersByTime(6000);
    el.setAttribute('interactive', 'false');
    pointer(el, 'pointerdown', zero.x, zero.y);
    pointer(el, 'pointerup', zero.x, zero.y);
    expect(poked).toEqual(['0']);
  });

  it('stops a hauled or flung balloon at the frame', () => {
    const el = mount('intro="false"');
    const seven = el.balloons[3]!;
    const right = (): number => el.balloons[3]!.x + el.balloons[3]!.width / 2;
    pointer(el, 'pointerdown', seven.x, seven.y);
    pointer(el, 'pointermove', seven.x + 500, seven.y);
    vi.advanceTimersByTime(500);
    expect(el.balloons[3]!.x).toBeGreaterThan(seven.x + 8);
    expect(right()).toBeLessThanOrEqual(800);
    // Pulled far inward and let go, the spring overshoots towards the edge.
    pointer(el, 'pointermove', seven.x - 200, seven.y);
    vi.advanceTimersByTime(500);
    pointer(el, 'pointerup', seven.x - 200, seven.y);
    let furthest = 0;
    for (let i = 0; i < 40; i++) {
      vi.advanceTimersByTime(32);
      furthest = Math.max(furthest, right());
    }
    expect(furthest).toBeGreaterThan(seven.x + seven.width / 2 + 8);
    expect(furthest).toBeLessThanOrEqual(800);
  });

  it('puffs up only the characters that changed', () => {
    const el = mount('intro="false"');
    el.setAttribute('text', '2028');
    expect(el.balloons.map((b) => b.char)).toEqual(['2', '0', '2', '8']);
    expect(el.inflation).toBeCloseTo(0.75, 6);
    expect(el.state).toBe('inflating');
    vi.advanceTimersByTime(2000);
    expect(el.state).toBe('inflated');
  });

  it('cleans up when removed', () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount();
    vi.advanceTimersByTime(500);
    el.remove();
    expect(getTickerStats().subscribers).toBe(0);
    expect(errors).not.toHaveBeenCalled();
  });
});
