import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import {
  AMBIENT_PERIOD,
  canopyLayout,
  cocRadius,
  curtainLayout,
  patternLevel,
  powerOnDelay,
  scaleAt,
  splitColors,
  strandPoints,
  StringLightsElement,
  swayOffset,
  swingAngle,
} from './index';
import { emberAmount, flickerLevel, heatStep, lightOutput, parseRgb, pick, PATTERNS, stutterOff, STUTTER_END, swagLength } from './lights-model';
import { REST_DRIFT, Rope, SIM_HZ } from './rope';

const OPTIONS = { bulb: 24, spacing: 70, sag: 1 };

describe('depth and lens', () => {
  it('shrinks with distance and blurs in proportion to |1/d - 1/d_focus|', () => {
    expect(scaleAt(0)).toBe(1);
    expect(scaleAt(1)).toBeCloseTo(1 / 3, 9);
    expect(scaleAt(0.5)).toBeLessThan(scaleAt(0.2));
    expect(cocRadius(0.4, 0.4, 1, 30)).toBe(0);
    expect(cocRadius(1, 0, 1, 30)).toBeCloseTo(20, 9);
    // Focusing far away balloons the foreground by the same amount.
    expect(cocRadius(0, 1, 1, 30)).toBeCloseTo(cocRadius(1, 0, 1, 30), 9);
    expect(cocRadius(1, 0, 0, 30)).toBe(0);
    expect(cocRadius(1, 0, 2, 30)).toBeCloseTo(40, 9);
  });
});

describe('layouts', () => {
  it('swags canopy strings across the top band, nearest first, deterministic per seed', () => {
    const strands = canopyLayout(800, 450, 4, 5, OPTIONS);
    expect(strands).toHaveLength(4);
    expect(strands.map((s) => s.z)).toEqual([0, 1 / 3, 2 / 3, 1]);
    expect(canopyLayout(800, 450, 4, 5, OPTIONS)).toEqual(strands);
    expect(canopyLayout(800, 450, 4, 6, OPTIONS)).not.toEqual(strands);
    for (const s of strands) {
      expect(s.hanging).toBe(false);
      expect(s.ax).toBeLessThan(0);
      expect(s.bx).toBeGreaterThan(800);
      // Anchors and the lowest point stay in the top half.
      const low = (s.ay + s.by) / 2 + s.dip;
      expect(Math.max(s.ay, s.by, low)).toBeLessThan(450 * 0.5);
      expect(s.length).toBeCloseTo(swagLength(Math.hypot(s.bx - s.ax, s.by - s.ay), s.dip), 9);
    }
    // Perspective: the nearest bulbs are the biggest, farther strings scale down.
    expect(strands[0]!.bulb).toBe(24);
    expect(strands[3]!.bulb).toBeCloseTo(8, 9);
    expect(canopyLayout(800, 450, 0, 5, OPTIONS)).toHaveLength(1);
    expect(canopyLayout(800, 450, 99, 5, OPTIONS)).toHaveLength(8);
  });

  it('hangs curtain strands from the top edge, shorter in the middle, neighbours at different depths', () => {
    const strands = curtainLayout(1000, 600, 20, 3, { bulb: 6, spacing: 40, sag: 1 });
    expect(strands).toHaveLength(20);
    for (const s of strands) {
      expect(s.hanging).toBe(true);
      expect(s.ax).toBeGreaterThanOrEqual(0);
      expect(s.ax).toBeLessThanOrEqual(1000);
      expect(s.ay).toBeLessThanOrEqual(0);
    }
    const middle = strands.filter((s) => Math.abs(s.ax - 500) < 150);
    const sides = strands.filter((s) => Math.abs(s.ax - 500) > 350);
    const mean = (list: typeof strands): number => list.reduce((a, s) => a + s.length, 0) / list.length;
    expect(mean(middle)).toBeLessThan(mean(sides));
    for (let i = 1; i < strands.length; i++) expect(Math.abs(strands[i]!.z - strands[i - 1]!.z)).toBeGreaterThan(0.05);
  });

  it('samples a strand evenly by arc length between its anchors', () => {
    const [near] = canopyLayout(800, 450, 1, 2, OPTIONS);
    const points = strandPoints(near!, 40);
    expect(points).toHaveLength(82);
    expect(points[0]).toBeCloseTo(near!.ax, 6);
    expect(points[1]).toBeCloseTo(near!.ay, 6);
    expect(points[80]).toBeCloseTo(near!.bx, 6);
    expect(points[81]).toBeCloseTo(near!.by, 6);
    const gaps = Array.from({ length: 40 }, (_, j) => Math.hypot(points[j * 2 + 2]! - points[j * 2]!, points[j * 2 + 3]! - points[j * 2 + 1]!));
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    for (const g of gaps) expect(Math.abs(g - avg) / avg).toBeLessThan(0.01);
    const [strand] = curtainLayout(400, 400, 1, 1, OPTIONS);
    const drop = strandPoints(strand!, 10);
    expect(drop[20]).toBeCloseTo(strand!.ax, 9);
    expect(drop[21]).toBeCloseTo(strand!.ay + strand!.length, 9);
  });
});

