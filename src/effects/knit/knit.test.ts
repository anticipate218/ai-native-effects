import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import { ACCENT, CONTRAST, GLYPH_ROWS, MAIN } from './knit-pattern';
import { colsFor, firstChange, fitText, glyph, KnitElement, knitLines, knitPattern, KNITTABLE, lineWidth, MOTIFS, stitchOrder, wrapLines } from './index';

describe('pixel font', () => {
  it('draws every glyph on 7 rows of equal width, with stitches only', () => {
    for (const ch of Array.from(KNITTABLE)) {
      const g = glyph(ch)!;
      expect(g, ch).toHaveLength(GLYPH_ROWS);
      expect(new Set(g.map((row) => row.length)).size, ch).toBe(1);
      expect(g.join('')).toMatch(/^[#.]+$/);
      expect(g.join('').includes('#'), ch).toBe(true);
    }
  });

  it('is case-insensitive, drops accents and knows nothing else', () => {
    expect(glyph('a')).toEqual(glyph('A'));
    expect(glyph('é')).toEqual(glyph('E'));
    expect(glyph('Ü')).toEqual(glyph('U'));
    expect(glyph('中')).toBeNull();
    expect(glyph(' ')).toBeNull();
  });

  it('splits lines on | and newlines, keeping only knittable characters', () => {
    expect(knitLines('Stay | warm')).toEqual(['Stay', 'warm']);
    expect(knitLines('JOY\n\nTO   ALL')).toEqual(['JOY', 'TO ALL']);
    expect(knitLines('冬天 HELLO 🎄')).toEqual(['HELLO']);
    expect(knitLines('  |  ')).toEqual([]);
  });

  it('measures lines with one stitch between letters and wider word gaps', () => {
    expect(lineWidth('I')).toBe(3);
    expect(lineWidth('AB')).toBe(11);
    expect(lineWidth('A B')).toBe(14);
    expect(lineWidth('')).toBe(0);
  });

  it('wraps at word boundaries and breaks words wider than a line', () => {
    expect(wrapLines(['LET IT SNOW'], 30)).toEqual(['LET IT', 'SNOW']);
    expect(wrapLines(['LET IT SNOW'], 23)).toEqual(['LET', 'IT', 'SNOW']);
    expect(wrapLines(['WONDERLAND'], 20)).toEqual(['WON', 'DER', 'LAN', 'D']);
    for (const line of wrapLines(['MERRY AND BRIGHT'], 30)) expect(lineWidth(line)).toBeLessThanOrEqual(30);
  });

  it('fits text at the largest scale that fits, wrapping when needed', () => {
    const big = fitText('JOY', 60, 30);
    expect(big.scale).toBe(3);
    expect(big.width).toBe(lineWidth('JOY') * 3);
    expect(big.height).toBe(GLYPH_ROWS * 3);
    const two = fitText('LET IT SNOW', 30, 40);
    expect(two.lines.length).toBeGreaterThan(1);
    expect(two.width).toBeLessThanOrEqual(30);
    expect(two.height).toBeLessThanOrEqual(40);
    // Nothing fits: scale 1, possibly overflowing (the panel clips it).
    expect(fitText('HELLO', 10, 3).scale).toBe(1);
    expect(fitText('', 10, 10)).toEqual({ lines: [], scale: 1, width: 0, height: 0 });
  });
});

describe('chart', () => {
  const count = (cells: Uint8Array, v: number): number => cells.reduce((n, c) => n + (c === v ? 1 : 0), 0);

  it('knits exactly the glyph stitches in the contrast yarn, centred', () => {
    const chart = knitPattern({ cols: 41, rows: 21, text: 'HI', motif: 'none', seed: 1 });
    expect(chart.cells).toHaveLength(41 * 21);
    const stitches = ['H', 'I'].reduce((n, ch) => n + glyph(ch)!.join('').split('#').length - 1, 0);
    const t = chart.text!;
    expect(count(chart.cells, CONTRAST)).toBe(stitches * t.scale * t.scale);
    expect(Math.abs(t.col - (41 - (t.col + t.width)))).toBeLessThanOrEqual(1);
    expect(Math.abs(t.row - (21 - (t.row + t.height)))).toBeLessThanOrEqual(1);
    expect(count(chart.cells, ACCENT)).toBe(0);
  });

  it('mirrors the Fair Isle yokes at the hem and keeps them clear of the text', () => {
    const chart = knitPattern({ cols: 40, rows: 44, text: 'WARM', motif: 'fairisle', seed: 1 });
    const { cols, rows, cells, text, yoke } = chart;
    expect(count(cells, ACCENT)).toBeGreaterThan(0);
    expect(yoke).toBeGreaterThan(0);
    for (let j = 0; j < yoke; j++) {
      for (let i = 0; i < cols; i++) expect(cells[j * cols + i], `${i},${j}`).toBe(cells[(rows - 1 - j) * cols + i]);
    }
    // Two stitches of air around the letters: only the letters themselves inside that frame.
    const t = text!;
    for (let j = t.row - 2; j < t.row + t.height + 2; j++) {
      for (let i = t.col - 2; i < t.col + t.width + 2; i++) {
        const inside = j >= t.row && j < t.row + t.height && i >= t.col && i < t.col + t.width;
        if (!inside) expect(cells[j * cols + i], `${i},${j}`).toBe(MAIN);
      }
    }
  });

  it('chooses smaller yokes for shorter panels, and none when there is no room', () => {
    const tall = knitPattern({ cols: 40, rows: 60, text: 'JOY', motif: 'fairisle', seed: 1 });
    const short = knitPattern({ cols: 40, rows: 16, text: 'JOY', motif: 'fairisle', seed: 1 });
    expect(count(tall.cells, ACCENT)).toBeGreaterThan(count(short.cells, ACCENT));
    const tiny = knitPattern({ cols: 30, rows: 9, text: 'JOY', motif: 'fairisle', seed: 1 });
    expect(count(tiny.cells, ACCENT)).toBe(0);
    expect(tiny.text).not.toBeNull();
  });

  it('is deterministic, and the seed moves the snowflakes', () => {
    const a = knitPattern({ cols: 50, rows: 40, text: 'SNOW', motif: 'snow', seed: 3 });
    const b = knitPattern({ cols: 50, rows: 40, text: 'SNOW', motif: 'snow', seed: 3 });
    const c = knitPattern({ cols: 50, rows: 40, text: 'SNOW', motif: 'snow', seed: 4 });
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
    expect(Array.from(a.cells)).not.toEqual(Array.from(c.cells));
  });

  it('lays out every motif at any size without throwing', () => {
    for (const motif of MOTIFS) {
      for (const [cols, rows] of [[1, 1], [5, 3], [31, 40], [120, 80]] as const) {
        const chart = knitPattern({ cols, rows, text: 'MERRY|KNITMAS ★', motif, seed: 9 });
        expect(chart.cells).toHaveLength(cols * rows);
        expect(chart.cells.every((v) => v <= ACCENT)).toBe(true);
      }
    }
  });
});

describe('gauge', () => {
  it('finds the fewest columns that fit a word between the margins', () => {
    for (let w = 1; w <= 80; w++) {
      const cols = colsFor(w);
      const margin = (c: number) => Math.max(2, Math.round(c * 0.06));
      expect(cols - 2 * margin(cols)).toBeGreaterThanOrEqual(w);
      expect(cols - 1 - 2 * margin(cols - 1)).toBeLessThan(w);
    }
  });
});

describe('knitting order', () => {
  it('starts at the bottom row and runs back and forth', () => {
    const cols = 4;
    const rows = 3;
    expect(stitchOrder(0, 2, cols, rows)).toBe(0);
    expect(stitchOrder(3, 2, cols, rows)).toBe(3);
    expect(stitchOrder(3, 1, cols, rows)).toBe(4);
    expect(stitchOrder(0, 1, cols, rows)).toBe(7);
    expect(stitchOrder(0, 0, cols, rows)).toBe(8);
    const all = new Set<number>();
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) all.add(stitchOrder(i, j, cols, rows));
    expect([...all].sort((a, b) => a - b)).toEqual([...Array(cols * rows).keys()]);
  });

  it('finds the first stitch in knitting order that has to be undone', () => {
    const a = knitPattern({ cols: 30, rows: 30, text: 'WARM', motif: 'fairisle', seed: 1 });
    expect(firstChange(a.cells, a.cells, 30, 30)).toBe(900);
    const b = knitPattern({ cols: 30, rows: 30, text: 'COZY', motif: 'fairisle', seed: 1 });
    const change = firstChange(a.cells, b.cells, 30, 30);
    for (let j = 0; j < 30; j++) {
      for (let i = 0; i < 30; i++) {
        if (a.cells[j * 30 + i] !== b.cells[j * 30 + i]) expect(stitchOrder(i, j, 30, 30)).toBeGreaterThanOrEqual(change);
      }
    }
    // The lower yoke is never touched: the change lies in the text.
    expect(change).toBeGreaterThanOrEqual(stitchOrder(0, a.text!.row + a.text!.height - 1, 30, 30) - 30);
  });
});

describe('<ane-knit>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 480, bottom: 360, width: 480, height: 360, toJSON: () => ({}),
    } as DOMRect);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const mount = (attrs = ''): KnitElement => {
    document.body.innerHTML = `<ane-knit ${attrs}><p>On top</p></ane-knit>`;
    return document.querySelector('ane-knit')!;
  };

  it('registers, keeps its content and describes the knitted text', () => {
    const el = mount('text="Stay | warm"');
    expect(el).toBeInstanceOf(KnitElement);
    expect(el.querySelector('p')?.textContent).toBe('On top');
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toBe('Knitted text: Stay warm');
    el.setAttribute('label', 'A red sweater that says stay warm');
    expect(canvas.getAttribute('aria-label')).toBe('A red sweater that says stay warm');
    el.removeAttribute('label');
    el.removeAttribute('text');
    expect(canvas.getAttribute('aria-label')).toBe('Knitted fabric');
  });

  it('lays out a chart for its size and stitch', () => {
    const el = mount('text="JOY" stitch="20"');
    const chart = el.chart!;
    expect(chart.cols).toBe(Math.ceil(480 / 20) + 1);
    expect(chart.rows).toBe(Math.ceil(360 / (20 * 0.72)) + 1);
    expect(chart.text?.lines).toEqual(['JOY']);
    el.setAttribute('stitch', '12');
    expect(el.chart!.cols).toBe(Math.ceil(480 / 12) + 1);
  });

  it('knits finer stitches when a word would not fit, instead of breaking it', () => {
    const el = mount('text="HELLO" stitch="18"');
    // 480 px at 18 px a stitch leaves 23 stitches for the text; HELLO needs 29.
    expect(el.chart!.text!.lines).toEqual(['HELLO']);
    expect(el.chart!.cols).toBeGreaterThan(Math.ceil(480 / 18) + 1);
    el.setAttribute('text', 'HI');
    expect(el.chart!.cols).toBe(Math.ceil(480 / 18) + 1);
  });

  it('falls back without WebGL: finished fabric, knit() and unravel() resolve at once', async () => {
    const el = mount('text="WARM"');
    expect(el.webgl).toBe(false);
    vi.advanceTimersByTime(50);
    expect(el.knitted).toBe(1);
    const done = vi.fn();
    el.addEventListener('ane-knit-done', done);
    await el.knit('COZY');
    expect(el.getAttribute('text')).toBe('COZY');
    expect(el.chart!.text!.lines).toEqual(['COZY']);
    expect(done).toHaveBeenCalled();
    await el.unravel();
    expect(el.knitted).toBe(0);
    expect(el.knitting).toBe(false);
    expect(el.phase).toBe('idle');
  });

  it('follows progress, and waits for knit() with trigger="manual"', async () => {
    const el = mount('text="UPLOAD" progress="0.4"');
    vi.advanceTimersByTime(50);
    expect(el.knitted).toBeCloseTo(0.4, 6);
    el.setAttribute('progress', '0.75');
    vi.advanceTimersByTime(50);
    expect(el.knitted).toBeCloseTo(0.75, 6);
    const manual = mount('text="LATER" trigger="manual"');
    vi.advanceTimersByTime(50);
    expect(manual.knitted).toBe(0);
    await manual.knit();
    expect(manual.knitted).toBe(1);
  });

  it('accepts odd attribute values without throwing', () => {
    const errors = vi.spyOn(console, 'error');
    const el = mount('text="★ 2027 ★"');
    for (const [name, value] of [['stitch', '-4'], ['stitch', 'big'], ['motif', 'tartan'], ['fuzz', '9'], ['give', 'NaN'], ['duration', '0'], ['progress', '2'], ['color', 'not-a-colour'], ['seed', '1e12']]) {
      el.setAttribute(name!, value!);
      vi.advanceTimersByTime(20);
    }
    expect(errors).not.toHaveBeenCalled();
    expect(el.chart!.cols).toBeGreaterThan(0);
  });

  it('follows the motion attribute', () => {
    const el = mount('motion="reduce"');
    expect(el.reducedMotion).toBe(true);
    el.setAttribute('motion', 'full');
    expect(el.reducedMotion).toBe(false);
  });

  it('settles pending promises and stops ticking when removed', async () => {
    const el = mount('text="BYE" trigger="manual"');
    const pending = el.knit();
    el.remove();
    await expect(pending).resolves.toBeUndefined();
    expect(getTickerStats().subscribers).toBe(0);
  });
});
