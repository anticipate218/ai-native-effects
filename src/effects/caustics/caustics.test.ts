import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import {
  CausticsElement,
  FADE_AMP,
  FADE_DAMP,
  laneMask,
  markMask,
  MAX_WAVES,
  RIPPLE_EPSILON,
  SIM_DAMP,
  SIM_HZ,
  SWELL_PERIOD,
  swellAt,
  swellWaves,
  tileGrid,
} from './index';
import { causticsLayout, MAX_LIGHT_TEXELS, MAX_MESH_VERTICES } from './caustics-gl';
import { tileHash, toLinear, wavePhase } from './caustics-model';

describe('swell', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(swellWaves(4)).toEqual(swellWaves(4));
    expect(swellWaves(4)).toHaveLength(MAX_WAVES);
    expect(swellWaves(4)[0]!.kx).not.toBeCloseTo(swellWaves(5)[0]!.kx, 6);
  });

  it('repeats exactly every SWELL_PERIOD seconds, so recordings loop seamlessly', () => {
    const waves = swellWaves(9);
    for (const [x, y, t] of [[10, 20, 0.3], [380, 120, 4.7], [-50, 900, 9.99]] as const) {
      const a = swellAt(waves, x, y, t);
      const b = swellAt(waves, x, y, t + SWELL_PERIOD);
      a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 9));
    }
    // ...and is not trivially periodic over a shorter span.
    const a = swellAt(waves, 100, 100, 1);
    const b = swellAt(waves, 100, 100, 1 + SWELL_PERIOD / 2);
    expect(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])).toBeGreaterThan(1e-3);
  });

  it('scales slopes with `amount` and wavelengths with `scale`', () => {
    const flat = swellWaves(2, 1, 0);
    expect(flat.every((w) => w.amp === 0)).toBe(true);
    const one = swellWaves(2, 1, 1);
    const two = swellWaves(2, 1, 2);
    one.forEach((w, i) => expect(two[i]!.amp).toBeCloseTo(w.amp * 2, 12));
    const big = swellWaves(2, 2, 1);
    one.forEach((w, i) => {
      const k1 = Math.hypot(w.kx, w.ky);
      const k2 = Math.hypot(big[i]!.kx, big[i]!.ky);
      expect(k2).toBeCloseTo(k1 / 2, 12);
      // Same slope (amplitude × wavenumber): a bigger pool, not a rougher one.
      expect(big[i]!.amp * k2).toBeCloseTo(w.amp * k1, 12);
    });
  });

  it('keeps the slopes gentle, so the floor wobbles without folding', () => {
    const waves = swellWaves(4);
    let max = 0;
    for (let i = 0; i < 400; i++) {
      const [, gx, gy] = swellAt(waves, (i * 37) % 800, (i * 53) % 450, (i % 50) * 0.2);
      max = Math.max(max, Math.hypot(gx, gy));
    }
    expect(max).toBeGreaterThan(0.03);
    expect(max).toBeLessThan(0.2);
  });

  it('wraps the per-train phase into [0, 2π)', () => {
    const w = { kx: 0, ky: 0, amp: 1, omega: 2, phase: 1 };
    expect(wavePhase(w, 0)).toBeCloseTo(1, 12);
    expect(wavePhase(w, 1)).toBeCloseTo(Math.PI * 2 - 1, 12);
    expect(wavePhase(w, 1000)).toBeGreaterThanOrEqual(0);
    expect(wavePhase(w, 1000)).toBeLessThan(Math.PI * 2);
  });
});