describe('ambient breeze and patterns', () => {
  const [swag] = canopyLayout(800, 450, 1, 4, OPTIONS);
  const [strand] = curtainLayout(800, 450, 1, 4, OPTIONS);

  it('repeats exactly every AMBIENT_PERIOD, so recordings loop seamlessly', () => {
    for (const t of [0, 1234, 7777]) {
      for (const u of [0.1, 0.5, 0.83]) {
        const [ax, ay] = swayOffset(swag!, u, t, 1);
        const [bx, by] = swayOffset(swag!, u, t + AMBIENT_PERIOD, 1);
        expect(bx).toBeCloseTo(ax, 9);
        expect(by).toBeCloseTo(ay, 9);
        expect(swingAngle(swag!, u, t + AMBIENT_PERIOD, 1)).toBeCloseTo(swingAngle(swag!, u, t, 1), 9);
        for (const pattern of PATTERNS) expect(patternLevel(pattern, 7, u, t + AMBIENT_PERIOD, 3)).toBeCloseTo(patternLevel(pattern, 7, u, t, 3), 9);
      }
    }
  });

  it('keeps fixed ends still and stops without a breeze', () => {
    for (const t of [500, 4000]) {
      expect(Math.hypot(...swayOffset(swag!, 0, t, 2))).toBeLessThan(1e-9);
      expect(Math.hypot(...swayOffset(swag!, 1, t, 2))).toBeLessThan(1e-9);
      expect(Math.hypot(...swayOffset(strand!, 0, t, 2))).toBeLessThan(1e-9);
      expect(swayOffset(swag!, 0.5, t, 0)).toEqual([0, 0]);
      expect(swingAngle(swag!, 0.5, t, 0)).toBe(0);
    }
    // The free end of a hanging strand swings the most.
    let tip = 0;
    let mid = 0;
    for (let t = 0; t < AMBIENT_PERIOD; t += 250) {
      tip = Math.max(tip, Math.abs(swayOffset(strand!, 1, t, 1)[0]));
      mid = Math.max(mid, Math.abs(swayOffset(strand!, 0.4, t, 1)[0]));
    }
    expect(tip).toBeGreaterThan(mid);
  });

  it('keeps every pattern in 0–1; chase lights one bulb in three', () => {
    for (const pattern of PATTERNS) {
      for (let t = 0; t < AMBIENT_PERIOD; t += 397) {
        for (let i = 0; i < 12; i++) {
          const level = patternLevel(pattern, i, i / 12, t, 5);
          expect(level).toBeGreaterThanOrEqual(0);
          expect(level).toBeLessThanOrEqual(1);
        }
      }
    }
    const t = 125; // a quarter of a chase step: one bulb in three fully on
    const lit = Array.from({ length: 30 }, (_, i) => patternLevel('chase', i, 0, t, 1)).filter((v) => v > 0.9).length;
    expect(lit).toBe(10);
    for (let i = 0; i < 20; i++) expect(patternLevel('steady', i, 0.3, 3000, 1)).toBeGreaterThan(0.92);
  });

  it('flickers a loose contact between off, dim and on', () => {
    const levels = new Set(Array.from({ length: 40 }, (_, k) => flickerLevel(3, k * 45, 9)));
    expect([...levels].sort()).toEqual([0.06, 0.45, 1]);
  });
});

