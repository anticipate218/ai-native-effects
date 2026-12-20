import { describe, expect, it } from 'vitest';
import './index';
import {
  buildReliefField,
  crackGeometry,
  formatMonogram,
  insideDistance,
  mipChain,
  puddleHarmonics,
  reliefProfile,
  WAX_MOTIFS,
  type WaxSealElement,
} from './index';

describe('wax-relief pure helpers', () => {
  it('formats monograms with trimming, uppercase and 3-char cap', () => {
    expect(formatMonogram(null)).toBe('A');
    expect(formatMonogram('   ')).toBe('A');
    expect(formatMonogram(' ab ')).toBe('AB');
    expect(formatMonogram('atelier')).toBe('ATE');
    expect(formatMonogram('★')).toBe('★');
  });

  it('generates deterministic organic puddle harmonics per seed', () => {
    const a = puddleHarmonics(7);
    const b = puddleHarmonics(7);
    const c = puddleHarmonics(8);
    expect(a.lobes).toEqual(b.lobes);
    expect(a.lobes).not.toEqual(c.lobes);
    expect(a.lobes).toHaveLength(8);
  });

  it('generates deterministic 3-way crack geometry per seed', () => {
    const a = crackGeometry(42);
    const b = crackGeometry(42);
    const c = crackGeometry(43);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a.angles).toHaveLength(3);
    expect(Math.abs(a.hub[0])).toBeLessThanOrEqual(0.06);
    expect(Math.abs(a.hub[1])).toBeLessThanOrEqual(0.06);
  });

  it('builds a full relief mip chain of (height, blur) pairs for every motif', () => {
    for (const motif of WAX_MOTIFS) {
      const field = buildReliefField('M', motif, 64);
      expect(field.size).toBe(64);
      expect(field.levels).toHaveLength(7);
      field.levels.forEach((level, i) => expect(level.length).toBe((64 >> i) ** 2 * 2));
    }
  });

  it('measures exact distances from inside texels to the edge of a shape', () => {
    const size = 32;
    const coverage = new Float32Array(size * size);
    for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) coverage[y * size + x] = 1;
    const dist = insideDistance(coverage, size);
    expect(dist[0]).toBe(0);
    expect(dist[8 * size + 8]).toBeCloseTo(0.5, 5);
    expect(dist[8 * size + 15]).toBeCloseTo(0.5, 5);
    expect(dist[12 * size + 12]).toBeCloseTo(4.5, 5);
    expect(dist[15 * size + 15]).toBeCloseTo(7.5, 5);
    // A partly covered edge texel keeps its sub-texel position.
    coverage[8 * size + 7] = 0.75;
    expect(insideDistance(coverage, size)[8 * size + 7]).toBeCloseTo(0.25, 5);
  });

  it('shapes a die-struck profile: steep wall, rounded shoulder, flat crowned top', () => {
    const dist = Float32Array.from([0, 1, 2, 4, 8, 16, 32]);
    const h = reliefProfile(dist, 4);
    expect(h[0]).toBe(0);
    for (let i = 1; i < h.length; i++) expect(h[i]!).toBeGreaterThanOrEqual(h[i - 1]!);
    expect(h[1]! - h[0]!).toBeGreaterThan(h[3]! - h[2]!);
    expect(h[6]).toBeCloseTo(1, 5);
    expect(h[4]).toBeGreaterThan(0.9);
  });

  it('averages 2x2 blocks per channel down to a single texel', () => {
    const level0 = Float32Array.from([1, 10, 3, 30, 5, 50, 7, 70]);
    const levels = mipChain(level0, 2, 2);
    expect(levels).toHaveLength(2);
    expect(Array.from(levels[1]!)).toEqual([4, 40]);
  });
});

describe('<ane-wax-seal>', () => {
  it('registers, renders a labelled canvas, and updates state via methods', () => {
    const el = document.createElement('ane-wax-seal') as WaxSealElement;
    el.setAttribute('monogram', 'M');
    el.setAttribute('motion', 'reduce');
    document.body.appendChild(el);

    const canvas = el.shadowRoot?.querySelector('canvas');
    expect(canvas).not.toBeNull();
    expect(canvas?.getAttribute('role')).toBe('img');
    expect(canvas?.getAttribute('aria-label')).toContain('M');
    expect(el.state).toBe('stamped');
    expect(el.stamped).toBe(1);
    expect(el.cracked).toBe(0);

    el.break();
    expect(el.state).toBe('broken');
    expect(el.cracked).toBe(1);

    el.reset();
    expect(el.state).toBe('molten');
    expect(el.stamped).toBe(0);
    expect(el.cracked).toBe(0);

    el.stamp();
    expect(el.state).toBe('stamped');
    expect(el.stamped).toBe(1);

    el.remove();
  });

  it('acts as a button while interactive: focusable, labelled, Enter and Space advance the state', () => {
    const el = document.createElement('ane-wax-seal') as WaxSealElement;
    el.setAttribute('monogram', 'V');
    el.setAttribute('motion', 'reduce');
    document.body.appendChild(el);
    expect(el.getAttribute('role')).toBe('button');
    expect(el.tabIndex).toBe(0);
    expect(el.getAttribute('aria-label')).toBe('Wax seal V, sealed');
    const states: string[] = [];
    el.addEventListener('ane-wax-seal-change', (e) => states.push((e as CustomEvent<{ state: string }>).detail.state));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(el.state).toBe('broken');
    expect(el.getAttribute('aria-label')).toBe('Wax seal V, broken open');
    el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true, bubbles: true }));
    expect(states).toEqual(['broken', 'stamped']);

    el.setAttribute('interactive', 'false');
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.hasAttribute('tabindex')).toBe(false);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(el.state).toBe('stamped');
    el.remove();
  });

  it('keeps author-provided role, tabindex and aria-label', () => {
    const el = document.createElement('ane-wax-seal') as WaxSealElement;
    el.setAttribute('role', 'img');
    el.setAttribute('tabindex', '-1');
    el.setAttribute('aria-label', 'House crest');
    document.body.appendChild(el);
    expect(el.getAttribute('role')).toBe('img');
    expect(el.tabIndex).toBe(-1);
    expect(el.getAttribute('aria-label')).toBe('House crest');
    el.remove();
  });

  it('respects custom aria-label', () => {
    const el = document.createElement('ane-wax-seal') as WaxSealElement;
    el.setAttribute('label', 'Royal wax seal');
    document.body.appendChild(el);
    expect(el.shadowRoot?.querySelector('canvas')?.getAttribute('aria-label')).toBe('Royal wax seal');
    el.remove();
  });
});
