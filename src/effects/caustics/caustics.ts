import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, createRandom, parseNumber } from '../../core/math';
import { CausticsRenderer, FADE_AMP, FADE_DAMP, SIM_DAMP, SIM_HZ, type Impulse } from './caustics-gl';
import { cssRgb, MAX_WAVES, paintFloor, SWELL_PERIOD, swellWaves, toLinear, wavePhase, type RGB, type Wave } from './caustics-model';

export { MAX_WAVES, SWELL_PERIOD, swellAt, swellWaves, laneMask, markMask, tileGrid } from './caustics-model';
export { FADE_AMP, FADE_DAMP, SIM_DAMP, SIM_HZ, SIM_TEXEL } from './caustics-gl';

/** Below this estimated ripple height (CSS px) the water counts as settled and is flattened. */
export const RIPPLE_EPSILON = 0.012;

const DEFAULTS = {
  color: '#4cc6d3',
  floor: '#eef5f3',
  accent: '#173f63',
} as const;

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  width: 100%;
  min-height: var(--ane-size, 320px);
  overflow: hidden;
  isolation: isolate;
  background: #7fd3dc;
  touch-action: pan-y;
}
:host([hidden]) { display: none; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 0; }
:host(:not([data-gl]))::after {
  content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
  background: var(--_water, ${DEFAULTS.color}); mix-blend-mode: multiply; opacity: 0.85;
}
.content { position: relative; z-index: 1; height: 100%; min-height: inherit; }
`;

/**
 * A sun almost overhead (about 4.5°, from the top left): the caustics of a splash land close to the
 * pointer, and the walls cast a narrow shadow along the top and left edges.
 */
const LIGHT: RGB = (() => {
  const v: RGB = [0.045, 0.065, -1];
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
})();
const SUN_COLOR: RGB = [1.0, 0.95, 0.86];

/**
 * `<ane-caustics>`: sunlit water seen from above. Light focused by the moving surface draws a web of
 * caustics on a tiled pool floor that wobbles under the water, the steepest ripples glint, and the
 * pointer (or a finger) leaves a wake; a press splashes rings that bounce off the walls. Put your own
 * content inside to layer it on top.
 *
 * @attr color - water colour over a white floor, default `#4cc6d3`
 * @attr floor, accent - tile colour and lane/lettering colour
 * @attr tile - tile size in CSS px, `0` (plain floor) or `6`-`96`, default `26`
 * @attr lanes - lane lines on the floor, `0`-`8`, default `0`
 * @attr mark - text laid into the floor in accent tiles
 * @attr depth - water depth in CSS px, `40`-`1200`, default `640` (deeper: sharper, more focused caustics)
 * @attr light - caustics strength, `0`-`3`, default `1`
 * @attr waves - ambient swell, `0` (still)-`2`, default `1`
 * @attr scale - size of the waves (and the caustic cells), `0.4`-`3`, default `1`
 * @attr ripple - strength of pointer wakes and splashes, `0` (off)-`2`, default `1`
 * @attr rain - rain drops per second, `0`-`30`, default `0`
 * @attr glints - sun glints, `0`-`2`, default `1`
 * @attr edges - `walls` (default: walls shade the edges and reflect ripples) | `open` (lit to the edge, ripples run out)
 * @attr src, alt - an image on the pool floor instead of tiles (CORS-enabled), and its description
 * @attr quality - render scale `0.3`-`1`, default `1` (adaptive)
 * @attr seed, speed (time scale of the swell and the rain; your ripples run in real time), motion, size (minimum height)
 * @cssprop --ane-size
 */
