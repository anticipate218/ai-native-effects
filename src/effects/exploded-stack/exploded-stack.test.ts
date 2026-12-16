import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import {
  canvasColor,
  ExplodedStackElement,
  stackBase,
  stackBounds,
  stackFit,
  stackLayerMatrix,
  stackMatrixCss,
  stackProject,
  stackSeparation,
  stackTurn,
  type StackGeometry,
} from './index';

const geo: StackGeometry = { width: 600, height: 440, layerWidth: 420, layerHeight: 272, perspective: 1800 };

describe('exploded stack geometry', () => {
  it('maps a flat pose to a plain, centred rectangle', () => {
    const m = stackLayerMatrix(geo, stackBase(geo, { tilt: 0, twist: 0, scale: 1, x: 300, y: 220 }), 0);
    expect(stackProject(m, 0, 0)).toEqual([90, 84]);
    const [x, y] = stackProject(m, 420, 272);
    expect(x).toBeCloseTo(510, 6);
    expect(y).toBeCloseTo(356, 6);
  });

  it('lifts higher layers up the screen and towards the viewer when tilted', () => {
    const base = stackBase(geo, { tilt: 52, twist: -30, scale: 1, x: 300, y: 220 });
    const low = stackProject(stackLayerMatrix(geo, base, 0), 210, 136);
    const high = stackProject(stackLayerMatrix(geo, base, 120), 210, 136);
    expect(high[1]).toBeLessThan(low[1] - 60);
    // The tilt foreshortens the layer vertically.
    const m = stackLayerMatrix(geo, stackBase(geo, { tilt: 52, twist: 0, scale: 1, x: 300, y: 220 }), 0);
    const top = stackProject(m, 210, 0)[1];
    const bottom = stackProject(m, 210, 272)[1];
    expect(bottom - top).toBeLessThan(272 * 0.7);
  });

  it('fits the exploded stack inside the free box, for every parallax angle', () => {
    const box = { x0: 12, y0: 18, x1: 420, y1: 422 };
    const zTop = 3 * 64 + 33;
    const pose = stackFit(geo, 52, -30, zTop, box, 1, { tilt: 3.6, twist: 6 });
    expect(pose.scale).toBeGreaterThan(0.3);
    expect(pose.scale).toBeLessThanOrEqual(1);
    for (const tilt of [48.4, 52, 55.6]) {
      for (const twist of [-36, -30, -24]) {
        const b = stackBounds(geo, { ...pose, tilt, twist }, zTop);
        expect(b.minX).toBeGreaterThanOrEqual(box.x0 - 1);
        expect(b.maxX).toBeLessThanOrEqual(box.x1 + 1);
        expect(b.minY).toBeGreaterThanOrEqual(box.y0 - 1);
        expect(b.maxY).toBeLessThanOrEqual(box.y1 + 1);
      }
    }
    // A tiny box never scales the stack up past maxScale.
    expect(stackFit(geo, 52, -30, zTop, { x0: 0, y0: 0, x1: 5000, y1: 5000 }, 0.8).scale).toBeCloseTo(0.8, 6);
  });

  it('peels the layers from the top and keeps the base in place', () => {
    const n = 4;
    expect([0, 1, 2, 3].map((i) => stackSeparation(0.1, i, n, 0.1))).toEqual([0, 0, 0, 0]);
    const mid = [1, 2, 3].map((i) => stackSeparation(0.45, i, n, 0.1));
    expect(mid[2]).toBeGreaterThan(mid[1]!);
    expect(mid[1]).toBeGreaterThan(mid[0]!);
    for (const i of [1, 2, 3]) expect(stackSeparation(1, i, n, 0.1)).toBeCloseTo(1, 6);
    for (const p of [0, 0.5, 1, 1.1]) expect(stackSeparation(p, 0, n, 0.1)).toBe(0);
    // Spring overshoot passes through, and a single layer never moves.
    expect(stackSeparation(1.05, 3, n, 0.1)).toBeGreaterThan(1);
    expect(stackSeparation(1, 0, 1, 0.1)).toBe(0);
    // The camera turns over the first 72% of the transition.
    expect(stackTurn(0)).toBeCloseTo(0, 9);
    expect(stackTurn(0.72)).toBeCloseTo(1, 6);
    expect(stackTurn(1.2)).toBe(1);
  });

  it('formats matrices for CSS and colours for canvas', () => {
    const css = stackMatrixCss([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / 1800, 12.5, -3, 0, 1]);
    expect(css).toBe('matrix3d(1,0,0,0,0,1,0,0,0,0,1,-0.0005555556,12.5,-3,0,1)');
    expect(canvasColor('color(srgb 0.933 0.941 1 / 0.45)', '#000')).toBe('rgba(238, 240, 255, 0.45)');
    expect(canvasColor('color(srgb 1 0 0.5)', '#000')).toBe('rgba(255, 0, 128, 1)');
    expect(canvasColor('rgb(139, 123, 255)', '#000')).toBe('rgb(139, 123, 255)');
    expect(canvasColor('', '#123')).toBe('#123');
  });
});

const LAYERS = `
  <div data-label="Shell" data-note="Frame">a</div>
  <div data-label="Chart" data-anchor="0.9 0.8">b</div>
  <div>c</div>`;

