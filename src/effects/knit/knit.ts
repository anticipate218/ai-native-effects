import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, parseNumber, springStep } from '../../core/math';
import { KnitRenderer, type RGB } from './knit-gl';
import { colsFor, firstChange, GLYPH_ROWS, knitLines, knitPattern, lineWidth, MOTIFS, type KnitPattern, type Motif } from './knit-pattern';

export { colsFor, fitText, firstChange, glyph, knitLines, knitPattern, KNITTABLE, lineWidth, MOTIFS, stitchOrder, wrapLines } from './knit-pattern';
export type { KnitPattern, Motif, TextBlock } from './knit-pattern';

/** Row height as a fraction of the stitch width: stockinette stitches are wider than they are tall. */
export const ROW_RATIO = 0.72;
/** How long one stitch takes to be pulled up into place, ms (at speed 1). */
export const PULL_MS = 160;
/** Finest stitch the panel will knit to fit a long word, CSS px. */
export const MIN_STITCH = 8;
/** Unravelling runs this many times faster than knitting. */
export const UNRAVEL_RATE = 2.4;

const DEFAULTS = {
  color: '#a8242c',
  contrast: '#f1e6d0',
  accent: '#1d4a3b',
} as const;

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  width: 100%;
  min-height: var(--ane-size, 320px);
  overflow: hidden;
  isolation: isolate;
  touch-action: pan-y;
}
:host([hidden]) { display: none; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 0; }
.content { position: relative; z-index: 1; height: 100%; min-height: inherit; }
`;

type Phase = 'idle' | 'knit' | 'unravel';

interface Grid {
  cols: number;
  rows: number;
  cell: [number, number];
  origin: [number, number];
}

/** Parses a CSS colour to 0–255 RGB through a 2D canvas (any CSS colour syntax works). */
function cssRgb(probe: CanvasRenderingContext2D | null, value: string | null, fallback: RGB): RGB {
  if (!value || !probe) return fallback;
  probe.fillStyle = '#000';
  probe.fillStyle = value;
  const parsed = String(probe.fillStyle);
  if (parsed.startsWith('#') && parsed.length === 7) {
    return [parseInt(parsed.slice(1, 3), 16), parseInt(parsed.slice(3, 5), 16), parseInt(parsed.slice(5, 7), 16)];
  }
  const m = parsed.match(/rgba?\(([^)]+)\)/);
  if (!m) return fallback;
  const [r, g, b] = m[1]!.split(',').map((n) => parseFloat(n));
  return [r ?? 0, g ?? 0, b ?? 0].map((n) => clamp(Math.round(n), 0, 255)) as RGB;
}

const toLinear = (c: RGB): RGB => c.map((v) => (v / 255) ** 2.2) as RGB;

/**
 * `<ane-knit>`: a knitted panel. Your text is knitted into stockinette fabric in a contrast yarn,
 * with Fair Isle yokes, snowflakes or stripes around it. The fabric knits itself row by row (the
 * carriage runs back and forth, every stitch is pulled up out of the one below); pressing the wool
 * dents it, dragging pulls it and it springs back. Changing the text unravels the fabric down to the
 * first row that changes and knits the new rows back on.
 *
 * @attr text - knitted text; `|` or a newline breaks lines. Letters A–Z, digits and `. , ! ? ' - + : / & ♥ ★ ❄`
 * @attr color - main yarn, default `#a8242c`
 * @attr contrast - text yarn, default `#f1e6d0`
 * @attr accent - motif yarn, default `#1d4a3b`
 * @attr motif - `fairisle` (default) | `snow` | `stripes` | `none`
 * @attr stitch - stitch width in CSS px, `8`-`48`, default `18`
 * @attr fuzz - halo of stray fibres, `0`-`1`, default `0.5`
 * @attr give - how far the wool gives under the pointer, `0` (stiff)-`2`, default `1`
 * @attr duration - time to knit the whole panel in ms, `400`-`20000`, default `2800`
 * @attr trigger - `view` (default: knits when first scrolled into view) | `manual` (waits for `knit()`) | `instant` (starts knitted)
 * @attr progress - `0`-`1`: when present the app drives how much is knitted (e.g. as a progress bar)
 * @attr label - accessible description (default: the knitted text)
 * @attr quality - render scale `0.3`-`1`, default `1` (adaptive)
 * @attr seed, speed (time scale of the knitting), motion, size (minimum height)
 * @fires ane-knit-done - when the panel is fully knitted (`detail.text`)
 * @cssprop --ane-size
 */
