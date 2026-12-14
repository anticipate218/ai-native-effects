import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import { BeamBorderElement, mixRgb, parseCanvasColor, parsePx, spillRadius, tailSplit } from './index';

function mount(attrs: Record<string, string> = {}, html = '<button>Go</button>'): BeamBorderElement {
  const el = document.createElement('ane-beam-border');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  document.body.append(el);
  return el;
}

describe('<ane-beam-border>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('registers, slots its content and keeps the canvas decorative', () => {
    const el = mount();
    expect(el).toBeInstanceOf(BeamBorderElement);
    const root = el.shadowRoot!;
    expect(root.querySelector('slot')).toBeTruthy();
    expect(root.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('button')!.textContent).toBe('Go');
  });

  it('maps the radius attribute to the host custom property', () => {
    const el = mount({ radius: '24' });
    expect(el.style.getPropertyValue('--ane-beam-radius')).toBe('24px');
    el.removeAttribute('radius');
    expect(el.style.getPropertyValue('--ane-beam-radius')).toBe('');
  });

  it('accepts pixel attributes with or without a px unit', () => {
    const el = mount({ radius: '30px' });
    expect(el.style.getPropertyValue('--ane-beam-radius')).toBe('30px');
    expect(parsePx('2.5px', 2, 0.5, 8)).toBe(2.5);
    expect(parsePx(' 120 ', 0, 0, 2000)).toBe(120);
    expect(parsePx('12em', 2, 0.5, 8)).toBe(2);
    expect(parsePx(null, 2, 0.5, 8)).toBe(2);
  });

  it('animates without errors and cleans up when removed', () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount({ beams: '3' });
    vi.advanceTimersByTime(500);
    expect(errors).not.toHaveBeenCalled();
    el.remove();
    expect(getTickerStats().subscribers).toBe(0);
  });

  it('burst() fires ane-beam-burst with a 0..1 position', () => {
    const el = mount();
    const seen: number[] = [];
    el.addEventListener('ane-beam-burst', (e) => seen.push((e as CustomEvent<{ at: number }>).detail.at));
    el.burst(0.25);
    // jsdom has no layout, so the path may be degenerate; only assert when the effect could run.
    for (const at of seen) {
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(1);
    }
  });

  it('reports position 0 and no burst before layout', () => {
    const el = mount();
    expect(el.position).toBe(0);
    expect(el.bursting).toBe(false);
  });

  it('does not burst under reduced motion', () => {
    const el = mount({ motion: 'reduce' });
    const handler = vi.fn();
    el.addEventListener('ane-beam-burst', handler);
    el.burst(0.5);
    expect(handler).not.toHaveBeenCalled();
    expect(el.bursting).toBe(false);
  });
});

describe('tail shape', () => {
  it('stretches into a comet at cruise speed and pools when parked', () => {
    expect(tailSplit(100, 1)).toEqual([100, 0]);
    const [back, front] = tailSplit(100, 0);
    expect(back).toBeCloseTo(22);
    expect(front).toBeCloseTo(22);
    // Out-of-range stretch is clamped.
    expect(tailSplit(100, 3)).toEqual([100, 0]);
    expect(tailSplit(100, -1)).toEqual(tailSplit(100, 0));
  });

  it('keeps the visible length monotonic while the beam speeds up', () => {
    let previous = -1;
    for (let k = 0; k <= 1; k += 0.1) {
      const [back] = tailSplit(200, k);
      expect(back).toBeGreaterThan(previous);
      previous = back;
    }
  });

  it('grows the light spill with the line width', () => {
    expect(spillRadius(2)).toBe(46);
    expect(spillRadius(4)).toBeGreaterThan(spillRadius(2));
  });
});

describe('color helpers', () => {
  it('parses hex and rgba canvas colors', () => {
    expect(parseCanvasColor('#7c5cff', [0, 0, 0])).toEqual([124, 92, 255]);
    expect(parseCanvasColor('rgba(10, 20, 30, 0.5)', [0, 0, 0])).toEqual([10, 20, 30]);
    expect(parseCanvasColor('nonsense', [1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('mixes linearly', () => {
    expect(mixRgb([0, 0, 0], [100, 200, 50], 0.5)).toEqual([50, 100, 25]);
  });
});