export class CausticsElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'color', 'floor', 'accent', 'tile', 'lanes', 'mark', 'depth', 'light', 'waves', 'scale', 'ripple', 'rain', 'glints', 'edges', 'src', 'alt', 'quality', 'seed',
    ];
  }

  #canvas!: HTMLCanvasElement;
  #gl: CausticsRenderer | null = null;
  #probe: CanvasRenderingContext2D | null = null;
  #ro: ResizeObserver | null = null;
  #image: HTMLImageElement | null = null;
  #loadToken = 0;
  #width = 0;
  #height = 0;
  #scale = 1;
  #quality = 1;
  #frameTimes: number[] = [];
  #lastReal = 0;
  #lastTick = 0;

  #water: RGB = [0.07, 0.56, 0.66];
  #waves: Wave[] = [];
  #waveData = new Float32Array(MAX_WAVES * 4);
  #time = 0;
  #floorDirty = true;
  #dirty = true;
  #impulses: Impulse[] = [];
  #amp = 0;
  #simAcc = 0;
  #rainAcc = 0;
  #random = createRandom(3);
  #last: { x: number; y: number } | null = null;
  #frames = 0;

  /** Whether the WebGL2 renderer is running (otherwise a static, tinted floor shows). */
  get webgl(): boolean {
    return this.#gl != null;
  }

  /** `true` while ripples from the pointer, `drop()` or rain are still spreading. */
  get rippling(): boolean {
    return this.#impulses.length > 0 || this.#amp > RIPPLE_EPSILON;
  }

  /** Frames rendered so far (the renderer idles while nothing moves). */
  get frames(): number {
    return this.#frames;
  }

  /** Canvas pixels per CSS pixel. */
  get renderScale(): number {
    return this.#scale;
  }

  /** Splashes a drop into the water at `(x, y)` (element CSS px). `strength` 0–3, default 1. */
  drop(x: number, y: number, strength = 1): void {
    const k = this.#rippleStrength() * clamp(strength, 0, 3);
    if (k <= 0) return;
    this.#impulse(x, y, x, y, 15 + 5 * k, -1.7 * k);
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><canvas aria-hidden="true"></canvas><div class="content" part="content"><slot></slot></div>`;
    this.#canvas = root.querySelector('canvas')!;
    try {
      this.#probe = document.createElement('canvas').getContext('2d');
    } catch {
      this.#probe = null;
    }
    this.#random = createRandom(this.#seed());
    this.#syncAlt();
    this.#syncWater();
    this.#syncWaves();
    this.addEventListener('pointerdown', this.#onDown);
    this.addEventListener('pointermove', this.#onMove);
    const lift = (): void => {
      this.#last = null;
    };
    this.addEventListener('pointerleave', lift);
    this.addEventListener('pointercancel', lift);
    this.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && lift());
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
    this.#impulses = [];
    this.#amp = 0;
    if (this.#gl) {
      this.#gl.dispose();
      this.#gl = null;
      const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
      this.#canvas.replaceWith(fresh);
      this.#canvas = fresh;
    }
  }

  protected override attributeChanged(name: string): void {
    switch (name) {
      case 'src':
        this.#load();
        break;
      case 'seed':
        this.#random = createRandom(this.#seed());
        this.#syncWaves();
        this.#floorDirty = true;
        break;
      case 'waves':
      case 'scale':
        this.#syncWaves();
        break;
      case 'floor':
      case 'accent':
      case 'tile':
      case 'lanes':
      case 'mark':
        this.#floorDirty = true;
        break;
      case 'color':
        this.#syncWater();
        if (!this.#gl) this.#floorDirty = true;
        break;
      case 'alt':
        this.#syncAlt();
        break;
      case 'quality':
        this.#quality = this.#baseQuality();
        this.#resizeCanvas();
        if (this.#gl && this.#width) this.#render(this.#gl, 0);
        break;
    }
    this.#dirty = true;
    if (!this.#gl && this.#floorDirty) this.#paintFallback();
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) {
      this.#impulses = [];
      this.#amp = 0;
      this.#gl?.calm();
    }
    this.#dirty = true;
  }

  protected override visibilityChanged(): void {
    this.#lastTick = 0;
  }

  // --- setup -------------------------------------------------------------------------

  #seed(): number {
    return Math.round(parseNumber(this.getAttribute('seed'), 3, 0, 1e9));
  }

  #num(name: string, fallback: number, min: number, max: number): number {
    return parseNumber(this.getAttribute(name), fallback, min, max);
  }

  #rippleStrength(): number {
    if (!this.#gl?.ripples || this.reducedMotion) return 0;
    return this.#num('ripple', 1, 0, 2);
  }

  #baseQuality(): number {
    const q = this.#num('quality', 1, 0.3, 1);
    return this.#gl?.software ? Math.min(q, 0.5) : q;
  }

  #syncAlt(): void {
    const alt = this.getAttribute('alt');
    if (alt) {
      this.#canvas.removeAttribute('aria-hidden');
      this.#canvas.setAttribute('role', 'img');
      this.#canvas.setAttribute('aria-label', alt);
    } else {
      this.#canvas.removeAttribute('role');
      this.#canvas.removeAttribute('aria-label');
      this.#canvas.setAttribute('aria-hidden', 'true');
    }
  }

  #syncWater(): void {
    const color = this.getAttribute('color');
    if (color) this.style.setProperty('--_water', color);
    else this.style.removeProperty('--_water');
    this.#water = toLinear(this.#rgb('color'));
  }

  #syncWaves(): void {
    this.#waves = swellWaves(this.#seed(), this.#num('scale', 1, 0.4, 3), this.#num('waves', 1, 0, 2));
  }

  #rgb(name: 'color' | 'floor' | 'accent'): RGB {
    const fallback = cssRgb(this.#probe, DEFAULTS[name], [128, 128, 128]);
    return cssRgb(this.#probe, this.getAttribute(name), fallback);
  }

  #initRenderer(): void {
    this.#gl = CausticsRenderer.create(this.#canvas);
    if (!this.#gl) {
      // A canvas that already holds a (failed) WebGL context cannot give a 2D one: start afresh.
      const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
      this.#canvas.replaceWith(fresh);
      this.#canvas = fresh;
    }
    this.toggleAttribute('data-gl', !!this.#gl);
    this.#width = this.#height = 0;
    this.#quality = this.#baseQuality();
    this.#floorDirty = true;
    this.#dirty = true;
    this.#load();
  }

  #load(): void {
    const token = ++this.#loadToken;
    const src = this.getAttribute('src');
    this.#image = null;
    this.#floorDirty = true;
    if (!src) {
      this.#paintFallback();
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = src;
    void img
      .decode()
      .then(() => {
        if (token !== this.#loadToken) return;
        this.#image = img;
        this.#floorDirty = true;
        this.#dirty = true;
        this.#paintFallback();
      })
      .catch((error) => console.warn(`[ai-native-effects] caustics: could not load ${src}`, error));
  }

  /** Paints the floor (tiles, lanes, lettering, or the `src` image) for the element's current size. */
  #paintFloor(canvas: HTMLCanvasElement, k: number): boolean {
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return false;
    const w = this.#width;
    const h = this.#height;
    try {
      const img = this.#image;
      if (img) {
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        const s = Math.max(w / iw, h / ih);
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      } else {
        const tile = this.#num('tile', 26, 0, 96);
        paintFloor(ctx, w, h, k, {
          tile: tile < 6 ? 0 : tile,
          floor: this.#rgb('floor'),
          accent: this.#rgb('accent'),
          lanes: this.#num('lanes', 0, 0, 8),
          mark: this.getAttribute('mark') ?? '',
          seed: this.#seed(),
        });
      }
    } catch {
      return false; // a partial 2D context (e.g. a DOM shim) cannot paint
    }
    return true;
  }

  /** Bakes the floor into the WebGL texture (re-baked when its look or the element's size changes). */
  #bakeFloor(gl: CausticsRenderer): void {
    if (!this.#width || !this.#height) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const k = Math.min(dpr, 2048 / this.#width, 2048 / this.#height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(this.#width * k));
    canvas.height = Math.max(1, Math.round(this.#height * k));
    if (!this.#paintFloor(canvas, k)) return;
    try {
      gl.setFloor(canvas);
    } catch (error) {
      console.warn('[ai-native-effects] caustics: the floor image needs CORS to be used with WebGL.', error);
      this.#image = null;
      return;
    }
    this.#floorDirty = false;
  }

  /** Without WebGL: the floor painted once, tinted by the water colour in CSS. */
  #paintFallback(): void {
    if (this.#gl || !this.#width) return;
    const k = Math.min(globalThis.devicePixelRatio || 1, 2);
    this.#canvas.width = Math.max(1, Math.round(this.#width * k));
    this.#canvas.height = Math.max(1, Math.round(this.#height * k));
    if (this.#paintFloor(this.#canvas, k)) this.#floorDirty = false;
  }

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const resized = Math.abs(rect.width - this.#width) > 0.5 || Math.abs(rect.height - this.#height) > 0.5;
    this.#width = rect.width;
    this.#height = rect.height;
    if (!resized) return;
    this.#floorDirty = true;
    this.#dirty = true;
    if (!this.#gl) {
      this.#paintFallback();
      return;
    }
    this.#resizeCanvas();
    // A new ripple grid (if the size class changed) starts flat; running ripples carry on otherwise.
    this.#gl.resize(rect.width, rect.height);
    // Resizing clears the canvas: draw now rather than show an empty frame until the next tick.
    this.#render(this.#gl, 0);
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

  // --- input -------------------------------------------------------------------------

  #local(e: PointerEvent): { x: number; y: number } {
    const r = this.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  #onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = this.#local(e);
    this.#last = p;
    this.drop(p.x, p.y);
  };

  #onMove = (e: PointerEvent): void => {
    // A mouse stirs the water on hover; touch and pen while in contact.
    if (e.pointerType !== 'mouse' && (e.buttons & 1) === 0) {
      this.#last = null;
      return;
    }
    const p = this.#local(e);
    const a = this.#last ?? p;
    this.#last = p;
    const len = Math.hypot(p.x - a.x, p.y - a.y);
    const k = this.#rippleStrength();
    if (len < 0.5 || k <= 0) return;
    // A wake: the faster the pointer moves, the deeper it presses (capped per segment).
    this.#impulse(a.x, a.y, p.x, p.y, 11 + 3 * k, -Math.min(0.75, len * 0.03) * k);
  };

  #impulse(ax: number, ay: number, bx: number, by: number, radius: number, depth: number): void {
    if (!this.#gl?.ripples || this.reducedMotion || !this.#width) return;
    this.#impulses.push([ax, ay, bx, by, radius, depth]);
    // A conservative estimate of the tallest ripple, used to know when the water has settled again.
    this.#amp = Math.min(4, Math.max(this.#amp, Math.abs(depth) * 1.3));
  }

  #rain(dt: number): void {
    const rate = this.#num('rain', 0, 0, 30);
    if (rate <= 0) {
      this.#rainAcc = 0;
      return;
    }
    if (!this.#gl?.ripples || this.reducedMotion) {
      this.#rainAcc = 0;
      return;
    }
    this.#rainAcc += rate * dt;
    while (this.#rainAcc >= 1) {
      this.#rainAcc -= 1;
      const x = this.#random() * this.#width;
      const y = this.#random() * this.#height;
      const s = 0.35 + this.#random() * 0.55;
      this.#impulse(x, y, x, y, 8 + 6 * s, -1.1 * s);
    }
  }

  // --- frame -------------------------------------------------------------------------

  protected tick(deltaMs: number): void {
    const now = performance.now();
    const realMs = this.#lastTick ? Math.min(100, Math.max(0, now - this.#lastTick)) : 16;
    this.#lastTick = now;
    const gl = this.#gl;
    if (!gl || !this.#width) return;
    const reduced = this.reducedMotion;

    // The swell and the rain follow `speed`; ripples you make run in real time.
    const swelling = !reduced && deltaMs > 0 && this.#num('waves', 1, 0, 2) > 0;
    if (!reduced) {
      this.#time = (this.#time + deltaMs / 1000) % SWELL_PERIOD;
      this.#rain(deltaMs / 1000);
    } else {
      this.#time = 0;
    }

    let steps = 0;
    const damp = this.#amp < FADE_AMP && !this.#impulses.length ? FADE_DAMP : SIM_DAMP;
    if (this.#impulses.length || this.#amp > RIPPLE_EPSILON) {
      this.#simAcc += realMs;
      const step = 1000 / SIM_HZ;
      steps = Math.min(4, Math.floor(this.#simAcc / step));
      this.#simAcc -= steps * step;
      if (this.#impulses.length && steps === 0) steps = 1;
      this.#amp *= damp ** steps;
      if (!this.#impulses.length && this.#amp <= RIPPLE_EPSILON) {
        // Settled: flatten the last traces so the water is exactly still again.
        this.#amp = 0;
        this.#simAcc = 0;
        gl.calm();
        this.#dirty = true;
      }
    }

    if (!swelling && steps === 0 && !this.#dirty) {
      this.#lastReal = 0;
      return;
    }
    this.#adapt(now);
    this.#render(gl, steps, damp);
  }

  /** Lowers the render quality when consecutive rendered frames run slow (e.g. software WebGL). */
  #adapt(now: number): void {
    if (this.#lastReal && now - this.#lastReal <= 250) {
      this.#frameTimes.push(now - this.#lastReal);
      if (this.#frameTimes.length > 15) this.#frameTimes.shift();
      const avg = this.#frameTimes.reduce((a, b) => a + b, 0) / this.#frameTimes.length;
      if (this.#frameTimes.length >= 15 && avg > 24 && this.#quality > 0.3) {
        this.#quality = Math.max(0.3, this.#quality * 0.75);
        this.#frameTimes = [];
        this.#resizeCanvas();
      }
    } else {
      this.#frameTimes = [];
    }
    this.#lastReal = now;
  }

  #render(gl: CausticsRenderer, steps: number, damp = SIM_DAMP): void {
    if (this.#floorDirty) this.#bakeFloor(gl);
    const data = this.#waveData;
    this.#waves.forEach((w, i) => data.set([w.kx, w.ky, w.amp, wavePhase(w, this.#time)], i * 4));
    // Impulses go into the first simulation step; a redraw without steps leaves them queued.
    const impulses = steps > 0 ? this.#impulses : [];
    if (steps > 0) this.#impulses = [];
    gl.render({
      width: this.#width,
      height: this.#height,
      waves: data,
      steps,
      damp,
      impulses,
      // Scaling the waves scales the whole pool, depth included, so the caustics keep their look.
      depth: this.#num('depth', 640, 40, 1200) * this.#num('scale', 1, 0.4, 3),
      light: LIGHT,
      sunColor: SUN_COLOR,
      water: this.#water,
      caustics: this.#num('light', 1, 0, 3),
      glints: this.#num('glints', 1, 0, 2),
      walls: this.getAttribute('edges') !== 'open',
      causticScale: clamp(this.#quality, 0.3, 1),
    });
    this.#dirty = false;
    this.#frames++;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-caustics': CausticsElement;
  }
}

/** Registers `<ane-caustics>` (or a custom tag name). Safe to call more than once. */
export function defineCaustics(tag = 'ane-caustics'): void {
  defineElement(tag, CausticsElement);
}
