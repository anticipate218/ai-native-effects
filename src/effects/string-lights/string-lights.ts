import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, parseNumber, springStep } from '../../core/math';
import {
  AMBIENT_PERIOD,
  BULBS,
  canopyLayout,
  cocRadius,
  curtainLayout,
  emberAmount,
  flickerLevel,
  hash01,
  heatStep,
  LAYOUTS,
  lightOutput,
  mixRgb,
  paintOrder,
  parseRgb,
  patternLevel,
  PATTERNS,
  pick,
  powerOnDelay,
  splitColors,
  strandPoints,
  STUTTER_END,
  stutterOff,
  swayOffset,
  swingAngle,
  type BulbStyle,
  type Layout,
  type Pattern,
  type RGB,
  type Strand,
} from './lights-model';
import { Rope, SIM_HZ } from './rope';
import { BULB_DROP, bokehSprite, bulbSprites, haloSprite, type BulbSprites } from './sprites';

export {
  AMBIENT_PERIOD,
  DEPTH_RANGE,
  canopyLayout,
  cocRadius,
  curtainLayout,
  patternLevel,
  powerOnDelay,
  scaleAt,
  splitColors,
  strandPoints,
  swayOffset,
  swingAngle,
} from './lights-model';
export type { BulbStyle, Layout, Pattern, Strand } from './lights-model';