export class KnitElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'text', 'color', 'contrast', 'accent', 'motif', 'stitch', 'fuzz', 'give', 'duration', 'trigger', 'progress', 'label', 'quality', 'seed',
    ];
  }

  #canvas!: HTMLCanvasElement;
  #gl: KnitRenderer | null = null;
  #probe: CanvasRenderingContext2D | null = null;
  #ro: ResizeObserver | null = null;
  #width = 0;
  #height = 0;
  #scale = 1;
  #quality = 1;
  #frameTimes: number[] = [];
  #lastReal = 0;
  #lastTick = 0;
  #frames = 0;
  #dirty = true;

  #grid: Grid | null = null;
  #chart: KnitPattern | null = null;
  #pending: KnitPattern | null = null;
  /** The grid of a pending chart knitted at a different gauge. */
  #pendingGrid: Grid | null = null;
  #palette: [RGB, RGB, RGB] = [toLinear([168, 36, 44]), toLinear([241, 230, 208]), toLinear([29, 74, 59])];
  #paletteCss: [string, string, string] = [DEFAULTS.color, DEFAULTS.contrast, DEFAULTS.accent];

  // Knitting state, in stitches of knitting order.
  #frontier = 0;
  #from = 0;
  #unravelTo = 0;
  #phase: Phase = 'idle';
  /** Fraction of the panel that should end up knitted. */
  #goal = 1;
  #waiters: Array<() => void> = [];
  #seen = false;

  // Pointer.
  #pointer: { x: number; y: number; mouse: boolean } | null = null;
  #press: { x: number; y: number; id: number } | null = null;
  #dent: [number, number] = [0, 0];
  #dentS = 0;
  #dentV = 0;
  #pull: [number, number] = [0, 0];
  #pullV: [number, number] = [0, 0];

  /** Whether the WebGL2 renderer is running (otherwise a still, flat drawing of the fabric shows). */
  get webgl(): boolean {
    return this.#gl != null;
  }

  /** `true` while stitches are being knitted or unravelled. */
  get knitting(): boolean {
    return this.#phase !== 'idle';
  }

  /** What the needles are doing: `'knitting'`, `'unravelling'` or `'idle'`. */
  get phase(): 'idle' | 'knitting' | 'unravelling' {
    return this.#phase === 'knit' ? 'knitting' : this.#phase === 'unravel' ? 'unravelling' : 'idle';
  }

  /** Fraction of the panel knitted so far, `0`–`1`. */
  get knitted(): number {
    const total = this.#total();
    return total ? clamp(this.#frontier / total, 0, 1) : 0;
  }

  /** Columns and rows of stitches, and where the text landed (`null` before the first layout). */
  get chart(): KnitPattern | null {
    return this.#pending ?? this.#chart;
  }

  /** Frames rendered so far (the renderer idles while nothing moves). */
  get frames(): number {
    return this.#frames;
  }

  /** Canvas pixels per CSS pixel. */
  get renderScale(): number {
    return this.#scale;
  }

  /**
   * Knits the panel. With `text`, changes the text first: the fabric unravels down to the first
   * row that changes and knits back up. Resolves when the knitting is done.
   */
  knit(text?: string): Promise<void> {
    this.#goal = 1;
    if (text !== undefined && text !== this.getAttribute('text')) this.setAttribute('text', text);
    this.#dirty = true;
    return this.#settled();
  }

  /** Unravels the whole panel. Resolves when the last stitch is gone. */
  unravel(): Promise<void> {
    this.#goal = 0;
    this.#dirty = true;
    return this.#settled();
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><canvas role="img"></canvas><div class="content" part="content"><slot></slot></div>`;
    this.#canvas = root.querySelector('canvas')!;
    try {
      this.#probe = document.createElement('canvas').getContext('2d');
    } catch {
      this.#probe = null;
    }
    this.#syncLabel();
    this.#syncPalette();
    this.#goal = this.#initialGoal();
    this.addEventListener('pointerdown', this.#onDown);
    this.addEventListener('pointermove', this.#onMove);
    this.addEventListener('pointerup', this.#onUp);
    this.addEventListener('pointercancel', this.#onUp);
    this.addEventListener('pointerleave', this.#onLeave);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.#gl) this.#initRenderer();
    if (!this.#ro && typeof ResizeObserver === 'function') {
      this.#ro = new ResizeObserver(() => this.#fit());
      this.#ro.observe(this);
    }
    this.#fit();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#ro?.disconnect();
    this.#ro = null;
    this.#pointer = null;
    this.#press = null;
    if (this.#gl) {
      this.#gl.dispose();
      this.#gl = null;
      const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
      this.#canvas.replaceWith(fresh);
      this.#canvas = fresh;
      this.#width = this.#height = 0;
    }
    this.#finish();
  }

  protected override attributeChanged(name: string): void {
    switch (name) {
      case 'text':
      case 'motif':
      case 'seed':
        this.#syncLabel();
        this.#relayout(true);
        break;
      case 'stitch':
        this.#relayout(false);
        break;
      case 'color':
      case 'contrast':
      case 'accent':
        this.#syncPalette();
        break;
      case 'progress':
      case 'trigger':
        this.#goal = this.#initialGoal();
        break;
      case 'label':
        this.#syncLabel();
        break;
      case 'quality':
        this.#quality = this.#baseQuality();
        this.#resizeCanvas();
        break;
    }
    this.#dirty = true;
    // Out of view (once seen) or with reduced motion, changes apply at once.
    if (this.reducedMotion || (!this.onScreen && this.#seen)) this.#jump();
    if (!this.#gl) this.#paintFallback();
    else if (this.#width) this.#render();
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) {
      this.#press = null;
      this.#dentS = this.#dentV = 0;
      this.#pull = [0, 0];
      this.#pullV = [0, 0];
      this.#jump();
    }
    this.#dirty = true;
  }

  protected override visibilityChanged(visible: boolean): void {
    this.#lastTick = 0;
    // Changes requested while out of view finish at once (nobody is watching them knit).
    if (!visible && this.#seen) this.#jump();
  }

  // --- setup -------------------------------------------------------------------------

  #num(name: string, fallback: number, min: number, max: number): number {
    return parseNumber(this.getAttribute(name), fallback, min, max);
  }

  #initialGoal(): number {
    if (this.hasAttribute('progress')) return this.#num('progress', 0, 0, 1);
    if (this.getAttribute('trigger') === 'manual') return this.#phase === 'idle' && this.#frontier <= 0 ? 0 : this.#goal;
    return 1;
  }

  #baseQuality(): number {
    const q = this.#num('quality', 1, 0.3, 1);
    // Software rasterisers (no GPU) shade every stitch on the CPU: start well below full resolution.
    return this.#gl?.software ? Math.min(q, 0.4) : q;
  }

  #text(): string {
    return this.getAttribute('text') ?? '';
  }

  #motif(): Motif {
    const m = this.getAttribute('motif') as Motif | null;
    return m && MOTIFS.includes(m) ? m : 'fairisle';
  }

  #seed(): number {
    return Math.round(parseNumber(this.getAttribute('seed'), 5, 0, 1e9));
  }

  #syncLabel(): void {
    const text = this.#text().replace(/\s*\|\s*/g, ' ').trim();
    const label = this.getAttribute('label') || (text ? `Knitted text: ${text}` : 'Knitted fabric');
    this.#canvas.setAttribute('aria-label', label);
  }

  #syncPalette(): void {
    const names = ['color', 'contrast', 'accent'] as const;
    const rgb = names.map((name) => {
      const fallback = cssRgb(this.#probe, DEFAULTS[name], [128, 128, 128]);
      return cssRgb(this.#probe, this.getAttribute(name), fallback);
    }) as [RGB, RGB, RGB];
    this.#palette = rgb.map(toLinear) as [RGB, RGB, RGB];
    this.#paletteCss = rgb.map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`) as [string, string, string];
  }

  #initRenderer(): void {
    this.#gl = KnitRenderer.create(this.#canvas);
    if (!this.#gl) {
      // A canvas that already holds a (failed) WebGL context cannot give a 2D one: start afresh.
      const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
      this.#canvas.replaceWith(fresh);
      this.#canvas = fresh;
    }
    this.toggleAttribute('data-gl', !!this.#gl);
    this.#width = this.#height = 0;
    this.#quality = this.#baseQuality();
    if (this.#chart && this.#gl) this.#gl.setChart(this.#chart.cells, this.#chart.cols, this.#chart.rows);
    this.#dirty = true;
  }

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const resized = Math.abs(rect.width - this.#width) > 0.5 || Math.abs(rect.height - this.#height) > 0.5;
    this.#width = rect.width;
    this.#height = rect.height;
    if (!resized) return;
    this.#relayout(false);
    this.#resizeCanvas();
    this.#dirty = true;
    if (!this.#gl) this.#paintFallback();
    else this.#render(); // resizing clears the canvas: draw now, not on the next frame
  }

  #resizeCanvas(): void {
    if (!this.#gl || !this.#width) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    let scale = dpr * this.#quality;
    const area = this.#width * this.#height;
    if (area * scale * scale > 1_400_000) scale = Math.sqrt(1_400_000 / area);
    this.#scale = scale;
    this.#canvas.width = Math.max(1, Math.round(this.#width * scale));
    this.#canvas.height = Math.max(1, Math.round(this.#height * scale));
    this.#dirty = true;
  }

  // --- chart and knitting ------------------------------------------------------------

  #makeGrid(): Grid {
    const max = this.#num('stitch', 18, MIN_STITCH, 48);
    // Every word must fit on one line at the smallest letter size: knit finer when it does not.
    const lines = knitLines(this.#text());
    const longest = lines.flatMap((line) => line.split(' ')).reduce((n, word) => Math.max(n, lineWidth(word)), 0);
    let w = max;
    if (longest) {
      const rows = lines.length * (GLYPH_ROWS + 2) + 4;
      w = clamp(Math.min(this.#width / (colsFor(longest) - 1), this.#height / (rows * ROW_RATIO)), MIN_STITCH, max);
    }
    const h = w * ROW_RATIO;
    // Half a stitch more than fits on every side, so the fabric runs off the edges.
    const cols = Math.ceil(this.#width / w) + 1;
    const rows = Math.ceil(this.#height / h) + 1;
    return { cols, rows, cell: [w, h], origin: [(this.#width - cols * w) / 2, (this.#height - rows * h) / 2] };
  }

  /** Stitches in the panel plus the run-out of the last one: the frontier of a finished panel. */
  #total(grid = this.#grid): number {
    if (!grid) return 0;
    const n = grid.cols * grid.rows;
    return n + this.#window(grid);
  }

  /** Stitches the front runs ahead while one stitch is pulled up into place. */
  #window(grid = this.#grid): number {
    if (!grid) return 1;
    const n = grid.cols * grid.rows;
    const duration = this.#num('duration', 2800, 400, 20000);
    return Math.max(1, (n * PULL_MS) / Math.max(1, duration - PULL_MS));
  }

  /** Stitches per ms (speed 1). */
  #rate(): number {
    return this.#total() / this.#num('duration', 2800, 400, 20000);
  }

  /**
   * Lays the chart out again. Same grid size and `animate`: the fabric unravels down to the first
   * changed stitch and knits back (if that stitch is already knitted). Otherwise (new size, first
   * layout) the new chart replaces the old one and the knitted fraction is kept.
   */
  #relayout(animate: boolean): void {
    if (!this.#width || !this.#height) return;
    const grid = this.#makeGrid();
    const chart = knitPattern({ cols: grid.cols, rows: grid.rows, text: this.#text(), motif: this.#motif(), seed: this.#seed() });
    const old = this.#grid;
    const shown = this.#chart;
    if (!old || !shown) {
      // The first layout starts empty (or finished with trigger="instant").
      this.#grid = grid;
      this.#frontier = this.getAttribute('trigger') === 'instant' ? this.#goal * this.#total(grid) : 0;
      this.#from = this.#unravelTo = 0;
      this.#setChart(chart);
      return;
    }
    const sameSize = old.cols === grid.cols && old.rows === grid.rows && Math.abs(old.cell[0] - grid.cell[0]) < 1e-6;
    if (!sameSize && animate && this.#frontier > 0) {
      // A new gauge (the text needs finer stitches, or allows coarser ones): unravel everything,
      // then knit the new chart from the bottom.
      this.#pending = chart;
      this.#pendingGrid = grid;
      this.#unravelTo = this.#from = 0;
      this.#phase = 'unravel';
      return;
    }
    this.#pendingGrid = null;
    if (!sameSize || !animate) {
      // A new size: the new chart replaces the old one and the knitted fraction is kept.
      const fraction = this.#frontier / Math.max(1, this.#total(old));
      const fromFraction = this.#from / Math.max(1, this.#total(old));
      this.#grid = grid;
      this.#frontier = fraction * this.#total(grid);
      this.#from = Math.min(fromFraction * this.#total(grid), this.#frontier);
      this.#unravelTo = Math.min(this.#unravelTo, this.#frontier);
      this.#pending = null;
      this.#setChart(chart);
      return;
    }
    this.#grid = grid;
    // Compared with what is on show (a chart still waiting for its unravel is simply replaced).
    const change = firstChange(shown.cells, chart.cells, grid.cols, grid.rows);
    if (change >= grid.cols * grid.rows || this.#frontier <= change) {
      // Identical, or not knitted that far yet: the new rows will simply be knitted.
      this.#pending = null;
      this.#setChart(chart);
      return;
    }
    // Unravel down to the first changed stitch (nothing before it is touched), swap, knit back up.
    this.#pending = chart;
    this.#unravelTo = change;
    this.#from = change;
    this.#phase = 'unravel';
  }

  #setChart(chart: KnitPattern): void {
    this.#chart = chart;
    this.#gl?.setChart(chart.cells, chart.cols, chart.rows);
    this.#dirty = true;
  }

  /** Finishes whatever is in flight: swaps a pending chart and puts the frontier at its goal. */
  #jump(): void {
    if (!this.#grid) return;
    this.#swap();
    const total = this.#total();
    this.#frontier = this.#goal * total;
    this.#from = Math.min(this.#from, this.#frontier);
    this.#unravelTo = this.#frontier;
    const wasKnitting = this.#phase !== 'idle';
    this.#phase = 'idle';
    this.#dirty = true;
    if (wasKnitting || this.#waiters.length) this.#done();
  }

  /** Puts a pending chart (and its gauge) on the needles. */
  #swap(): void {
    if (!this.#pending) return;
    if (this.#pendingGrid) this.#grid = this.#pendingGrid;
    this.#pendingGrid = null;
    this.#setChart(this.#pending);
    this.#pending = null;
  }

  #settled(): Promise<void> {
    // Out of view, with reduced motion or without WebGL there is nothing to watch: finish now.
    if (!this.onScreen || this.reducedMotion || !this.#gl) this.#jump();
    const atGoal = !!this.#grid && this.#phase === 'idle' && !this.#pending && Math.abs(this.#goal * this.#total() - this.#frontier) < 1e-6;
    if (atGoal) return Promise.resolve();
    return new Promise((resolve) => this.#waiters.push(resolve));
  }

  #done(): void {
    if (this.#goal >= 1 && this.#frontier >= this.#total() - 1e-6) {
      this.dispatchEvent(new CustomEvent('ane-knit-done', { detail: { text: this.#text() }, bubbles: true, composed: true }));
    }
    this.#finish();
  }

  #finish(): void {
    const waiters = this.#waiters;
    this.#waiters = [];
    waiters.forEach((resolve) => resolve());
  }

  /** Advances the knitting front by `dt` ms of knitting time. */
  #advance(dt: number): void {
    if (!this.#grid) return;
    const total = this.#total();
    const goal = this.#goal * total;
    const step = this.#rate() * dt;
    if (this.#pending) {
      this.#phase = 'unravel';
      this.#frontier = Math.max(this.#unravelTo, this.#frontier - step * UNRAVEL_RATE);
      if (this.#frontier <= this.#unravelTo + 1e-6) {
        this.#swap();
        this.#phase = this.#goal * this.#total() > this.#frontier ? 'knit' : 'idle';
      }
      this.#dirty = true;
      return;
    }
    if (Math.abs(goal - this.#frontier) < 1e-6) {
      // Snap exactly: a last step can leave a rounding residue (knitted would read 1e-15).
      this.#frontier = goal;
      if (this.#phase !== 'idle') {
        this.#phase = 'idle';
        this.#done();
      } else if (this.#waiters.length) {
        this.#finish();
      }
      return;
    }
    if (goal > this.#frontier) {
      this.#phase = 'knit';
      this.#frontier = Math.min(goal, this.#frontier + step);
    } else {
      // Unravelling (progress went down, or unravel()): nothing below the goal is touched.
      this.#phase = 'unravel';
      this.#from = Math.min(this.#from, goal);
      this.#frontier = Math.max(goal, this.#frontier - step * UNRAVEL_RATE);
    }
    this.#dirty = true;
  }

  // --- input -------------------------------------------------------------------------

  #give(): number {
    return this.reducedMotion || !this.#gl ? 0 : this.#num('give', 1, 0, 2);
  }

  #local(e: PointerEvent): { x: number; y: number } {
    const r = this.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  #onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.#give() <= 0) return;
    const p = this.#local(e);
    this.#pointer = { ...p, mouse: e.pointerType === 'mouse' };
    this.#press = { ...p, id: e.pointerId };
    this.#dent = [p.x, p.y];
    try {
      this.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no active pointer */
    }
    this.#dirty = true;
  };

  #onMove = (e: PointerEvent): void => {
    if (this.#give() <= 0) return;
    const p = this.#local(e);
    const mouse = e.pointerType === 'mouse';
    // A mouse dents the wool on hover; touch and pen only while pressed.
    if (!mouse && !this.#press) return;
    this.#pointer = { ...p, mouse };
    if (!this.#press) this.#dent = [p.x, p.y];
    this.#dirty = true;
  };

  #onUp = (e: PointerEvent): void => {
    if (this.#press && this.#press.id !== e.pointerId) return;
    // The fabric springs back from where it was dragged; the dent stays where the pointer is.
    const was = !!this.#press;
    this.#press = null;
    if (e.pointerType !== 'mouse') this.#pointer = null;
    if (was) this.#dirty = true;
  };

  #onLeave = (e: PointerEvent): void => {
    // Only the host's own leave counts (shadow children retarget theirs to the host).
    if (e.composedPath()[0] !== this) return;
    if (!this.#press) this.#pointer = null;
    if (this.#give() > 0) this.#dirty = true;
  };

  /** Springs the dent and the pull; returns whether anything still moves. */
  #springs(realMs: number): boolean {
    const give = this.#give();
    const pressed = !!this.#press && give > 0;
    const hover = !!this.#pointer && this.#pointer.mouse;
    const target = give <= 0 ? 0 : pressed ? 1 : hover ? 0.42 : 0;
    [this.#dentS, this.#dentV] = springStep(this.#dentS, this.#dentV, target, realMs, 260, 26);
    let pull: [number, number] = [0, 0];
    if (pressed && this.#pointer) {
      const reach = this.#dentRadius() * 0.9 * give;
      const dx = this.#pointer.x - this.#press!.x;
      const dy = this.#pointer.y - this.#press!.y;
      const len = Math.hypot(dx, dy);
      // Soft limit: the wool resists more the further it is pulled.
      const k = len > 0 ? (reach * Math.tanh(len / reach)) / len : 0;
      pull = [dx * k, dy * k];
    }
    const [stiff, damping] = pressed ? [520, 40] : [170, 7.5];
    for (const a of [0, 1] as const) {
      const [x, v] = springStep(this.#pull[a], this.#pullV[a], pull[a], realMs, stiff, damping);
      this.#pull[a] = x;
      this.#pullV[a] = v;
    }
    if (pressed && this.#pointer) this.#dent = [this.#pointer.x, this.#pointer.y];
    const settled =
      Math.abs(this.#dentS - target) < 2e-3 && Math.abs(this.#dentV) < 2e-3 &&
      Math.hypot(this.#pull[0] - pull[0], this.#pull[1] - pull[1]) < 0.05 && Math.hypot(...this.#pullV) < 0.5;
    if (settled) {
      this.#dentS = target;
      this.#dentV = 0;
      this.#pull = pull;
      this.#pullV = [0, 0];
    }
    return !settled;
  }

  #dentRadius(): number {
    return clamp(this.#num('stitch', 18, 8, 48) * 4.4, 44, 180);
  }

  // --- frame -------------------------------------------------------------------------

  protected tick(deltaMs: number): void {
    const now = performance.now();
    const realMs = this.#lastTick ? Math.min(100, Math.max(0, now - this.#lastTick)) : 16;
    this.#lastTick = now;
    if (!this.#grid) return;
    this.#seen = true;
    if (this.reducedMotion) {
      if (this.#phase !== 'idle' || this.#pending || Math.abs(this.#goal * this.#total() - this.#frontier) > 1e-6) this.#jump();
    } else {
      this.#advance(deltaMs);
    }
    const moving = this.#springs(realMs);
    if (!moving && !this.#dirty) {
      this.#lastReal = 0;
      return;
    }
    if (!this.#gl) {
      this.#paintFallback();
      return;
    }
    this.#adapt(now);
    this.#render();
  }

  /** Lowers the render quality when consecutive rendered frames run slow (e.g. software WebGL). */
  #adapt(now: number): void {
    if (this.#lastReal && now - this.#lastReal <= 250) {
      this.#frameTimes.push(now - this.#lastReal);
      if (this.#frameTimes.length > 15) this.#frameTimes.shift();
      const avg = this.#frameTimes.reduce((a, b) => a + b, 0) / this.#frameTimes.length;
      // Eight slow frames in a row are enough to step down (knitting often lasts only a couple of seconds).
      if (this.#frameTimes.length >= 8 && avg > 24 && this.#quality > 0.3) {
        this.#quality = Math.max(0.3, this.#quality * 0.75);
        this.#frameTimes = [];
        this.#resizeCanvas();
      }
    } else {
      this.#frameTimes = [];
    }
    this.#lastReal = now;
  }

  #render(): void {
    const gl = this.#gl;
    const grid = this.#grid;
    if (!gl || !grid || !this.#chart) return;
    gl.render({
      width: this.#width,
      height: this.#height,
      origin: grid.origin,
      cell: grid.cell,
      cols: this.#chart.cols,
      rows: this.#chart.rows,
      palette: this.#palette,
      frontier: this.#frontier,
      from: this.#from,
      window: this.#window(),
      dent: [this.#dent[0], this.#dent[1], this.#dentRadius(), this.#dentS * this.#num('give', 1, 0, 2)],
      pull: this.#pull,
      fuzz: this.#num('fuzz', 0.5, 0, 1),
      seed: this.#seed(),
    });
    this.#dirty = false;
    this.#frames++;
  }

  /** Without WebGL: the finished fabric, drawn once with flat yarn (no knitting, no pointer). */
  #paintFallback(): void {
    if (this.#gl || !this.#width || !this.#grid || !this.#chart) return;
    this.#jump();
    const k = Math.min(globalThis.devicePixelRatio || 1, 2);
    const canvas = this.#canvas;
    canvas.width = Math.max(1, Math.round(this.#width * k));
    canvas.height = Math.max(1, Math.round(this.#height * k));
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    try {
      const { cols, rows, cells } = this.#chart;
      const [w, h] = this.#grid.cell;
      const [ox, oy] = this.#grid.origin;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, this.#width, this.#height);
      ctx.globalAlpha = 1;
      ctx.fillStyle = this.#paletteCss[0];
      ctx.fillRect(0, 0, this.#width, this.#height);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(0, 0, this.#width, this.#height);
      const angle = Math.atan2(0.26 * w, 1.44 * h);
      for (let j = rows - 1; j >= 0; j--) {
        for (let i = 0; i < cols; i++) {
          ctx.fillStyle = this.#paletteCss[cells[j * cols + i] ?? 0]!;
          const x = ox + (i + 0.5) * w;
          const y = oy + j * h + 0.31 * h;
          for (const s of [-1, 1]) {
            ctx.beginPath();
            ctx.ellipse(x + s * 0.205 * w, y, 0.215 * w, 0.75 * h, -s * angle, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      this.#dirty = false;
      this.#frames++;
    } catch {
      /* a partial 2D context (e.g. a DOM shim) cannot paint */
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-knit': KnitElement;
  }
}

/** Registers `<ane-knit>` (or a custom tag name). Safe to call more than once. */
export function defineKnit(tag = 'ane-knit'): void {
  defineElement(tag, KnitElement);
}