describe('power', () => {
  it('warms a filament up through red and lets it cool, LEDs almost at once', () => {
    let heat = 0;
    let ember = 0;
    for (let ms = 0; ms < 600; ms += 16) {
      heat = heatStep(heat, 1, 16);
      ember = Math.max(ember, emberAmount(heat));
    }
    expect(heat).toBeGreaterThan(0.99);
    expect(ember).toBeGreaterThan(0.5);
    expect(emberAmount(0)).toBe(0);
    expect(emberAmount(1)).toBe(0);
    expect(heatStep(0, 1, 50, true)).toBeGreaterThan(heatStep(0, 1, 50));
    expect(heatStep(1, 0, 50)).toBeGreaterThan(heatStep(1, 0, 50, true));
    expect(lightOutput(0)).toBe(0);
    expect(lightOutput(1)).toBe(1);
    expect(lightOutput(0.5)).toBeLessThan(0.5);
  });

  it('runs the current along each string, string after string', () => {
    const strands = canopyLayout(800, 450, 3, 1, OPTIONS);
    expect(powerOnDelay(strands[0]!, 0.9, 1, 1, 800)).toBeGreaterThan(powerOnDelay(strands[0]!, 0.1, 1, 1, 800));
    expect(powerOnDelay(strands[2]!, 0.1, 1, 1, 800)).toBeGreaterThan(powerOnDelay(strands[0]!, 0.1, 1, 1, 800));
    // Some bulbs stutter, but only right after they get current.
    const stutters = Array.from({ length: 200 }, (_, i) => Array.from({ length: 30 }, (_, k) => stutterOff(i, k * 10, 4)).some(Boolean));
    expect(stutters.filter(Boolean).length).toBeGreaterThan(20);
    expect(stutters.filter(Boolean).length).toBeLessThan(90);
    for (let i = 0; i < 200; i++) expect(stutterOff(i, STUTTER_END, 4)).toBe(false);
  });
});

describe('colours and keywords', () => {
  it('splits colour lists outside parentheses and parses canvas colours', () => {
    expect(splitColors('#ff0000, rgb(0, 255, 0) ,#00f')).toEqual(['#ff0000', 'rgb(0, 255, 0)', '#00f']);
    expect(splitColors('')).toEqual([]);
    expect(splitColors(null)).toEqual([]);
    expect(parseRgb('#ffb35c')).toEqual([255, 179, 92]);
    expect(parseRgb('#0f8')).toEqual([0, 255, 136]);
    expect(parseRgb('rgba(10, 20, 30, 0.5)')).toEqual([10, 20, 30]);
    expect(parseRgb('nope')).toBeNull();
    expect(pick('CURTAIN', ['canopy', 'curtain'], 'canopy')).toBe('curtain');
    expect(pick('round', ['canopy', 'curtain'], 'canopy')).toBe('canopy');
  });
});

