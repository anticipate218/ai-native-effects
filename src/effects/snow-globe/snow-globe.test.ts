import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import { SnowGlobeElement } from './index';
import { DRIFT, DRIFT_PERIOD, FLAKE_STRIDE, FREE, groundY, REST, SnowField, surfaceSampler, unproject, project, WALL, type Profile } from './snow-model';

const field = (options: Partial<ConstructorParameters<typeof SnowField>[0]> = {}): SnowField =>
  new SnowField({ count: 400, glitter: 0.1, ambient: 0.5, settle: 7, seed: 5, ...options });

/** Runs a field in 60 Hz frames. */
const run = (f: SnowField, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 60); i++) f.step(1 / 60);
};

const radius = (f: SnowField, i: number): number => Math.hypot(f.pos[i * 3]!, f.pos[i * 3 + 1]!, f.pos[i * 3 + 2]!);

/** A flat ledge and, separately, a wall. */
const LEDGE: Profile = {
  z: 0,
  points: [
    [-0.3, 0],
    [-0.29, 0.001],
    [-0.28, 0],
    [0.4, 0.5],
    [0.401, 0.1],
  ],
};

describe('snow model', () => {
  it('projects and unprojects the same point', () => {
    const [sx, sy] = project(0.3, -0.2, 0.5);
    const [x, y] = unproject(sx, sy, 0.5);
    expect(x).toBeCloseTo(0.3, 9);
    expect(y).toBeCloseTo(-0.2, 9);
  });

  it('puts every rest spot inside the glass, on the snow or on an object', () => {
    const f = field({ count: 800 });
    let drifters = 0;
    for (let i = 0; i < f.count; i++) {
      const [x, y, z] = [f.home[i * 3]!, f.home[i * 3 + 1]!, f.home[i * 3 + 2]!];
      if (f.drifter[i]) {
        drifters++;
        continue;
      }
      expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(WALL);
      expect(y).toBeGreaterThanOrEqual(groundY(x, z) - 1e-6);
      expect(f.mode[i]).toBe(REST);
    }
    expect(drifters).toBeGreaterThan(20);
    expect(f.settled).toBe(true);
    expect(f.airborne).toBe(0);
  });

  it('throws the snow up when shaken and never lets it out of the glass', () => {
    const f = field();
    f.shake(1);
    let highest = -1;
    for (let k = 0; k < 90; k++) {
      f.step(1 / 60);
      for (let i = 0; i < f.count; i++) {
        expect(radius(f, i)).toBeLessThanOrEqual(WALL + 1e-6);
        highest = Math.max(highest, f.pos[i * 3 + 1]!);
      }
    }
    expect(f.airborne).toBeGreaterThan(f.count * 0.6);
    expect(f.settled).toBe(false);
    // Well above the mound, all through the globe.
    expect(highest).toBeGreaterThan(0.6);
  });

  it('brings every flake back to exactly where it rested', () => {
    const f = field({ settle: 6 });
    const home = f.pos.slice();
    f.shake(1.2);
    run(f, 12);
    expect(f.energy).toBe(0);
    expect(f.settled).toBe(true);
    for (let i = 0; i < f.count; i++) {
      if (f.drifter[i]) {
        expect(f.mode[i]).toBe(DRIFT);
        continue;
      }
      expect(f.mode[i]).toBe(REST);
      expect([...f.pos.slice(i * 3, i * 3 + 3)]).toEqual([...home.slice(i * 3, i * 3 + 3)]);
    }
  });

  it('settles faster with a shorter settle time', () => {
    const quick = field({ settle: 3 });
    const slow = field({ settle: 14 });
    quick.shake(1);
    slow.shake(1);
    run(quick, 5);
    run(slow, 5);
    expect(quick.airborne).toBeLessThan(slow.airborne * 0.5);
  });

  it('does the same thing every time, however the frames are cut', () => {
    const a = field();
    const b = field();
    a.shake(0.8);
    b.shake(0.8);
    for (let i = 0; i < 90; i++) a.step(1 / 60);
    for (let i = 0; i < 45; i++) b.step(1 / 30);
    expect([...a.pos]).toEqual([...b.pos]);
    expect([...field({ seed: 6 }).home]).not.toEqual([...field().home]);
  });

  it('drifting flakes repeat every period', () => {
    const f = field();
    const i = f.drifter.indexOf(1);
    const a = f.path(i, 2.5);
    const b = f.path(i, 2.5 + DRIFT_PERIOD);
    a.forEach((v, k) => expect(b[k]).toBeCloseTo(v, 9));
    expect(field({ ambient: 0 }).drifter.includes(1)).toBe(false);
  });

  it('ignores a gentle push and answers a jolt', () => {
    const f = field();
    for (let i = 0; i < 60; i++) f.nudge(6, 0, 1 / 60);
    run(f, 0.5);
    expect(f.energy).toBe(0);
    expect(f.airborne).toBe(0);
    for (let i = 0; i < 30; i++) {
      f.nudge(i % 8 < 4 ? 200 : -200, 0, 1 / 60);
      f.step(1 / 60);
    }
    expect(f.energy).toBeGreaterThan(0.4);
    expect(f.airborne).toBeGreaterThan(50);
  });

  it('can stop all at once, or freeze a shaken picture', () => {
    const f = field();
    f.scatter();
    const up = f.airborne;
    expect(up).toBeGreaterThan(100);
    for (let i = 0; i < f.count; i++) expect(radius(f, i)).toBeLessThanOrEqual(WALL);
    f.calm();
    expect(f.airborne).toBe(0);
    expect(f.settled).toBe(true);
  });

  it('rests snow on flat ledges, not on jumps or walls', () => {
    const sample = surfaceSampler([LEDGE])!;
    let i = 0;
    const rnd = () => (i = (i * 9301 + 49297) % 233280) / 233280;
    for (let k = 0; k < 50; k++) {
      const [x, y, z] = sample(rnd);
      const [sx, sy] = project(x, y, z);
      expect(sx).toBeGreaterThanOrEqual(-0.301);
      expect(sx).toBeLessThanOrEqual(-0.279);
      expect(sy).toBeGreaterThan(-0.02);
      expect(sy).toBeLessThan(0.02);
    }
    expect(surfaceSampler([])).toBeNull();
    const f = field({ profiles: [LEDGE] });
    expect(f.home.some((v, k) => k % 3 === 1 && v > -0.03 && v < 0.03)).toBe(true);
  });

  it('packs every flake, back to front, for the renderer', () => {
    const f = field({ count: 300 });
    f.shake(1);
    run(f, 0.6);
    const out = new Float32Array(300 * FLAKE_STRIDE);
    const counts = f.pack(out, 100, [1, 1, 1], [1, 0.8, 0.4]);
    expect(counts).toHaveLength(4);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(300);
    for (let i = 0; i < 300; i++) {
      const o = i * FLAKE_STRIDE;
      expect(Math.abs(out[o]!)).toBeLessThan(1.1);
      expect(out[o + 2]!).toBeGreaterThanOrEqual(1);
      expect(out[o + 6]!).toBeGreaterThanOrEqual(0);
      expect(out[o + 6]!).toBeLessThanOrEqual(1);
    }
    expect(f.mode.includes(FREE)).toBe(true);
  });
});

