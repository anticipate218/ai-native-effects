import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import { coverUv, FogGlassElement, segmentDistance, writeDuration } from './index';
import { MAX_SEGMENTS, STATE_SCALE } from './fog-gl';

describe('helpers', () => {
  it('cover-fits images of any shape', () => {
    expect(coverUv(1600, 900, 800, 450)).toEqual([0, 0, 1, 1]);
    // A wide image in a square box keeps the middle half of its width.
    const [x, y, w, h] = coverUv(2000, 1000, 500, 500);
    expect([x, y, h]).toEqual([0.25, 0, 1]);
    expect(w).toBeCloseTo(0.5);
    // A tall image in a wide box keeps a centred band of its height.
    const tall = coverUv(1000, 2000, 800, 400);
    expect(tall[0]).toBe(0);
    expect(tall[2]).toBe(1);
    expect(tall[3]).toBeCloseTo(0.25);
    expect(tall[1]).toBeCloseTo(0.375);
    expect(coverUv(0, 0, 100, 100)).toEqual([0, 0, 1, 1]);
  });

  it('measures the distance to a wipe segment, including its round ends and dots', () => {
    expect(segmentDistance(5, 3, 0, 0, 10, 0)).toBe(3);
    expect(segmentDistance(-4, 3, 0, 0, 10, 0)).toBe(5);
    expect(segmentDistance(13, 4, 0, 0, 10, 0)).toBe(5);
    expect(segmentDistance(3, 4, 0, 0, 0, 0)).toBe(5);
  });

  it('writes longer text for longer, within limits', () => {
    expect(writeDuration('hi')).toBe(600);
    expect(writeDuration('hello')).toBe(990);
    expect(writeDuration('h e l l o')).toBe(990); // spaces are free
    expect(writeDuration('x'.repeat(80))).toBe(4000);
  });

  it('keeps the GPU limits sane', () => {
    expect(MAX_SEGMENTS).toBeGreaterThanOrEqual(8);
    expect(STATE_SCALE).toBeGreaterThan(0);
    expect(STATE_SCALE).toBeLessThanOrEqual(1);
  });
});

describe('<ane-fog-glass>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  const mount = (attrs = ''): FogGlassElement => {
    document.body.innerHTML = `<ane-fog-glass ${attrs} style="width:400px;height:240px"><h1>Hero</h1></ane-fog-glass>`;
    return document.querySelector('ane-fog-glass')!;
  };

  it('registers, keeps its content and treats the glass as decoration by default', () => {
    const el = mount();
    expect(el).toBeInstanceOf(FogGlassElement);
    expect(el.querySelector('h1')?.textContent).toBe('Hero');
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.hasAttribute('role')).toBe(false);
  });

  it('describes the scene when alt is given, and goes back to decoration without it', () => {
    const el = mount('alt="A harbour at night through a fogged window"');
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toBe('A harbour at night through a fogged window');
    expect(canvas.hasAttribute('aria-hidden')).toBe(false);
    el.removeAttribute('alt');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.hasAttribute('aria-label')).toBe(false);
  });

  it('falls back without WebGL: nothing to wipe, write() resolves at once', async () => {
    const el = mount();
    expect(el.webgl).toBe(false);
    expect(el.hasAttribute('data-gl')).toBe(false);
    el.wipeAt(100, 100);
    el.wipePath([[10, 10], [200, 120]]);
    vi.advanceTimersByTime(200);
    expect(el.cleared).toBe(0);
    await expect(el.write('hello')).resolves.toBeUndefined();
  });

  it('runs demist and fog-up transitions to the end and resolves them', async () => {
    const el = mount();
    let defogged = false;
    let fogged = false;
    void el.defog(600).then(() => (defogged = true));
    vi.advanceTimersByTime(300);
    await Promise.resolve();
    expect(defogged).toBe(false);
    vi.advanceTimersByTime(500);
    await Promise.resolve();
    expect(defogged).toBe(true);
    void el.fogUp(400).then(() => (fogged = true));
    vi.advanceTimersByTime(600);
    await Promise.resolve();
    expect(fogged).toBe(true);
  });

  it('finishes transitions on the next frame under reduced motion', async () => {
    const el = mount('motion="reduce"');
    expect(el.reducedMotion).toBe(true);
    let done = false;
    void el.defog(5000).then(() => (done = true));
    vi.advanceTimersByTime(40);
    await Promise.resolve();
    expect(done).toBe(true);
    expect(el.dripCount).toBe(0);
  });

  it('settles pending promises and stops ticking when removed', async () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount();
    const pending = el.fogUp(10_000);
    vi.advanceTimersByTime(200);
    el.remove();
    await expect(pending).resolves.toBeUndefined();
    expect(errors).not.toHaveBeenCalled();
    expect(getTickerStats().subscribers).toBe(0);
  });
});