const DEFAULT_COLOR = '#ffb35c';
const WIRE: Record<BulbStyle, string> = { globe: '#15110e', edison: '#18120d', fairy: '#8f6238' };
/** Gravity in CSS px / s² for the nearest string (farther strings scale with their depth). */
const GRAVITY = 2400;
/** How long a plucked bulb's loose contact flickers (ms). */
const FLICKER_MS = 560;

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  width: 100%;
  min-height: var(--ane-size, 360px);
  overflow: hidden;
  isolation: isolate;
  background: radial-gradient(140% 100% at 50% 0%, #1e1826 0%, #0f0c16 46%, #07060b 100%);
  color-scheme: dark;
  touch-action: pan-y;
}
:host([hidden]) { display: none; }
:host([data-wire-hover]) { cursor: grab; }
:host([data-wire-held]) { cursor: grabbing; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 0; pointer-events: none; }
.content { position: relative; z-index: 1; height: 100%; min-height: inherit; }
`;

/** One string at runtime: its layout, its rope and where everything was last drawn. */
interface Run {
  spec: Strand;
  rope: Rope;
  /** Arc position (0–1) of every wire point and every bulb. */
  u: Float64Array;
  bulbU: Float64Array;
  /** Index of this string's first bulb in the element-wide bulb arrays. */
  first: number;
  /** Drawn wire points, bulb pivots, angles and glass centres (simulation + breeze), CSS px. */
  wx: Float64Array;
  wy: Float64Array;
  px: Float64Array;
  py: Float64Array;
  angle: Float64Array;
  cx: Float64Array;
  cy: Float64Array;
}

interface Held {
  run: Run;
  particle: number;
  id: number;
  x0: number;
  y0: number;
  /** Offset from the pointer to the grabbed particle's simulated position. */
  dx: number;
  dy: number;
  at: number;
  moved: boolean;
}

/**
 * `<ane-string-lights>`: festoon string lights hung across the top of a night hero (or a curtain of fairy lights).
 * Bulbs swing on a breeze; strings at different depths are seen through a lens, so far strings melt into bokeh
 * and `focus` racks between them. Brush the strings with the pointer, pull one down and let go, tap to pluck
 * (a loose bulb flickers), and switch the power off and on: the current runs along each string and every
 * filament warms up from red. Put your own content inside to layer it on top.
 *
 * @attr layout - `canopy` (swags across the top, default) | `curtain` (strands hanging from the top edge)
 * @attr bulb - `globe` (default for canopy) | `edison` | `fairy` (default for curtain)
 * @attr color - light colour, or several comma-separated colours for a multicolour string; default `#ffb35c`
 * @attr wire - wire colour (default per bulb: black, or copper for fairy lights)
 * @attr strings - number of strings (canopy `1`-`8`, default `4`) or strands (curtain `1`-`48`, default by width)
 * @attr bulb-size, spacing - nearest bulb diameter and spacing in CSS px (default: from the element's width)
 * @attr sag - how deep the strings hang (`0`-`2`, default `1`)
 * @attr focus - depth in focus, `0` (nearest string) to `1` (farthest); changes rack smoothly
 * @attr blur - out-of-focus blur (aperture), `0` (all sharp) to `2`, default `1`
 * @attr glow - halo and haze, `0`-`2`, default `1`
 * @attr sway - ambient breeze, `0`-`2`, default `1`
 * @attr pattern - `steady` (default) | `twinkle` | `chase` | `wave`
 * @attr power - `on` (default) | `off`; switching animates
 * @attr interactive - `false` ignores the pointer
 * @attr label - accessible description (the lights are decorative otherwise)
 * @attr seed, speed (time scale of the breeze and the patterns; your touches run in real time), motion, size (minimum height)
 * @cssprop --ane-size
 * @fires ane-string-lights-change - `{ power }` when the power is switched
 */
export class StringLightsElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'layout', 'bulb', 'color', 'wire', 'strings', 'bulb-size', 'spacing', 'sag', 'focus', 'blur', 'glow', 'sway', 'pattern', 'power', 'interactive', 'label', 'seed',
    ];
  }

  #canvas!: HTMLCanvasElement;
  #ctx: CanvasRenderingContext2D | null = null;
  #haze: HTMLCanvasElement | null = null;
  #hazeCtx: CanvasRenderingContext2D | null = null;
  #probe: CanvasRenderingContext2D | null = null;
  #ro: ResizeObserver | null = null;
  #width = 0;
  #height = 0;
  /** Canvas pixels per CSS pixel. */
  #k = 1;
  #quality = 1;
  #frameTimes: number[] = [];
  #lastReal = 0;

  #style: BulbStyle = 'globe';
  #runs: Run[] = [];
  #order: number[] = [];
  #nearBulb = 24;
  #colors: RGB[] = [[255, 179, 92]];
  #wire = WIRE.globe;
  #sprites = new Map<string, BulbSprites | null>();
  #halos: Array<HTMLCanvasElement | null> = [];
  #bokeh: Array<HTMLCanvasElement | null> = [];
  #emberBokeh: HTMLCanvasElement | null = null;

  #heat = new Float32Array(0);
  #onAt = new Float32Array(0);
  #flickerAt = new Float64Array(0);
  #bright = new Float32Array(0);
  #ember = new Float32Array(0);
  #maxDelay = 0;
  #on = true;
  #powerClock = 0;
  #powering = false;

  #focus = 0;
  #focusV = 0;
  #focusReady = false;
  #clock = 0;
  #flickerUntil = 0;
  #simAcc = 0;
  #lastTick = 0;
  #dirty = true;
  #frames = 0;
  #hazeTick = 0;
  #pointer: { x: number; y: number } | null = null;
  #held: Held | null = null;

  /** `on` or `off` (the switch position; the filaments may still be warming up or cooling down). */
  get power(): 'on' | 'off' {
    return this.#on ? 'on' : 'off';
  }

  /** Mean light output of all bulbs, 0 (dark) to 1 (all fully lit). */
  get lit(): number {
    const heat = this.#heat;
    if (!heat.length) return this.#on ? 1 : 0;
    let sum = 0;
    for (let i = 0; i < heat.length; i++) sum += lightOutput(heat[i]!);
    return sum / heat.length;
  }

  /** `true` while any string is still moving after a touch (the breeze alone does not count). */
  get swinging(): boolean {
    return this.#runs.some((run) => run.rope.active);
  }

  /** Number of bulbs currently hung. */
  get bulbCount(): number {
    return this.#heat.length;
  }

  /** Number of strings (or strands) currently hung. */
  get stringCount(): number {
    return this.#runs.length;
  }

  /**
   * Where every bulb is drawn right now (element CSS px, the centre of the glass), with its string's depth
   * (`z`, 0 nearest) and its light output (0–1): handy to pin a label to a bulb or to aim a test.
   */
  get bulbs(): Array<{ x: number; y: number; z: number; string: number; light: number }> {
    const out: Array<{ x: number; y: number; z: number; string: number; light: number }> = [];
    this.#runs.forEach((run, s) => {
      for (let b = 0; b < run.bulbU.length; b++) {
        const g = run.first + b;
        out.push({ x: run.cx[b]!, y: run.cy[b]!, z: run.spec.z, string: s, light: lightOutput(this.#heat[g]!) });
      }
    });
    return out;
  }

  /** The depth in focus right now (it eases towards the `focus` attribute). */
  get focusDepth(): number {
    return this.#focus;
  }

  /** Frames drawn so far. */
  get frames(): number {
    return this.#frames;
  }

  switchOn(): void {
    this.setAttribute('power', 'on');
  }

  switchOff(): void {
    this.setAttribute('power', 'off');
  }

  toggle(): void {
    this.setAttribute('power', this.#on ? 'off' : 'on');
  }

  /**
   * Plucks the string nearest to (x, y) (element CSS px; default: the middle of the nearest string) as if a
   * finger flicked it: it bounces, its bulbs swing and the ones near the spot flicker. `strength` 0–3.
   * Returns `false` when nothing can move (no strings yet, reduced motion).
   */
  pluck(x?: number, y?: number, strength = 1): boolean {
    if (this.reducedMotion || !this.#runs.length) return false;
    let target: { run: Run; particle: number } | null = null;
    if (x == null || y == null) {
      const run = this.#runs.reduce((a, b) => (b.spec.z < a.spec.z ? b : a));
      target = { run, particle: Math.floor(run.rope.wireCount / 2) };
    } else {
      target = this.#nearest(x, y, Number.POSITIVE_INFINITY);
    }
    if (!target) return false;
    this.#pluckAt(target.run, target.particle, clamp(strength, 0, 3));
    return true;
  }

  // --- lifecycle -----------------------------------------------------------------------

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><canvas aria-hidden="true"></canvas><div class="content" part="content"><slot></slot></div>`;
    this.#canvas = root.querySelector('canvas')!;
    this.#ctx = context2d(this.#canvas);
    this.#probe = context2d(document.createElement('canvas'));
    this.#on = this.getAttribute('power') !== 'off';
    this.#syncLabel();
    this.#syncColors();
    this.addEventListener('pointerdown', this.#onDown);
    this.addEventListener('pointermove', this.#onMove);
    this.addEventListener('pointerup', this.#onUp);
    this.addEventListener('pointercancel', this.#onCancel);
    this.addEventListener('lostpointercapture', this.#onCancel);
    this.addEventListener('pointerleave', this.#onLeave);
  }

  override connectedCallback(): void {
    super.connectedCallback();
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
    this.#drop();
  }

  protected override attributeChanged(name: string): void {
    switch (name) {
      case 'layout':
      case 'bulb':
      case 'strings':
      case 'bulb-size':
      case 'spacing':
      case 'sag':
      case 'seed':
        this.#rebuild();
        break;
      case 'color':
      case 'wire':
        this.#syncColors();
        break;
      case 'power':
        this.#setPower(this.getAttribute('power') !== 'off');
        break;
      case 'label':
        this.#syncLabel();
        break;
      case 'focus':
        if (!this.onScreen) {
          this.#focus = this.#focusTarget();
          this.#focusV = 0;
        }
        break;
      case 'interactive':
        if (!this.#interactive()) this.#drop();
        break;
    }
    this.#dirty = true;
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) {
      this.#drop();
      for (const run of this.#runs) run.rope.rest();
      this.#flickerAt.fill(-1);
      this.#settlePower();
      this.#focus = this.#focusTarget();
      this.#focusV = 0;
    }
    this.#dirty = true;
  }

  protected override visibilityChanged(visible: boolean): void {
    this.#lastTick = 0;
    if (visible) return;
    // Nobody sees the rest of a transition while the loop is paused off-screen: finish it now.
    this.#drop();
    for (const run of this.#runs) run.rope.rest();
    this.#flickerAt.fill(-1);
    if (this.#powering) this.#settlePower();
    this.#focus = this.#focusTarget();
    this.#focusV = 0;
    this.#dirty = true;
  }

  // --- attributes ----------------------------------------------------------------------

  #num(name: string, fallback: number, min: number, max: number): number {
    return parseNumber(this.getAttribute(name), fallback, min, max);
  }

  #seed(): number {
    return Math.round(this.#num('seed', 7, 0, 1e9));
  }

  #layout(): Layout {
    return pick(this.getAttribute('layout'), LAYOUTS, 'canopy');
  }

  #bulbStyle(layout: Layout): BulbStyle {
    return pick(this.getAttribute('bulb'), BULBS, layout === 'curtain' ? 'fairy' : 'globe');
  }

  #pattern(): Pattern {
    return pick(this.getAttribute('pattern'), PATTERNS, 'steady');
  }

  #interactive(): boolean {
    return this.getAttribute('interactive') !== 'false';
  }

  #focusTarget(): number {
    return this.#num('focus', 0, 0, 1);
  }

  #px(name: string): number | null {
    const raw = this.getAttribute(name);
    if (raw == null || raw.trim() === '' || raw.trim() === 'auto') return null;
    const n = Number.parseFloat(raw);
    return Number.isFinite(n) ? n : null;
  }

  #syncLabel(): void {
    const label = this.getAttribute('label');
    if (label) {
      this.#canvas.removeAttribute('aria-hidden');
      this.#canvas.setAttribute('role', 'img');
      this.#canvas.setAttribute('aria-label', label);
    } else {
      this.#canvas.removeAttribute('role');
      this.#canvas.removeAttribute('aria-label');
      this.#canvas.setAttribute('aria-hidden', 'true');
    }
  }

  #rgb(value: string, fallback: RGB): RGB {
    const probe = this.#probe;
    if (probe) {
      try {
        probe.fillStyle = '#000000';
        probe.fillStyle = value;
        const parsed = parseRgb(String(probe.fillStyle));
        if (parsed) return parsed;
      } catch {
        // fall through
      }
    }
    return parseRgb(value) ?? fallback;
  }

  #syncColors(): void {
    const list = splitColors(this.getAttribute('color'));
    const colors = (list.length ? list : [DEFAULT_COLOR]).map((c) => this.#rgb(c, [255, 179, 92]));
    this.#colors = colors;
    this.#halos = colors.map((c) => haloSprite(c));
    // Three tints of every colour (as given, deeper orange for dim discs, golden for bright ones) so the discs vary.
    this.#bokeh = colors.flatMap((c) => [bokehSprite(c), bokehSprite(mixRgb(c, [255, 104, 18], 0.38)), bokehSprite(mixRgb(c, [255, 222, 140], 0.3))]);
    this.#emberBokeh = bokehSprite([255, 72, 18]);
    this.#wire = this.getAttribute('wire') || WIRE[this.#style];
    this.#sprites.clear();
    this.#dirty = true;
  }

  // --- layout --------------------------------------------------------------------------

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const resized = Math.abs(rect.width - this.#width) > 0.5 || Math.abs(rect.height - this.#height) > 0.5;
    if (!resized) return;
    this.#width = rect.width;
    this.#height = rect.height;
    this.#resizeCanvas();
    this.#rebuild();
    // Resizing clears the canvas: draw now rather than show an empty frame until the next tick.
    this.#render();
  }

  #resizeCanvas(): void {
    if (!this.#width) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    let k = dpr * this.#quality;
    const area = this.#width * this.#height;
    if (area * k * k > 2_200_000) k = Math.sqrt(2_200_000 / area);
    this.#k = k;
    this.#canvas.width = Math.max(1, Math.round(this.#width * k));
    this.#canvas.height = Math.max(1, Math.round(this.#height * k));
    if (!this.#haze && this.#ctx) {
      this.#haze = document.createElement('canvas');
      this.#hazeCtx = context2d(this.#haze);
    }
    if (this.#haze) {
      this.#haze.width = Math.max(1, Math.ceil(this.#width / 6));
      this.#haze.height = Math.max(1, Math.ceil(this.#height / 6));
    }
    this.#sprites.clear();
    this.#dirty = true;
  }

  /** Lays out the strings for the current size and attributes, hangs the ropes and lets them settle. */
  #rebuild(): void {
    this.#drop();
    const w = this.#width;
    const h = this.#height;
    if (!w || !h) return;
    const layout = this.#layout();
    const style = this.#bulbStyle(layout);
    if (style !== this.#style) {
      this.#style = style;
      this.#syncColors();
    }
    const autoBulb = style === 'fairy' ? clamp(w / 160, 4.5, 8) : style === 'edison' ? clamp(w / 30, 16, 40) : clamp(w / 34, 14, 34);
    const bulb = clamp(this.#px('bulb-size') ?? autoBulb, 3, 80);
    const autoSpacing = style === 'fairy' ? bulb * (layout === 'curtain' ? 7 : 5.5) : bulb * (style === 'edison' ? 2.7 : 2.9);
    const spacing = clamp(this.#px('spacing') ?? autoSpacing, bulb * 1.2, 600);
    const options = { bulb, spacing, sag: this.#num('sag', 1, 0, 2) };
    const seed = this.#seed();
    const specs =
      layout === 'curtain'
        ? curtainLayout(w, h, this.#num('strings', clamp(Math.round(w / 44), 6, 40), 1, 48), seed, options)
        : canopyLayout(w, h, this.#num('strings', 4, 1, 8), seed, options);
    this.#nearBulb = bulb;

    const runs: Run[] = [];
    let first = 0;
    for (const spec of specs) {
      const run = this.#hang(spec, style, seed, first);
      runs.push(run);
      first += run.bulbU.length;
    }
    this.#runs = runs;
    this.#order = paintOrder(specs);

    const total = first;
    this.#heat = new Float32Array(total).fill(this.#on ? 1 : 0);
    this.#onAt = new Float32Array(total);
    this.#flickerAt = new Float64Array(total).fill(-1);
    this.#bright = new Float32Array(total);
    this.#ember = new Float32Array(total);
    let maxDelay = 0;
    for (const run of runs) {
      for (let b = 0; b < run.bulbU.length; b++) {
        const g = run.first + b;
        const delay = powerOnDelay(run.spec, run.bulbU[b]!, g, seed, w);
        this.#onAt[g] = delay;
        maxDelay = Math.max(maxDelay, delay);
      }
    }
    this.#maxDelay = maxDelay;
    this.#powering = false;
    if (!this.#focusReady) {
      this.#focus = this.#focusTarget();
      this.#focusReady = true;
    }
    this.#sprites.clear();
    this.#dirty = true;
  }

  /** Builds one string's rope: evenly spaced wire points, a bulb every few points, then lets it hang still. */
  #hang(spec: Strand, style: BulbStyle, seed: number, first: number): Run {
    // Wire points per bulb: smooth curves up close, fewer points where strings are small (and soon blurred).
    const per = spec.hanging || style === 'fairy' ? 2 : spec.scale >= 0.75 ? 3 : spec.scale >= 0.45 ? 2 : 1;
    const seg = Math.max(spec.hanging ? 6 : 8, spec.spacing / per);
    const segments = clamp(Math.round(spec.length / seg), 2, 400);
    const wire = strandPoints(spec, segments);
    const bulbAt: number[] = [];
    const start = 1 + Math.floor(hash01(spec.order, seed + 3) * per);
    const end = spec.hanging ? segments : segments - 1;
    for (let j = start; j <= end; j += per) bulbAt.push(j);
    const rope = new Rope({
      wire,
      pinStart: true,
      pinEnd: !spec.hanging,
      bulbAt,
      drop: BULB_DROP[style] * spec.bulb,
      bulbMass: style === 'fairy' ? 0.6 : style === 'edison' ? 3 : 2.4,
      gravity: GRAVITY * spec.scale,
      iterations: 10,
    });
    rope.reach = Math.max(30, Math.min(this.#width, this.#height) * 0.22 * spec.scale);
    rope.settle(spec.hanging ? 240 : 360);
    const u = new Float64Array(segments + 1);
    for (let j = 0; j <= segments; j++) u[j] = j / segments;
    const bulbU = Float64Array.from(bulbAt, (j) => j / segments);
    const n = bulbAt.length;
    return {
      spec,
      rope,
      u,
      bulbU,
      first,
      wx: new Float64Array(segments + 1),
      wy: new Float64Array(segments + 1),
      px: new Float64Array(n),
      py: new Float64Array(n),
      angle: new Float64Array(n),
      cx: new Float64Array(n),
      cy: new Float64Array(n),
    };
  }

  // --- power, focus, flicker -----------------------------------------------------------

  #setPower(on: boolean): void {
    if (on === this.#on) return;
    this.#on = on;
    this.#powerClock = 0;
    this.#powering = this.#heat.length > 0;
    // Nobody would see it (or the loop is paused off-screen): switch at once.
    if (this.reducedMotion || !this.isConnected || !this.onScreen) this.#settlePower();
    this.#dirty = true;
    this.dispatchEvent(new CustomEvent('ane-string-lights-change', { detail: { power: this.power }, bubbles: true, composed: true }));
  }

  #settlePower(): void {
    this.#heat.fill(this.#on ? 1 : 0);
    this.#powering = false;
  }

  #stepPower(ms: number): boolean {
    if (!this.#powering) return false;
    this.#powerClock += ms;
    const led = this.#style === 'fairy';
    const seed = this.#seed();
    const clockNow = this.#powerClock;
    const heat = this.#heat;
    const goal = this.#on ? 1 : 0;
    let busy = this.#on ? clockNow < this.#maxDelay + STUTTER_END : false;
    for (let g = 0; g < heat.length; g++) {
      let target: number;
      if (this.#on) {
        const since = clockNow - this.#onAt[g]!;
        target = since >= 0 && (led || !stutterOff(g, since, seed)) ? 1 : 0;
      } else {
        // The current is cut everywhere at once; filaments cool at slightly different rates.
        target = clockNow >= hash01(g, seed + 41) * 50 ? 0 : 1;
      }
      heat[g] = heatStep(heat[g]!, target, ms, led);
      if (Math.abs(heat[g]! - goal) > 0.002) busy = true;
    }
    if (!busy) this.#settlePower();
    return true;
  }

  #stepFocus(ms: number): boolean {
    const target = this.#focusTarget();
    if (this.reducedMotion || !this.#focusReady) {
      const changed = this.#focus !== target;
      this.#focus = target;
      this.#focusV = 0;
      return changed;
    }
    if (Math.abs(this.#focus - target) < 2e-4 && Math.abs(this.#focusV) < 2e-3) {
      const changed = this.#focus !== target;
      this.#focus = target;
      this.#focusV = 0;
      return changed;
    }
    // A focus puller's move: critically damped, so it eases in and out without overshooting.
    [this.#focus, this.#focusV] = springStep(this.#focus, this.#focusV, target, ms, 22, 2 * Math.sqrt(22));
    return true;
  }

  // --- input ---------------------------------------------------------------------------

  #local(e: PointerEvent): { x: number; y: number } {
    const r = this.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Presses that start on links, buttons or form fields inside belong to them. */
  #fromControl(e: Event): boolean {
    const origin = e.composedPath()[0];
    if (!(origin instanceof Element) || origin === this) return false;
    return !!origin.closest(
      'a[href], button, input, select, textarea, label, summary, [contenteditable=""], [contenteditable="true"], [role="button"], [role="link"], [role="switch"], [role="checkbox"], [role="tab"], [role="menuitem"], [role="option"], [role="slider"]',
    );
  }

  /**
   * The wire point or hanging bulb nearest to (x, y) within `radius` (CSS px), preferring nearer strings.
   * Returns the run, the particle to grab, and the particle's drawn position.
   */
  #nearest(x: number, y: number, radius: number): { run: Run; particle: number; sx: number; sy: number } | null {
    let best: { run: Run; particle: number; sx: number; sy: number } | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const run of this.#runs) {
      const bias = 1 + run.spec.z * 0.6;
      const r = run.rope;
      for (let j = 0; j < r.wireCount; j++) {
        if (r.w0[j] === 0) continue;
        const d = Math.hypot(run.wx[j]! - x, run.wy[j]! - y);
        if (d > radius) continue;
        const score = d * bias;
        if (score < bestScore) {
          bestScore = score;
          best = { run, particle: j, sx: run.wx[j]!, sy: run.wy[j]! };
        }
      }
      if (r.drop > 0) {
        const glass = run.spec.bulb / 2;
        for (let b = 0; b < r.bulbCount; b++) {
          const d = Math.max(0, Math.hypot(run.cx[b]! - x, run.cy[b]! - y) - glass * 0.8);
          if (d > radius) continue;
          const score = d * bias * 0.8;
          if (score < bestScore) {
            bestScore = score;
            best = { run, particle: r.wireCount + b, sx: run.cx[b]!, sy: run.cy[b]! };
          }
        }
      }
    }
    return best;
  }

  #grabRadius(touch: boolean): number {
    return Math.max(touch ? 26 : 16, this.#nearBulb * (touch ? 1.1 : 0.7));
  }

  #onDown = (e: PointerEvent): void => {
    if (!this.#interactive() || this.reducedMotion || this.#held) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.#fromControl(e)) return;
    const p = this.#local(e);
    const hit = this.#nearest(p.x, p.y, this.#grabRadius(e.pointerType !== 'mouse'));
    if (!hit) return;
    const rope = hit.run.rope;
    const i = hit.particle;
    this.#held = {
      run: hit.run,
      particle: i,
      id: e.pointerId,
      x0: p.x,
      y0: p.y,
      dx: rope.x[i]! - p.x,
      dy: rope.y[i]! - p.y,
      at: this.#clock,
      moved: false,
    };
    rope.grab(i, rope.x[i]!, rope.y[i]!);
    try {
      this.setPointerCapture(e.pointerId);
    } catch {
      // synthetic events have no active pointer to capture
    }
    this.toggleAttribute('data-wire-held', true);
    e.preventDefault();
  };

  #onMove = (e: PointerEvent): void => {
    const held = this.#held;
    const p = this.#local(e);
    if (held) {
      if (e.pointerId !== held.id) return;
      if (Math.hypot(p.x - held.x0, p.y - held.y0) > 5) held.moved = true;
      held.run.rope.moveGrab(p.x + held.dx, p.y + held.dy);
      this.#dirty = true;
      return;
    }
    if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
    const last = this.#pointer;
    this.#pointer = p;
    if (!this.#interactive() || this.reducedMotion) return;
    if (last) {
      // A hand brushing through: everything close to its path picks up some of its motion.
      for (const run of this.#runs) run.rope.brush(last.x, last.y, p.x, p.y, 40, 0.02, 0.4 * run.spec.scale);
    }
    this.toggleAttribute('data-wire-hover', !!this.#nearest(p.x, p.y, this.#grabRadius(false)));
  };

  #onUp = (e: PointerEvent): void => {
    const held = this.#held;
    if (!held || e.pointerId !== held.id) return;
    const tap = !held.moved && this.#clock - held.at < 260;
    this.#drop();
    if (tap) this.#pluckAt(held.run, held.particle, 1);
  };

  #onCancel = (e: PointerEvent): void => {
    if (this.#held && e.pointerId === this.#held.id) this.#drop();
  };

  #onLeave = (e: PointerEvent): void => {
    if (e.composedPath()[0] !== this) return;
    this.#pointer = null;
    this.removeAttribute('data-wire-hover');
  };

  /** Lets go of anything held. */
  #drop(): void {
    const held = this.#held;
    if (!held) return;
    held.run.rope.release();
    this.#held = null;
    try {
      if (this.hasPointerCapture?.(held.id)) this.releasePointerCapture(held.id);
    } catch {
      // already released
    }
    this.removeAttribute('data-wire-held');
  }

  #pluckAt(run: Run, particle: number, strength: number): void {
    if (strength <= 0) return;
    const rope = run.rope;
    const s = run.spec.scale;
    // The wire point under the finger (a bulb's own particle is flicked by its wire point).
    const at = particle >= rope.wireCount ? rope.bulbAt[particle - rope.wireCount]! : particle;
    for (let d = -4; d <= 4; d++) {
      const j = at + d;
      if (j < 0 || j >= rope.wireCount) continue;
      const f = Math.cos((d / 5) * (Math.PI / 2));
      rope.push(j, 0, 560 * strength * s * f * f);
    }
    if (particle >= rope.wireCount) rope.push(particle, 420 * strength * s * (hash01(particle, this.#frames) - 0.5), 0);
    // A loose contact: the bulbs nearest to the spot flicker.
    let nearest = 0;
    let gap = Number.POSITIVE_INFINITY;
    for (let b = 0; b < rope.bulbCount; b++) {
      const dist = Math.abs(rope.bulbAt[b]! - at);
      if (dist < gap) {
        gap = dist;
        nearest = b;
      }
    }
    for (let b = nearest - 1; b <= nearest + 1; b++) {
      if (b < 0 || b >= rope.bulbCount) continue;
      this.#flickerAt[run.first + b] = this.#clock + (b === nearest ? 0 : 60);
    }
    this.#flickerUntil = Math.max(this.#flickerUntil, this.#clock + 60 + FLICKER_MS);
    this.#dirty = true;
  }

  // --- frame ---------------------------------------------------------------------------

  protected tick(deltaMs: number): void {
    const now = performance.now();
    const real = this.#lastTick ? Math.min(100, Math.max(0, now - this.#lastTick)) : 16;
    this.#lastTick = now;
    this.#clock += real;
    if (!this.#runs.length) return;
    const reduced = this.reducedMotion;

    let moving = false;
    if (!reduced) {
      const step = 1000 / SIM_HZ;
      this.#simAcc += real;
      const steps = Math.min(6, Math.floor(this.#simAcc / step));
      this.#simAcc -= steps * step;
      if (this.#simAcc > step) this.#simAcc = step;
      for (const run of this.#runs) if (run.rope.advance(steps)) moving = true;
    }
    const powering = this.#stepPower(real);
    const focusing = this.#stepFocus(real);
    const flickering = this.#clock < this.#flickerUntil + 50;
    const ambient = !reduced && deltaMs > 0;
    if (!ambient && !moving && !powering && !focusing && !flickering && !this.#dirty) {
      this.#lastReal = 0;
      return;
    }
    this.#adapt(now);
    this.#render();
  }

  /** Lowers the render resolution when consecutive frames run slow (e.g. a software rasteriser). */
  #adapt(now: number): void {
    if (this.#lastReal && now - this.#lastReal <= 250) {
      this.#frameTimes.push(now - this.#lastReal);
      if (this.#frameTimes.length > 20) this.#frameTimes.shift();
      const avg = this.#frameTimes.reduce((a, b) => a + b, 0) / this.#frameTimes.length;
      if (this.#frameTimes.length >= 20 && avg > 26 && this.#quality > 0.5) {
        this.#quality = Math.max(0.5, this.#quality * 0.8);
        this.#frameTimes = [];
        this.#resizeCanvas();
      }
    } else {
      this.#frameTimes = [];
    }
    this.#lastReal = now;
  }

  /** Where everything is this frame: the rope plus the breeze, and how bright each bulb is. */
  #pose(t: number): void {
    const reduced = this.reducedMotion;
    const sway = reduced ? 0 : this.#num('sway', 1, 0, 2);
    const pattern = this.#pattern();
    const seed = this.#seed();
    const clockNow = this.#clock;
    const fairy = this.#style === 'fairy';
    for (const run of this.#runs) {
      const { rope, spec } = run;
      for (let j = 0; j <= rope.wireCount - 1; j++) {
        const [dx, dy] = swayOffset(spec, run.u[j]!, t, sway);
        run.wx[j] = rope.x[j]! + dx;
        run.wy[j] = rope.y[j]! + dy;
      }
      const glass = BULB_DROP[this.#style] * spec.bulb;
      for (let b = 0; b < rope.bulbCount; b++) {
        const at = rope.bulbAt[b]!;
        const px = run.wx[at]!;
        const py = run.wy[at]!;
        run.px[b] = px;
        run.py[b] = py;
        let angle: number;
        if (fairy || rope.drop === 0) {
          // Beads lie along the wire.
          const a = Math.max(0, at - 1);
          const c = Math.min(rope.wireCount - 1, at + 1);
          angle = Math.atan2(run.wy[c]! - run.wy[a]!, run.wx[c]! - run.wx[a]!);
          run.cx[b] = px;
          run.cy[b] = py;
        } else {
          const i = rope.wireCount + b;
          angle = Math.atan2(rope.x[i]! - rope.x[at]!, rope.y[i]! - rope.y[at]!) + swingAngle(spec, run.bulbU[b]!, t, sway);
          run.cx[b] = px + Math.sin(angle) * glass;
          run.cy[b] = py + Math.cos(angle) * glass;
        }
        run.angle[b] = angle;
        const g = run.first + b;
        const heat = this.#heat[g]!;
        let level = reduced ? 1 : patternLevel(pattern, pattern === 'chase' ? b : g, run.bulbU[b]!, t, seed);
        const since = clockNow - this.#flickerAt[g]!;
        if (this.#flickerAt[g]! >= 0 && since >= 0 && since < FLICKER_MS) level *= flickerLevel(g, since, seed);
        this.#bright[g] = lightOutput(heat) * level;
        this.#ember[g] = fairy ? 0 : emberAmount(heat) * Math.min(1, level * 1.5);
      }
    }
  }

  #bulbSprites(run: Run, color: number): BulbSprites | null {
    const d = Math.round(run.spec.bulb * this.#k * 2) / 2;
    const key = `${this.#style}|${d}|${color}`;
    if (!this.#sprites.has(key)) this.#sprites.set(key, bulbSprites(this.#style, d, this.#colors[color]!));
    return this.#sprites.get(key) ?? null;
  }

  #render(): void {
    if (!this.#width || !this.#runs.length) return;
    const t = this.reducedMotion ? 0 : this.elapsed % AMBIENT_PERIOD;
    // The pose also serves hit tests and `bulbs`, so it is kept up to date even without a canvas.
    this.#pose(t);
    const ctx = this.#ctx;
    if (!ctx) {
      this.#dirty = false;
      return;
    }
    const k = this.#k;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this.#canvas.width, this.#canvas.height);

    const glow = this.#num('glow', 1, 0, 2);
    const blur = this.#num('blur', 1, 0, 2);
    const cocK = this.#cocScale();
    const colors = this.#colors.length;

    // Light scattered in the air: every bulb's glare painted small and soft, then stretched over the scene.
    if (glow > 0) this.#paintHaze(ctx, glow, blur, cocK);

    for (const index of this.#order) {
      const run = this.#runs[index]!;
      const { spec, rope } = run;
      const r = spec.bulb / 2;
      const coc = cocRadius(spec.z, this.#focus, blur, cocK);
      // 0: sharp bulbs, 1: nothing left but bokeh discs.
      const m = clamp((coc - 0.4) / (r * 0.85 + 1.5), 0, 1);
      const sharp = 1 - m;
      const n = rope.bulbCount;
      ctx.setTransform(k, 0, 0, k, 0, 0);

      // Glare around each bulb.
      if (glow > 0 && sharp > 0) {
        ctx.globalCompositeOperation = 'lighter';
        // Tiny LEDs read as bright points with a wide glare; bulbs with glass get a tighter halo.
        const radius = r * (this.#style === 'fairy' ? 6 + 2.5 * Math.min(glow, 2) : 2.8 + 1.4 * Math.min(glow, 2));
        const alpha = (this.#style === 'fairy' ? 0.9 : 0.7) * Math.min(1, glow) * (1 - 0.6 * m);
        for (let b = 0; b < n; b++) {
          const light = this.#bright[run.first + b]!;
          if (light < 0.01) continue;
          const halo = this.#halos[(spec.order + b) % colors];
          if (!halo) continue;
          ctx.globalAlpha = Math.min(1, light * alpha);
          ctx.drawImage(halo, run.cx[b]! - radius, run.cy[b]! - radius, radius * 2, radius * 2);
        }
      }

      if (sharp > 0.02) {
        // The wire, then its underside lit by the bulbs.
        const width = Math.max(0.7, (this.#style === 'fairy' ? 1.1 : 2.1) * spec.scale);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = sharp * sharp;
        ctx.strokeStyle = this.#wire;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        this.#wirePath(ctx, run, 0, rope.wireCount - 1);
        ctx.stroke();
        if (n > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.lineWidth = width * 0.7;
          for (let b = 0; b <= n; b++) {
            const a = Math.max(0, b - 1);
            const c = Math.min(n - 1, b);
            const light = (this.#bright[run.first + a]! + this.#bright[run.first + c]!) / 2;
            if (light < 0.03) continue;
            const from = b === 0 ? 0 : rope.bulbAt[b - 1]!;
            const to = b === n ? rope.wireCount - 1 : rope.bulbAt[b]!;
            const rgb = this.#colors[(spec.order + c) % colors]!;
            ctx.strokeStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
            ctx.globalAlpha = Math.min(1, light * 0.32 * sharp);
            this.#wirePath(ctx, run, from, to);
            ctx.stroke();
          }
        }

        // Bulbs: socket and clear glass, then the light inside, then a red-hot filament while warming.
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = sharp;
        for (let b = 0; b < n; b++) {
          const sprites = this.#bulbSprites(run, (spec.order + b) % colors);
          if (sprites) this.#stamp(ctx, sprites.unlit, run, b, k);
        }
        ctx.globalCompositeOperation = 'lighter';
        for (let b = 0; b < n; b++) {
          const g = run.first + b;
          const light = this.#bright[g]!;
          const ember = this.#ember[g]!;
          if (light < 0.004 && ember < 0.004) continue;
          const sprites = this.#bulbSprites(run, (spec.order + b) % colors);
          if (!sprites) continue;
          if (light >= 0.004) {
            ctx.globalAlpha = Math.min(1, light * sharp);
            this.#stamp(ctx, sprites.lit, run, b, k);
          }
          if (ember >= 0.004) {
            ctx.globalAlpha = Math.min(1, ember * sharp);
            this.#stamp(ctx, sprites.ember, run, b, k);
          }
        }
      }

      // Out of focus: each light spreads into a disc. Bigger discs are dimmer (the same light, spread out).
      if (m > 0) {
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        const radius = Math.hypot(r * 1.1, coc);
        // A bigger disc is dimmer (the same light spread out); tiny LEDs are point sources bright enough to stay vivid.
        const source = this.#style === 'fairy' ? Math.max(r, radius * 0.42) : r;
        const energy = clamp(0.75 * Math.pow((2.3 * source) / radius, 0.8), 0.12, 0.8);
        for (let b = 0; b < n; b++) {
          const g = run.first + b;
          const light = this.#bright[g]!;
          const ember = this.#ember[g]!;
          const vary = 0.78 + 0.38 * hash01(g, 97);
          if (light >= 0.004) {
            // Dimmer bulbs burn warmer: the dim discs take the deep orange tint, the bright ones the golden one.
            const tint = vary < 0.9 ? 1 : vary > 1.04 ? 2 : 0;
            const disc = this.#bokeh[((spec.order + b) % colors) * 3 + tint];
            if (disc) {
              ctx.globalAlpha = Math.min(1, light * energy * m * vary);
              ctx.drawImage(disc, run.cx[b]! - radius, run.cy[b]! - radius, radius * 2, radius * 2);
            }
          }
          if (ember >= 0.004 && this.#emberBokeh) {
            ctx.globalAlpha = Math.min(1, ember * energy * 0.5 * m);
            ctx.drawImage(this.#emberBokeh, run.cx[b]! - radius, run.cy[b]! - radius, radius * 2, radius * 2);
          }
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.#dirty = false;
    this.#frames++;
  }

  /** Blur-disc scale: from the nearest bulbs, but never tiny (fairy beads still make generous bokeh). */
  #cocScale(): number {
    const k = Math.max(this.#nearBulb * 1.5, Math.min(this.#width, this.#height) * 0.05);
    // Curtain strands hang close together: gentler blur keeps neighbouring discs apart.
    return this.#runs[0]?.spec.hanging ? k * 0.65 : k;
  }

  #paintHaze(ctx: CanvasRenderingContext2D, glow: number, blur: number, cocK: number): void {
    const haze = this.#haze;
    const hctx = this.#hazeCtx;
    if (!haze || !hctx) return;
    // The haze is soft and slow: refresh it every other frame unless something big changed.
    if (this.#hazeTick++ % 2 === 0 || this.#dirty || this.#powering) {
      const sx = haze.width / this.#width;
      const sy = haze.height / this.#height;
      hctx.setTransform(sx, 0, 0, sy, 0, 0);
      hctx.globalCompositeOperation = 'source-over';
      hctx.globalAlpha = 1;
      hctx.clearRect(0, 0, this.#width, this.#height);
      hctx.globalCompositeOperation = 'lighter';
      const colors = this.#colors.length;
      for (const run of this.#runs) {
        const r = run.spec.bulb / 2;
        const coc = cocRadius(run.spec.z, this.#focus, blur, cocK);
        const radius = (Math.max(r * 8, 18 * run.spec.scale) + coc * 1.4) * (0.6 + 0.4 * Math.min(glow, 2));
        for (let b = 0; b < run.bulbU.length; b++) {
          const light = this.#bright[run.first + b]!;
          if (light < 0.01) continue;
          const halo = this.#halos[(run.spec.order + b) % colors];
          if (!halo) continue;
          hctx.globalAlpha = Math.min(1, light * 0.16 * Math.min(glow, 2));
          hctx.drawImage(halo, run.cx[b]! - radius, run.cy[b]! - radius, radius * 2, radius * 2);
        }
      }
    }
    ctx.setTransform(this.#k, 0, 0, this.#k, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1;
    ctx.drawImage(haze, 0, 0, this.#width, this.#height);
  }

  /** A smooth path through the drawn wire points `from`…`to`. */
  #wirePath(ctx: CanvasRenderingContext2D, run: Run, from: number, to: number): void {
    const { wx, wy } = run;
    ctx.beginPath();
    ctx.moveTo(from === 0 ? wx[0]! : (wx[from - 1]! + wx[from]!) / 2, from === 0 ? wy[0]! : (wy[from - 1]! + wy[from]!) / 2);
    for (let j = from; j < to; j++) ctx.quadraticCurveTo(wx[j]!, wy[j]!, (wx[j]! + wx[j + 1]!) / 2, (wy[j]! + wy[j + 1]!) / 2);
    if (to === run.rope.wireCount - 1) ctx.lineTo(wx[to]!, wy[to]!);
  }

  /** Draws a bulb sprite at its pivot, turned by its swing (sprites are painted at device resolution). */
  #stamp(ctx: CanvasRenderingContext2D, sprite: { canvas: HTMLCanvasElement; ox: number; oy: number }, run: Run, b: number, k: number): void {
    const a = run.angle[b]!;
    const fairy = this.#style === 'fairy';
    // Hanging bulbs: angle from the vertical; beads: the wire's direction.
    const cos = Math.cos(a);
    const sin = fairy ? Math.sin(a) : -Math.sin(a);
    ctx.setTransform(cos, sin, -sin, cos, run.px[b]! * k, run.py[b]! * k);
    ctx.drawImage(sprite.canvas, -sprite.ox, -sprite.oy);
  }
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  try {
    const ctx = canvas.getContext('2d');
    // DOM shims (e.g. in unit tests) may return a partial context.
    return ctx && typeof ctx.drawImage === 'function' && typeof ctx.createRadialGradient === 'function' ? ctx : null;
  } catch {
    return null;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-string-lights': StringLightsElement;
  }
}

/** Registers `<ane-string-lights>` (or a custom tag name). Safe to call more than once. */
export function defineStringLights(tag = 'ane-string-lights'): void {
  defineElement(tag, StringLightsElement);
}
