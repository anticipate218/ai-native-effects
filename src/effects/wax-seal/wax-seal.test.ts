import { describe, expect, it } from 'vitest';
import './index';
import {
  buildReliefHeightfield,
  crackGeometry,
  formatMonogram,
  puddleHarmonics,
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

  it('builds a relief heightfield buffer without throwing', () => {
    for (const motif of WAX_MOTIFS) {
      const buf = buildReliefHeightfield('M', motif, 64);
      expect(buf).toBeInstanceOf(Uint8Array);
      expect(buf.length).toBe(64 * 64);
    }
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

  it('respects custom aria-label', () => {
    const el = document.createElement('ane-wax-seal') as WaxSealElement;
    el.setAttribute('label', 'Royal wax seal');
    document.body.appendChild(el);
    expect(el.shadowRoot?.querySelector('canvas')?.getAttribute('aria-label')).toBe('Royal wax seal');
    el.remove();
  });
});