function mount(attrs: Record<string, string> = {}): ExplodedStackElement {
  const el = document.createElement('ane-exploded-stack');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = LAYERS;
  document.body.append(el);
  return el;
}

describe('<ane-exploded-stack>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('registers as a labelled group and builds one callout per layer', () => {
    const el = mount({ label: 'Dashboard layers' });
    expect(el).toBeInstanceOf(ExplodedStackElement);
    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-roledescription')).toBe('exploded view');
    expect(el.getAttribute('aria-label')).toBe('Dashboard layers');
    expect(el.layers).toHaveLength(3);
    const tags = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.tag')];
    expect(tags.map((t) => t.textContent)).toEqual(['01 Shell Frame', '02 Chart', '03 Layer 3']);
    expect(tags.every((t) => t.tabIndex === -1)).toBe(true);
    // Layers are stacked in DOM order between their sheets and light sweeps.
    expect(el.layers.map((l) => l.style.zIndex)).toEqual(['2', '5', '8']);
  });

  it('is focusable in hover mode only', () => {
    const el = mount();
    expect(el.tabIndex).toBe(0);
    el.setAttribute('trigger', 'manual');
    expect(el.hasAttribute('tabindex')).toBe(false);
    const own = mount({ trigger: 'hover', tabindex: '-1' });
    expect(own.getAttribute('tabindex')).toBe('-1');
  });

  it('springs apart and back together, and the promises resolve when settled', async () => {
    const el = mount({ trigger: 'manual', motion: 'full' });
    const changes: boolean[] = [];
    el.addEventListener('ane-stack-change', (e) => changes.push(e.detail.exploded));
    let done = false;
    void el.explode().then(() => (done = true));
    expect(el.exploded).toBe(true);
    vi.advanceTimersByTime(160);
    expect(el.progress).toBeGreaterThan(0.05);
    expect(el.progress).toBeLessThan(1);
    expect(el.moving).toBe(true);
    vi.advanceTimersByTime(3000);
    await Promise.resolve();
    expect(done).toBe(true);
    expect(el.progress).toBe(1);
    expect(el.moving).toBe(false);
    const tags = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.tag')];
    expect(tags.every((t) => t.tabIndex === 0)).toBe(true);
    const collapsed = el.collapse();
    vi.advanceTimersByTime(3000);
    await collapsed;
    expect(el.progress).toBe(0);
    expect(changes).toEqual([true, false]);
  });

  it('switches instantly under reduced motion or speed 0', async () => {
    const el = mount({ trigger: 'manual', motion: 'reduce' });
    await el.explode();
    expect(el.progress).toBe(1);
    await el.collapse();
    expect(el.progress).toBe(0);
    const frozen = mount({ trigger: 'manual', motion: 'full', speed: '0' });
    await frozen.explode();
    expect(frozen.progress).toBe(1);
  });

  it('follows the progress attribute over the trigger', () => {
    const el = mount({ trigger: 'manual', motion: 'reduce' });
    el.progress = 0.4;
    expect(el.getAttribute('progress')).toBe('0.4');
    expect(el.progress).toBeCloseTo(0.4, 6);
    expect(el.exploded).toBe(false);
    el.setAttribute('progress', '0.8');
    expect(el.exploded).toBe(true);
  });

  it('explodes while a mouse hovers or focus is inside, and on a tap', () => {
    const el = mount({ motion: 'reduce' });
    el.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(el.exploded).toBe(true);
    el.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    expect(el.exploded).toBe(false);
    el.dispatchEvent(new FocusEvent('focusin'));
    expect(el.exploded).toBe(true);
    el.dispatchEvent(new FocusEvent('focusout'));
    expect(el.exploded).toBe(false);
    // Touch has no hover: a tap toggles.
    el.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    expect(el.exploded).toBe(false);
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 10, clientY: 10 }));
    el.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 3, clientX: 11, clientY: 10 }));
    expect(el.exploded).toBe(true);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el.exploded).toBe(false);
  });

  it('inspects a layer from the API and from its callout', () => {
    const el = mount({ trigger: 'manual', motion: 'reduce' });
    const seen: number[] = [];
    el.addEventListener('ane-stack-inspect', (e) => seen.push(e.detail.index));
    el.inspect(1);
    expect(el.inspected).toBe(1);
    const tags = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.tag')];
    expect(tags[1]!.getAttribute('aria-pressed')).toBe('true');
    tags[2]!.dispatchEvent(new FocusEvent('focus'));
    expect(el.inspected).toBe(2);
    tags[2]!.dispatchEvent(new FocusEvent('blur'));
    expect(el.inspected).toBe(1);
    tags[1]!.click();
    expect(el.inspected).toBe(-1);
    el.inspect(9);
    expect(el.inspected).toBe(-1);
    expect(seen).toEqual([1, 2, 1, -1]);
  });

  it('gives removed layers their styles back and cleans up when removed', async () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount({ motion: 'full' });
    const last = el.layers[2]!;
    vi.advanceTimersByTime(200);
    last.remove();
    await Promise.resolve();
    expect(el.layers).toHaveLength(2);
    expect(last.style.zIndex).toBe('');
    expect(el.shadowRoot!.querySelectorAll('.tag')).toHaveLength(2);
    expect(errors).not.toHaveBeenCalled();
    el.remove();
    expect(getTickerStats().subscribers).toBe(0);
  });
});