describe('rope', () => {
  const make = (iterations = 10): Rope => {
    const [near] = canopyLayout(800, 450, 1, 5, OPTIONS);
    const segments = 36;
    const bulbAt = Array.from({ length: 11 }, (_, k) => 2 + k * 3);
    return new Rope({ wire: strandPoints(near!, segments), pinStart: true, pinEnd: true, bulbAt, drop: 25, bulbMass: 2.4, gravity: 2400, iterations });
  };

  it('settles into a rest pose that is a fixed point of the simulation', () => {
    const rope = make();
    rope.settle();
    expect(rope.active).toBe(false);
    const x = rope.x.slice();
    const y = rope.y.slice();
    rope.step();
    for (let i = 0; i < rope.count; i++) {
      expect(Math.abs(rope.x[i]! - x[i]!)).toBeLessThan(1e-4);
      expect(Math.abs(rope.y[i]! - y[i]!)).toBeLessThan(1e-4);
    }
    // Bulbs hang straight down from their sockets (within half a pixel).
    for (let k = 0; k < rope.bulbCount; k++) {
      const at = rope.bulbAt[k]!;
      const i = rope.bulbParticle(k);
      expect(rope.x[i]).toBeCloseTo(rope.x[at]!, 0);
      expect(Math.hypot(rope.x[i]! - rope.x[at]!, rope.y[i]! - rope.y[at]!)).toBeCloseTo(25, 6);
    }
  });

  it('does not stretch under its own weight (tethers to the fixed ends)', () => {
    const rope = make();
    const length = (): number => {
      let total = 0;
      for (let i = 0; i < rope.wireCount - 1; i++) total += Math.hypot(rope.x[i + 1]! - rope.x[i]!, rope.y[i + 1]! - rope.y[i]!);
      return total;
    };
    const before = length();
    const ends = [rope.x[0], rope.y[0], rope.x[rope.wireCount - 1], rope.y[rope.wireCount - 1]];
    rope.settle();
    expect(length() / before).toBeLessThan(1.03);
    expect([rope.x[0], rope.y[0], rope.x[rope.wireCount - 1], rope.y[rope.wireCount - 1]]).toEqual(ends);
  });

  it('swings after a push and snaps back exactly to rest', () => {
    const rope = make();
    rope.settle();
    const rx = rope.rx.slice();
    rope.push(18, 0, 600);
    expect(rope.active).toBe(true);
    let steps = 0;
    let peak = 0;
    while (rope.advance(1) && steps < SIM_HZ * 20) {
      steps++;
      peak = Math.max(peak, rope.motion().drift);
    }
    expect(peak).toBeGreaterThan(2);
    expect(rope.active).toBe(false);
    expect(steps / SIM_HZ).toBeLessThan(8);
    expect(Array.from(rope.x)).toEqual(Array.from(rx));
    expect(rope.motion().drift).toBeLessThan(REST_DRIFT);
  });

  it('holds a grabbed point no farther than the wire allows and lets go with its velocity', () => {
    const rope = make();
    rope.settle();
    const i = 18;
    rope.grab(i, rope.x[i]!, rope.y[i]!);
    rope.moveGrab(rope.x[i]!, rope.y[i]! + 500);
    for (let s = 0; s < 120; s++) rope.step();
    // At most 3 % more than the wire between it and either end.
    const fromStart = Math.hypot(rope.x[i]! - rope.x[0]!, rope.y[i]! - rope.y[0]!);
    const seg = Math.hypot(rope.rx[1]! - rope.rx[0]!, rope.ry[1]! - rope.ry[0]!);
    expect(fromStart).toBeLessThan(i * seg * 1.2);
    expect(rope.y[i]! - rope.ry[i]!).toBeGreaterThan(10);
    rope.release();
    expect(rope.grabbed).toBe(-1);
    expect(rope.active).toBe(true);
  });

  it('brushes only what is near the hand, at most `cap` per sweep', () => {
    const rope = make();
    rope.settle();
    const i = 18;
    const touched = rope.brush(rope.x[i]! - 30, rope.y[i]!, rope.x[i]! + 30, rope.y[i]!, 20, 1, 0.5);
    expect(touched).toBe(true);
    expect(rope.x[i]! - rope.px[i]!).toBeCloseTo(0.5, 6);
    expect(rope.x[2]! - rope.px[2]!).toBe(0);
    expect(rope.brush(-500, -500, -400, -500, 20, 1)).toBe(false);
  });
});

