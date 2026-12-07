import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import { bakeSize, coverRect, HalftoneRevealElement, parseInk, parseRatio, parseShape, PIXEL_BUDGET, renderScale, revealAt } from './index';

describe('halftone-reveal helpers', () => {
  it('parses shape and ink with safe defaults', () => {
    expect(parseShape('line')).toBe('line');
    expect(parseShape(' SQUARE ')).toBe('square');
    expect(parseShape('hexagon')).toBe('dot');
    expect(parseShape(null)).toBe('dot');
    expect(parseInk('cmyk')).toBe('cmyk');
    expect(parseInk('Duotone')).toBe('duotone');
    expect(parseInk('neon')).toBe('mono');
    expect(parseInk(undefined)).toBe('mono');
  });

  it('parses ratios in several forms', () => {
    expect(parseRatio('16/9')).toBeCloseTo(16 / 9);
    expect(parseRatio('4:3')).toBeCloseTo(4 / 3);
    expect(parseRatio('1.5')).toBe(1.5);
    expect(parseRatio('100')).toBe(6);
    expect(parseRatio('0')).toBeNull();
    expect(parseRatio('abc')).toBeNull();
    expect(parseRatio('')).toBeNull();
    expect(parseRatio(null)).toBeNull();
  });

  it('holds for the delay, then eases to 1', () => {
    expect(revealAt(0, 400, 1000)).toBe(0);
    expect(revealAt(400, 400, 1000)).toBe(0);
    expect(revealAt(900, 400, 1000)).toBeCloseTo(0.5);
    expect(revealAt(1400, 400, 1000)).toBe(1);
    expect(revealAt(5000, 400, 1000)).toBe(1);
    expect(revealAt(399, 400, 0)).toBe(0);
    expect(revealAt(400, 400, 0)).toBe(1);
  });

  it('cover-fits images into the frame', () => {
    expect(coverRect(2000, 1000, 100, 100)).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 });
    expect(coverRect(1000, 2000, 100, 100)).toEqual({ sx: 0, sy: 500, sw: 1000, sh: 1000 });
    expect(coverRect(1600, 900, 160, 90)).toEqual({ sx: 0, sy: 0, sw: 1600, sh: 900 });
  });

  it('caps the per-frame render scale by quality and the pixel budget', () => {
    // DPR × quality while under budget
    expect(renderScale(600, 400, 2, 1)).toBe(2);
    expect(renderScale(600, 400, 2, 0.5)).toBe(1);
    expect(renderScale(600, 400, 1, 1)).toBe(1);
    // DPR below 1 or missing counts as 1
    expect(renderScale(600, 400, 0, 1)).toBe(1);
    // large hosts are scaled down to stay within the budget
    const s = renderScale(1920, 1080, 1, 1);
    expect(s).toBeLessThan(1);
    expect(1920 * 1080 * s * s).toBeCloseTo(PIXEL_BUDGET, -2);
    expect(renderScale(1920, 1080, 2, 1)).toBeCloseTo(s);
    // empty sizes do not divide by zero
    expect(renderScale(0, 0, 2, 0.5)).toBe(1);
  });

  it('sizes the procedural bake to the displayed width', () => {
    // rounds the device width up to a multiple of 512
    expect(bakeSize(800, 1, 16 / 9)).toEqual([1024, 576]);
    expect(bakeSize(1024, 1, 1)).toEqual([1024, 1024]);
    expect(bakeSize(1025, 1, 1)).toEqual([1536, 1536]);
    // scales with DPR; DPR below 1 or missing counts as 1
    expect(bakeSize(800, 2, 16 / 9)).toEqual([2048, 1152]);
    expect(bakeSize(800, 0.5, 16 / 9)).toEqual([1024, 576]);
    expect(bakeSize(800, 0, 16 / 9)).toEqual([1024, 576]);
    // floor 512, ceiling 4096
    expect(bakeSize(100, 1, 1)).toEqual([512, 512]);
    expect(bakeSize(0, 1, 16 / 9)).toEqual([512, 288]);
    expect(bakeSize(3000, 2, 2)).toEqual([4096, 2048]);
    // invalid ratios fall back to 16/9
    expect(bakeSize(800, 1, Number.NaN)).toEqual([1024, 576]);
    expect(bakeSize(800, 1, 0)).toEqual([1024, 576]);
  });
});

describe('<ane-halftone-reveal>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  const mount = (attrs: Record<string, string> = {}): HalftoneRevealElement => {
    const el = document.createElement('ane-halftone-reveal');
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    document.body.append(el);
    return el;
  };
  const meter = (el: HalftoneRevealElement): HTMLElement => el.shadowRoot!.querySelector('[role="progressbar"]')!;

  it('registers and renders an accessible canvas', () => {
    const el = mount();
    expect(el).toBeInstanceOf(HalftoneRevealElement);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toBeTruthy();
  });

  it('honours the label attribute, with alt taking precedence', () => {
    const el = mount({ label: 'Custom label' });
    const canvas = (): HTMLCanvasElement => el.shadowRoot!.querySelector('canvas')!;
    expect(canvas().getAttribute('aria-label')).toBe('Custom label');
    el.setAttribute('alt', 'A harbour at dusk');
    expect(canvas().getAttribute('aria-label')).toBe('A harbour at dusk');
  });

  it('falls back to 2D without WebGL', () => {
    expect(mount().webgl).toBe(false);
  });

  it('autoplays to completion, fires ane-halftone-complete once and can replay', () => {
    const el = mount({ duration: '1000', delay: '200', ink: 'duotone' });
    const done = vi.fn();
    el.addEventListener('ane-halftone-complete', done);
    vi.advanceTimersByTime(100);
    expect(el.value).toBe(0);
    vi.advanceTimersByTime(600);
    expect(el.value).toBeGreaterThan(0);
    expect(el.value).toBeLessThan(1);
    vi.advanceTimersByTime(800);
    expect(el.value).toBe(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0]![0].detail).toEqual({ ink: 'duotone' });
    expect(meter(el).getAttribute('aria-valuenow')).toBe('100');
    vi.advanceTimersByTime(500);
    expect(done).toHaveBeenCalledTimes(1);
    el.replay();
    vi.advanceTimersByTime(50);
    expect(el.value).toBe(0);
  });

  it('eases towards an app-driven progress', () => {
    const el = mount({ progress: '0.5' });
    vi.advanceTimersByTime(1500);
    expect(el.value).toBe(0.5);
    expect(meter(el).getAttribute('aria-valuenow')).toBe('50');
    el.progress = 0.8;
    expect(el.getAttribute('progress')).toBe('0.8');
    vi.advanceTimersByTime(1500);
    expect(el.value).toBe(0.8);
    el.progress = null;
    expect(el.hasAttribute('progress')).toBe(false);
  });

  it('jumps to the result in reduced-motion autoplay', () => {
    const el = mount({ motion: 'reduce' });
    vi.advanceTimersByTime(50);
    expect(el.value).toBe(1);
  });

  it('animates without errors and cleans up when removed', () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount({ hover: '', loop: '' });
    vi.advanceTimersByTime(500);
    expect(errors).not.toHaveBeenCalled();
    el.remove();
    expect(getTickerStats().subscribers).toBe(0);
  });
});