describe('floor', () => {
  it('centres a tile grid that covers the whole floor', () => {
    const g = tileGrid(378, 352, 22);
    expect(g.cols * 22).toBeGreaterThanOrEqual(378);
    expect(g.rows * 22).toBeGreaterThanOrEqual(352);
    expect(g.ox).toBeLessThanOrEqual(0);
    expect(g.ox + g.cols * 22).toBeCloseTo(378 - g.ox, 9);
  });

  it('lays lane lines with a T at both ends, mirror-symmetric', () => {
    const cols = 18;
    const rows = 17;
    expect(laneMask(cols, rows, 22, 0).some(Boolean)).toBe(false);
    const mask = laneMask(cols, rows, 22, 2);
    const rowsWithLane = new Set<number>();
    for (let j = 0; j < rows; j++) {
      let run = 0;
      for (let i = 0; i < cols; i++) run += mask[j * cols + i]!;
      if (run > cols / 2) rowsWithLane.add(j);
      for (let i = 0; i < cols; i++) expect(mask[j * cols + i]).toBe(mask[j * cols + (cols - 1 - i)]);
    }
    expect(rowsWithLane.size).toBe(2);
    // The crossbars make the end columns taller than one stripe, but not a wall.
    const end = [...Array(rows).keys()].filter((j) => mask[j * cols + 2]).length;
    expect(end).toBeGreaterThan(2);
    expect(end).toBeLessThan(rows / 2);
    expect(laneMask(5, 2, 22, 3).some(Boolean)).toBe(false); // too small for lanes
  });

  it('gives every tile a stable tone', () => {
    expect(tileHash(3, 7, 1)).toBe(tileHash(3, 7, 1));
    expect(tileHash(3, 7, 1)).not.toBe(tileHash(7, 3, 1));
    for (let i = 0; i < 50; i++) {
      const h = tileHash(i, i * 3 - 7, 4);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });

  it('skips the lettering without a 2D canvas instead of throwing', () => {
    expect(markMask(10, 10, '')).toBeNull();
    expect(() => markMask(10, 10, 'LIDO')).not.toThrow();
  });

  it('converts colours to linear light', () => {
    const [r, g, b] = toLinear([255, 128, 0]);
    expect(r).toBeCloseTo(1, 6);
    expect(g).toBeCloseTo(0.2158, 3);
    expect(b).toBe(0);
  });
});

describe('caustics layout', () => {
  it('uses one texel per CSS px and a fine mesh for a card-sized pool', () => {
    const l = causticsLayout(378, 352, 1, 640, true);
    expect([l.lw, l.lh]).toEqual([378, 352]);
    expect(l.cell).toBeCloseTo(1.6, 9);
    expect(l.margin).toBe(0);
  });

  it('caps the texture and the mesh for a full-screen hero', () => {
    const l = causticsLayout(2560, 1440, 1, 640, true);
    expect(l.lw * l.lh).toBeLessThanOrEqual(MAX_LIGHT_TEXELS * 1.01);
    const vertices = (2560 / l.cell + 1) * (1440 / l.cell + 1);
    expect(vertices).toBeLessThanOrEqual(MAX_MESH_VERTICES * 1.02);
  });

  it('lets light in from outside the element when the edges are open', () => {
    expect(causticsLayout(400, 300, 1, 640, false).margin).toBeGreaterThan(100);
  });

  it('lets a splash settle within a few seconds, fading the last traces instead of cutting them', () => {
    const main = Math.log(FADE_AMP / 4) / Math.log(SIM_DAMP);
    const fade = Math.log(RIPPLE_EPSILON / FADE_AMP) / Math.log(FADE_DAMP);
    expect(fade).toBeGreaterThan(8); // spread over several frames
    expect((main + fade) / SIM_HZ).toBeLessThan(5.2);
  });
});

describe('<ane-caustics>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  const mount = (attrs = ''): CausticsElement => {
    document.body.innerHTML = `<ane-caustics ${attrs} style="width:400px;height:240px"><h1>Hero</h1></ane-caustics>`;
    return document.querySelector('ane-caustics')!;
  };

  it('registers, keeps its content and treats the water as decoration by default', () => {
    const el = mount();
    expect(el).toBeInstanceOf(CausticsElement);
    expect(el.querySelector('h1')?.textContent).toBe('Hero');
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.hasAttribute('role')).toBe(false);
  });

  it('describes the picture when alt is given, and goes back to decoration without it', () => {
    const el = mount('alt="Sunlight dancing on the floor of a pool"');
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toBe('Sunlight dancing on the floor of a pool');
    el.removeAttribute('alt');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.hasAttribute('aria-label')).toBe(false);
  });

  it('falls back without WebGL: a still floor, and drops do nothing', () => {
    const el = mount('rain="10"');
    expect(el.webgl).toBe(false);
    expect(el.hasAttribute('data-gl')).toBe(false);
    el.drop(100, 100, 2);
    vi.advanceTimersByTime(500);
    expect(el.rippling).toBe(false);
    expect(el.frames).toBe(0);
  });

  it('accepts attribute changes and odd values without throwing', () => {
    const el = mount();
    expect(() => {
      for (const [name, value] of [['depth', '-5'], ['light', 'bright'], ['waves', '9'], ['scale', '0'], ['tile', '3'], ['lanes', '2'], ['mark', 'LIDO'], ['color', 'not-a-colour'], ['edges', 'open'], ['seed', '12'], ['quality', '0.1']]) {
        el.setAttribute(name!, value!);
      }
      vi.advanceTimersByTime(100);
    }).not.toThrow();
  });

  it('follows the motion attribute', () => {
    expect(mount('motion="reduce"').reducedMotion).toBe(true);
    expect(mount('motion="full"').reducedMotion).toBe(false);
  });

  it('stops ticking when removed', () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount();
    vi.advanceTimersByTime(200);
    el.remove();
    expect(errors).not.toHaveBeenCalled();
    expect(getTickerStats().subscribers).toBe(0);
  });
});