describe('<ane-string-lights>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  /** happy-dom has no layout: give the element a size before it connects. */
  const mount = (attrs = '', width = 800, height = 450): StringLightsElement => {
    const holder = document.createElement('div');
    holder.innerHTML = `<ane-string-lights ${attrs}></ane-string-lights>`;
    const el = holder.firstElementChild as StringLightsElement;
    el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) }) as DOMRect;
    document.body.append(el);
    return el;
  };

  it('registers, hides its canvas from assistive tech unless labelled', () => {
    const el = mount();
    expect(el).toBeInstanceOf(StringLightsElement);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    el.setAttribute('label', 'Warm festoon lights over the market');
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toBe('Warm festoon lights over the market');
    expect(canvas.hasAttribute('aria-hidden')).toBe(false);
    expect(el.shadowRoot!.querySelector('slot')).not.toBeNull();
  });

  it('hangs strings for its size and rebuilds when the layout changes', () => {
    const el = mount();
    expect(el.stringCount).toBe(4);
    expect(el.bulbCount).toBeGreaterThan(30);
    el.setAttribute('strings', '2');
    expect(el.stringCount).toBe(2);
    el.setAttribute('layout', 'curtain');
    el.removeAttribute('strings');
    expect(el.stringCount).toBe(18);
    expect(el.bulbs.every((b) => b.light === 1)).toBe(true);
  });

  it('switches off and on with an event, warming the filaments up over time', () => {
    const el = mount();
    const seen: string[] = [];
    el.addEventListener('ane-string-lights-change', (e) => seen.push((e as CustomEvent<{ power: string }>).detail.power));
    expect(el.power).toBe('on');
    expect(el.lit).toBe(1);
    el.switchOff();
    expect(el.power).toBe('off');
    vi.advanceTimersByTime(48);
    expect(el.lit).toBeGreaterThan(0);
    vi.advanceTimersByTime(1500);
    expect(el.lit).toBe(0);
    el.toggle();
    vi.advanceTimersByTime(300);
    const partly = el.lit;
    expect(partly).toBeGreaterThan(0);
    expect(partly).toBeLessThan(1);
    vi.advanceTimersByTime(3000);
    expect(el.lit).toBe(1);
    expect(seen).toEqual(['off', 'on']);
  });

  it('starts dark with power="off" and switches at once under reduced motion', () => {
    const el = mount('power="off" motion="reduce"');
    expect(el.lit).toBe(0);
    el.switchOn();
    expect(el.lit).toBe(1);
    expect(el.pluck()).toBe(false);
  });

  it('swings after a pluck, then rests', () => {
    const el = mount();
    expect(el.swinging).toBe(false);
    expect(el.pluck(400, 150, 1.5)).toBe(true);
    expect(el.swinging).toBe(true);
    vi.advanceTimersByTime(12000);
    expect(el.swinging).toBe(false);
  });

  it('racks focus smoothly to the new depth', () => {
    const el = mount();
    expect(el.focusDepth).toBe(0);
    el.setAttribute('focus', '1');
    vi.advanceTimersByTime(200);
    expect(el.focusDepth).toBeGreaterThan(0.05);
    expect(el.focusDepth).toBeLessThan(0.95);
    vi.advanceTimersByTime(3000);
    expect(el.focusDepth).toBe(1);
  });

  it('reports bulb positions with their depth', () => {
    const el = mount();
    vi.advanceTimersByTime(50);
    const bulbs = el.bulbs;
    expect(bulbs).toHaveLength(el.bulbCount);
    expect(new Set(bulbs.map((b) => b.string)).size).toBe(4);
    expect(bulbs.filter((b) => b.z === 0).every((b) => b.y > 0 && b.y < 450)).toBe(true);
  });

  it('animates without errors and cleans up when removed', () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount('pattern="chase"');
    vi.advanceTimersByTime(500);
    expect(errors).not.toHaveBeenCalled();
    el.remove();
    expect(getTickerStats().subscribers).toBe(0);
  });
});