describe('<ane-snow-globe>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  /** happy-dom has no layout: give the element a size before it connects. */
  const mount = (attrs = 'intro="false"', width = 360, height = 432): SnowGlobeElement => {
    const holder = document.createElement('div');
    holder.innerHTML = `<ane-snow-globe ${attrs}></ane-snow-globe>`;
    const el = holder.firstElementChild as SnowGlobeElement;
    el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) }) as DOMRect;
    document.body.append(el);
    return el;
  };

  const object = (el: SnowGlobeElement): HTMLElement => el.shadowRoot!.querySelector('.object')!;

  const pointer = (el: Element, type: string, x: number, y: number): void => {
    el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, bubbles: true }));
  };

  const events = (el: Element): string[] => {
    const seen: string[] = [];
    for (const name of ['shake', 'settle']) el.addEventListener(`ane-snow-globe-${name}`, () => seen.push(name));
    return seen;
  };

  it('is a named button that says what is inside', () => {
    const el = mount();
    expect(el).toBeInstanceOf(SnowGlobeElement);
    const globe = object(el);
    expect(globe.getAttribute('role')).toBe('button');
    expect(globe.tabIndex).toBe(0);
    expect(globe.getAttribute('aria-label')).toBe('Snow globe with a snowy cabin, engraved “Let it snow”. Press Enter to shake it.');
    el.setAttribute('figure', '2027');
    el.setAttribute('plate', '');
    expect(globe.getAttribute('aria-label')).toBe('Snow globe with “2027”. Press Enter to shake it.');
    el.setAttribute('label', 'Our winter');
    expect(globe.getAttribute('aria-label')).toBe('Our winter. Press Enter to shake it.');
    el.setAttribute('interactive', 'false');
    expect(globe.getAttribute('role')).toBe('img');
    expect(globe.hasAttribute('tabindex')).toBe(false);
    expect(el.shadowRoot!.querySelectorAll('canvas[aria-hidden="true"]')).toHaveLength(2);
    expect(el.flakeCount).toBe(900);
    el.setAttribute('flakes', '120');
    expect(el.flakeCount).toBe(120);
  });

  it('shakes from the keyboard or an assistive click, and settles again', () => {
    const el = mount('intro="false" settle="3"');
    const seen = events(el);
    vi.advanceTimersByTime(300);
    expect(el.settled).toBe(true);
    object(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(seen).toEqual(['shake']);
    expect(el.energy).toBeGreaterThan(0.9);
    vi.advanceTimersByTime(600);
    expect(el.airborne).toBeGreaterThan(300);
    vi.advanceTimersByTime(8000);
    expect(el.settled).toBe(true);
    expect(seen).toEqual(['shake', 'settle']);
    object(el).dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
    expect(seen).toEqual(['shake', 'settle', 'shake']);
    el.calm();
    expect(el.airborne).toBe(0);
    expect(el.energy).toBe(0);
  });

  it('gives itself one little swirl when first seen, unless asked not to', () => {
    const still = mount();
    const lively = mount('');
    vi.advanceTimersByTime(900);
    expect(still.airborne).toBe(0);
    expect(lively.airborne).toBeGreaterThan(100);
    expect(lively.energy).toBeLessThan(0.6);
  });

  it('follows the hand, shakes the snow when jerked about and drops back on the table', () => {
    const el = mount();
    const seen = events(el);
    const { x, y } = el.globe;
    pointer(el, 'pointerdown', x, y);
    expect(el.hasAttribute('data-drag')).toBe(true);
    pointer(el, 'pointermove', x, y - 70);
    vi.advanceTimersByTime(400);
    expect(el.offset.y).toBeCloseTo(-70, 0);
    for (let i = 0; i < 16; i++) {
      pointer(el, 'pointermove', x + (i % 2 ? 46 : -46), y - 70);
      vi.advanceTimersByTime(110);
    }
    expect(el.airborne).toBeGreaterThan(400);
    expect(seen).toEqual(['shake']);
    pointer(el, 'pointerup', x, y - 70);
    expect(el.hasAttribute('data-drag')).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(el.offset).toEqual({ x: 0, y: 0 });
    // Letting go after a drag is not another tap.
    expect(seen).toEqual(['shake']);
  });

  /** Frames of a chosen length, without the shared loop. */
  const tick = (el: SnowGlobeElement, ms: number): void => (el as unknown as { tick(delta: number): void }).tick(ms);

  /**
   * The same hand, seen by a fast or a slow device: up, a few side-to-side swings and let go. The mouse
   * reports every 8 ms; a frame gets everything that happened since the one before.
   */
  const jerk = (frameMs: number, { swings = 5, reach = 46, coalesced = false } = {}) => {
    const el = mount('intro="false" settle="3"');
    const seen = events(el);
    const { x, y } = el.globe;
    pointer(el, 'pointerdown', x, y);
    const hand = (t: number): [number, number] => {
      const s = (t - 300) / 250;
      return [x + (s > 0 && s < swings ? reach * Math.sin(s * Math.PI * 2) : 0), y - Math.min(t / 300, 1) * 60];
    };
    let sampled = 0;
    let peak = 0;
    let force = 0;
    for (let t = frameMs; t < 300 + swings * 250 + 200; t += frameMs) {
      const samples: Array<[number, number]> = [];
      for (; sampled <= t; sampled += 8) samples.push(hand(sampled));
      if (coalesced) {
        const all = samples.map(([clientX, clientY]) => new PointerEvent('pointermove', { clientX, clientY, pointerId: 1 }));
        const last = all[all.length - 1]!;
        Object.defineProperty(last, 'getCoalescedEvents', { value: () => all });
        el.dispatchEvent(last);
      } else {
        for (const [px, py] of samples) pointer(el, 'pointermove', px, py);
      }
      tick(el, frameMs);
      peak = Math.max(peak, el.airborne);
      force = Math.max(force, el.energy);
    }
    pointer(el, 'pointerup', x, y - 60);
    for (let t = 0; t < 9000; t += frameMs) tick(el, frameMs);
    const result = { seen: [...seen], peak, force, settled: el.settled };
    el.remove();
    return result;
  };

  it('shakes the same however slowly the frames come', () => {
    const fast = jerk(1000 / 60);
    expect(fast.seen).toEqual(['shake', 'settle']);
    expect(fast.peak).toBeGreaterThan(400);
    for (const frame of [1000 / 30, 1000 / 12, 100]) {
      for (const coalesced of [false, true]) {
        const slow = jerk(frame, { coalesced });
        expect(slow.seen).toEqual(['shake', 'settle']);
        expect(slow.settled).toBe(true);
        expect(slow.peak).toBeGreaterThan(fast.peak * 0.85);
        expect(slow.peak).toBeLessThan(fast.peak * 1.15);
      }
    }
  });

  it('reports a shake once enough snow is up, and stays quiet for a gentle carry', () => {
    for (const frame of [1000 / 60, 100]) {
      // A slow, small wave of the hand moves nothing.
      const carried = jerk(frame, { swings: 2, reach: 8 });
      expect(carried.peak).toBe(0);
      expect(carried.seen).toEqual([]);
      // A longer, gentler shake never jolts hard, yet half the snow ends up in the water: one shake, one settle.
      const gentle = jerk(frame, { swings: 8, reach: 24 });
      expect(gentle.force).toBeLessThan(0.5);
      expect(gentle.peak).toBeGreaterThan(400);
      expect(gentle.seen).toEqual(['shake', 'settle']);
    }
  });

  it('keeps the globe inside its box however far it is pulled', () => {
    const el = mount();
    const { x, y, radius: r } = el.globe;
    pointer(el, 'pointerdown', x, y);
    pointer(el, 'pointermove', x + 900, y - 900);
    vi.advanceTimersByTime(600);
    expect(el.globe.x + r * 1.02).toBeLessThanOrEqual(360 + 0.5);
    expect(el.globe.y - r * 1.02).toBeGreaterThanOrEqual(-0.5);
    pointer(el, 'pointermove', x, y + 900);
    vi.advanceTimersByTime(900);
    // The table is solid.
    expect(el.offset.y).toBeLessThanOrEqual(0);
    pointer(el, 'pointercancel', x, y);
  });

  it('takes a tap as a shake and ignores presses beside the globe', () => {
    const el = mount();
    const seen = events(el);
    pointer(el, 'pointerdown', 6, 6);
    pointer(el, 'pointerup', 6, 6);
    expect(seen).toEqual([]);
    const { x, y } = el.globe;
    pointer(el, 'pointerdown', x, y);
    pointer(el, 'pointerup', x, y);
    expect(seen).toEqual(['shake']);
  });

  it('under reduced motion shows stills: nothing drifts, drags or falls', () => {
    const el = mount('motion="reduce"');
    vi.advanceTimersByTime(600);
    const frames = el.frames;
    vi.advanceTimersByTime(600);
    expect(el.frames).toBe(frames);
    expect(el.airborne).toBe(0);
    const { x, y } = el.globe;
    pointer(el, 'pointerdown', x, y);
    pointer(el, 'pointermove', x + 40, y - 40);
    vi.advanceTimersByTime(300);
    expect(el.offset).toEqual({ x: 0, y: 0 });
    pointer(el, 'pointerup', x + 40, y - 40);
    el.shake();
    const up = el.airborne;
    expect(up).toBeGreaterThan(100);
    vi.advanceTimersByTime(3000);
    expect(el.airborne).toBe(up);
  });

  it('freezes at speed 0 and releases the shared loop when removed', () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount('intro="false" speed="0"');
    el.shake();
    const up = el.airborne;
    vi.advanceTimersByTime(1000);
    expect(el.airborne).toBe(up);
    el.remove();
    expect(getTickerStats().subscribers).toBe(0);
    document.body.append(el);
    vi.advanceTimersByTime(100);
    expect(el.flakeCount).toBe(900);
    el.remove();
    expect(errors).not.toHaveBeenCalled();
  });
});
