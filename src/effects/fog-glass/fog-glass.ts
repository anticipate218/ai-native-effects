import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, createRandom, damp, easeInOutSine, parseNumber } from '../../core/math';
import { FogRenderer, MAX_DRIPS, STATE_MAX, STATE_SCALE, type DripLens, type RGB, type Segment } from './fog-gl';
import { cssRgb, paintCity } from './fog-scene';

export { MAX_DRIPS } from './fog-gl';

export interface FogRevealDetail {
  /** Fraction of the glass that is clear, 0..1. */
  cleared: number;
}

export interface FogWriteOptions {
  /** Anchor in the element's CSS px; default: the centre. */
  x?: number;
  y?: number;
  /** Font size in CSS px; default scales with the element. */
  size?: number;
  /** CSS font family list; default: a handwriting stack. */
  font?: string;
  /** `left` | `center` (default) | `right`, relative to `x`. */
  align?: CanvasTextAlign;
  /** Writing time in ms; default grows with the text length. */
  duration?: number;
}

/** Side of one cell of the CPU mirror of the fog, in CSS px. */
export const GRID = 8;
/** Default handwriting font stack for `write()`. */
export const HAND_FONT = "'Segoe Script', 'Bradley Hand', 'Snell Roundhand', 'Brush Script MT', 'Comic Sans MS', cursive";

/** Source rectangle (normalised uv offset + size) that cover-fits a `iw` × `ih` image into `w` × `h`. */
export function coverUv(iw: number, ih: number, w: number, h: number): [number, number, number, number] {
  if (!iw || !ih || !w || !h) return [0, 0, 1, 1];
  const ar = w / h;
  const ir = iw / ih;
  if (ir > ar) {
    const sw = ar / ir;
    return [(1 - sw) / 2, 0, sw, 1];
  }
  const sh = ir / ar;
  return [0, (1 - sh) / 2, 1, sh];
}

/** Shortest distance from `(px, py)` to the segment `(ax, ay)`–`(bx, by)`. */
export function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len, 0, 1) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

/** Sideways wander of a drip at height `y` (CSS px). */
const meander = (y: number, phase: number): number => Math.sin(y * 0.045 + phase) * 1.5 + Math.sin(y * 0.013 + phase * 3) * 2.4;

/** Default writing time for `text`: 340 ms plus 130 ms per character, 600–4000 ms. */
export function writeDuration(text: string): number {
  return clamp(340 + 130 * [...text.replace(/\s/g, '')].length, 600, 4000);
}

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  width: 100%;
  min-height: var(--ane-size, 320px);
  overflow: hidden;
  isolation: isolate;
  background: #0a0e1c;
  touch-action: pan-y;
}
:host([hidden]) { display: none; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 0; }
:host(:not([data-gl])) canvas { filter: blur(14px) saturate(1.1) brightness(1.15); transform: scale(1.08); }
:host(:not([data-gl]))::after { content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none; background: color-mix(in srgb, var(--_tint, #cfd9e6) 14%, transparent); }
.content { position: relative; z-index: 1; height: 100%; min-height: inherit; }
`;

type Drip = { x: number; y: number; x0: number; y0: number; r: number; v: number; wait: number; age: number; alpha: number; phase: number; dying: boolean };
type Writing = { t: number; duration: number; left: number; right: number; soft: number; cover: Float32Array | null; resolve: () => void };
type Sweep = { t: number; duration: number; resolve: () => void };

/**
 * `<ane-fog-glass>`: a hero background seen through a fogged-up window. Wipe the glass with the pointer
 * (or a finger) to see the scene sharply; the fog slowly condenses back, beads of water sit in it and drips
 * run down from the wiped edges. `write()` writes a word into the fog, `defog()` clears the whole pane
 * like a windscreen demister and `fogUp()` fogs it again. Put your own content inside to layer it on top.
 *
 * @attr src - image URL behind the glass (CORS-enabled); default: a procedural city street at night
 * @attr alt - describes the image; without it the glass is decorative
 * @attr fog - fog opacity `0`-`1`, default `0.92`
 * @attr tint - fog colour, default `#cfd9e6`
 * @attr blur - frost blur in CSS px, `2`-`60`, default `18`
 * @attr brush - wipe radius in CSS px, `8`-`160`, default `34`
 * @attr regrow - seconds for a wipe to fog over again, `0` (never)-`120`, default `7`
 * @attr drips - how often drips run from wiped edges, `0`-`1`, default `0.5`
 * @attr beads - condensation beads, `0`-`1`, default `0.6`
 * @attr wipe - `hover` (default: mouse wipes on hover) | `drag` (mouse wipes while pressed); touch and pen always drag
 * @attr threshold - cleared fraction that fires `ane-fog-reveal`, `0.05`-`1`, default `0.5`
 * @attr color, accent - light colours of the procedural scene (warm, cool)
 * @attr quality - render scale `0.3`-`1`, default `1` (adaptive)
 * @attr seed, speed (time scale of regrowth and drips), motion, size (minimum height)
 * @fires ane-fog-reveal - when the cleared fraction first reaches `threshold`
 * @cssprop --ane-size
 */
export class FogGlassElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'src', 'alt', 'fog', 'tint', 'blur', 'brush', 'regrow', 'drips', 'beads', 'wipe', 'threshold', 'color', 'accent', 'quality', 'seed',
    ];
  }

  #canvas!: HTMLCanvasElement;
  #gl: FogRenderer | null = null;
  #probe: CanvasRenderingContext2D | null = null;
  #ro: ResizeObserver | null = null;
  #image: HTMLImageElement | null = null;
  #loadToken = 0;
  #bakeAspect = 0;
  #bakeWidth = 0;
  #width = 0;
  #height = 0;
  #scale = 1;
  #quality = 1;
  #frameTimes: number[] = [];
  #lastReal = 0;
  #lastTick = 0;
  #frame = 0;
  #busy = 0;

  #segments: Segment[] = [];
  #last: { x: number; y: number } | null = null;
  #drips: Drip[] = [];
  #wet = 0;
  #random = createRandom(5);
  #writing: Writing | null = null;
  #textCanvas: HTMLCanvasElement | null = null;
  #defog: Sweep | null = null;
  #fill: Sweep | null = null;

  #grid = new Float32Array(0);
  #gw = 0;
  #gh = 0;
  #cleared = 0;
  #revealed = false;

  /** Whether the WebGL2 renderer is running (otherwise a blurred, non-interactive fallback shows). */
  get webgl(): boolean {
    return this.#gl != null;
  }

  /** Fraction of the glass that is currently clear, 0..1 (from a coarse CPU mirror of the fog). */
  get cleared(): number {
    return this.#cleared;
  }

  /** Drips currently running down the glass. */
  get dripCount(): number {
    return this.#drips.filter((d) => d.wait <= 0 && !d.dying).length;
  }

  /** Canvas pixels per CSS pixel. */
  get renderScale(): number {
    return this.#scale;
  }

  /** Wipes a round spot at `(x, y)` in the element's CSS px. */
  wipeAt(x: number, y: number, radius = this.#brush()): void {
    this.#addStroke(x, y, x, y, radius);
  }

  /** Wipes along a polyline of `[x, y]` points (CSS px). */
  wipePath(points: Array<[number, number]>, radius = this.#brush()): void {
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(0, i - 1)]!;
      const b = points[i]!;
      this.#addStroke(a[0], a[1], b[0], b[1], radius);
    }
  }

  /** Writes `text` into the fog like a fingertip would, left to right. Resolves when it is written. */
  write(text: string, options: FogWriteOptions = {}): Promise<void> {
    this.#writing?.resolve();
    this.#writing = null;
    const gl = this.#gl;
    const [sw, sh] = gl?.stateSize ?? [0, 0];
    if (!gl || !sw || !this.#width || !text.trim()) return Promise.resolve();
    const canvas = (this.#textCanvas ??= document.createElement('canvas'));
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return Promise.resolve();
    const k = sw / this.#width;
    const size = options.size ?? clamp(Math.min(this.#width * 0.13, this.#height * 0.3), 24, 170);
    const x = options.x ?? this.#width / 2;
    const y = options.y ?? this.#height / 2;
    const align = options.align ?? 'center';
    const lines = text.split('\n');
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, sw, sh);
    ctx.font = `${size * k}px ${options.font ?? HAND_FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = size * 0.1 * k;
    ctx.fillStyle = ctx.strokeStyle = '#ffffff';
    let left = Infinity;
    let right = -Infinity;
    lines.forEach((line, i) => {
      const ly = (y + (i - (lines.length - 1) / 2) * size * 1.15) * k;
      ctx.fillText(line, x * k, ly);
      ctx.strokeText(line, x * k, ly);
      const m = ctx.measureText(line);
      left = Math.min(left, x - (m.actualBoundingBoxLeft || 0) / k);
      right = Math.max(right, x + (m.actualBoundingBoxRight || 0) / k);
    });
    if (!Number.isFinite(left) || right <= left) return Promise.resolve();
    gl.setTextMask(canvas);
    const cover = this.#textCover(ctx, sw, sh);
    return new Promise<void>((resolve) => {
      this.#writing = {
        t: this.reducedMotion ? 1 : 0,
        duration: options.duration ?? writeDuration(text),
        left,
        right,
        soft: size * 0.35,
        cover,
        resolve,
      };
      this.#spawnTextDrips(cover, left, right);
      this.#busy = this.#now();
    });
  }

  /** Clears the whole pane from the bottom up, like a windscreen demister. */
  defog(duration = 1600): Promise<void> {
    this.#defog?.resolve();
    this.#dryDrips();
    return new Promise<void>((resolve) => {
      this.#defog = { t: this.reducedMotion ? 1 : 0, duration: Math.max(1, duration), resolve };
      this.#busy = this.#now();
    });
  }

  /** Fogs the whole pane up again. */
  fogUp(duration = 1200): Promise<void> {
    this.#fill?.resolve();
    this.#dryDrips();
    return new Promise<void>((resolve) => {
      this.#fill = { t: this.reducedMotion ? 1 : 0, duration: Math.max(1, duration), resolve };
      this.#busy = this.#now();
    });
  }

  /** Running drips fade out (the demister dries them; new fog hides them); waiting ones never start. */
  #dryDrips(): void {
    this.#drips = this.#drips.filter((d) => d.wait <= 0);
    for (const d of this.#drips) d.dying = true;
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
    this.#syncTint();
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
    for (const job of [this.#writing, this.#defog, this.#fill]) job?.resolve();
    this.#writing = this.#defog = this.#fill = null;
    if (this.#gl) {
      this.#gl.dispose();
      this.#gl = null;
      const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
      this.#canvas.replaceWith(fresh);
      this.#canvas = fresh;
      this.#bakeWidth = 0;
    }
  }

  protected override attributeChanged(name: string): void {
    switch (name) {
      case 'src':
        this.#load();
        break;
      case 'seed':
        this.#random = createRandom(this.#seed());
        if (!this.getAttribute('src')) this.#load();
        break;
      case 'color':
      case 'accent':
        if (!this.getAttribute('src')) this.#load();
        break;
      case 'alt':
        this.#syncAlt();
        break;
      case 'tint':
        this.#syncTint();
        break;
      case 'quality':
        this.#quality = this.#baseQuality();
        this.#fit();
        break;
    }
    this.#busy = this.#now();
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) this.#drips = [];
    this.#busy = this.#now();
  }

  protected override visibilityChanged(): void {
    this.#lastTick = 0;
  }

  // --- setup -------------------------------------------------------------------------

  #seed(): number {
    return Math.round(parseNumber(this.getAttribute('seed'), 5, 0, 1e9));
  }

  #brush(): number {
    return parseNumber(this.getAttribute('brush'), 34, 8, 160);
  }

  #baseQuality(): number {
    const q = parseNumber(this.getAttribute('quality'), 1, 0.3, 1);
    return this.#gl?.software ? Math.min(q, 0.5) : q;
  }

  #now(): number {
    return performance.now();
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

  #syncTint(): void {
    const tint = this.getAttribute('tint');
    if (tint) this.style.setProperty('--_tint', tint);
    else this.style.removeProperty('--_tint');
  }

  #tint(): RGB {
    if (!this.#probe) return [0.81, 0.85, 0.9];
    const c = cssRgb(this.#probe, this.getAttribute('tint') || '#cfd9e6', [207, 217, 230]);
    return [c[0] / 255, c[1] / 255, c[2] / 255];
  }

  #initRenderer(): void {
    this.#gl = FogRenderer.create(this.#canvas);
    this.toggleAttribute('data-gl', !!this.#gl);
    this.#quality = this.#baseQuality();
    this.#load();
  }

  #load(): void {
    const token = ++this.#loadToken;
    const src = this.getAttribute('src');
    this.#image = null;
    this.#bakeWidth = 0;
    if (!src) {
      this.#bake();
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
        if (this.#gl) {
          try {
            this.#gl.setBackground(img, img.naturalWidth, img.naturalHeight);
          } catch (error) {
            console.warn('[ai-native-effects] fog-glass: the image needs CORS to be used with WebGL.', error);
            this.#image = null;
            this.#bake();
          }
        } else {
          this.#paintFallback();
        }
        this.#busy = this.#now();
      })
      .catch((error) => console.warn(`[ai-native-effects] fog-glass: could not load ${src}`, error));
  }

  /** Paints the procedural scene at the host's aspect ratio (re-baked only when it changes a lot or grows). */
  #bake(): void {
    if (this.getAttribute('src') || !this.#width || !this.#height) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const width = Math.min(2048, Math.ceil((this.#width * dpr) / 256) * 256);
    const aspect = this.#width / this.#height;
    if (this.#bakeWidth >= width && Math.abs(aspect / this.#bakeAspect - 1) < 0.25) return;
    const height = Math.max(1, Math.round(width / aspect));
    const canvas = this.#gl ? document.createElement('canvas') : this.#canvas;
    canvas.width = width;
    canvas.height = height;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    try {
      paintCity(ctx, width, height, this.#seed(), this.getAttribute('color') || '#ffb347', this.getAttribute('accent') || '#4fd1ff');
    } catch {
      return; // a partial 2D context (e.g. a DOM shim) cannot paint the scene
    }
    this.#bakeWidth = width;
    this.#bakeAspect = width / height;
    this.#gl?.setBackground(canvas, width, height);
    this.#busy = this.#now();
  }

  /** Without WebGL: the scene (blurred by CSS) without wiping. */
  #paintFallback(): void {
    const img = this.#image;
    if (this.#gl || !img || !this.#width) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = this.#canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    this.#canvas.width = Math.round(this.#width);
    this.#canvas.height = Math.round(this.#height);
    const [x, y, w, h] = coverUv(img.naturalWidth, img.naturalHeight, this.#width, this.#height);
    ctx.drawImage(img, x * img.naturalWidth, y * img.naturalHeight, w * img.naturalWidth, h * img.naturalHeight, 0, 0, this.#canvas.width, this.#canvas.height);
  }

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const resized = Math.abs(rect.width - this.#width) > 0.5 || Math.abs(rect.height - this.#height) > 0.5;
    this.#width = rect.width;
    this.#height = rect.height;
    if (resized) this.#resizeGrid();
    if (!this.#gl) {
      if (this.#image) this.#paintFallback();
      else this.#bake();
      return;
    }
    this.#resizeCanvas();
    const sw = Math.min(STATE_MAX, Math.max(8, Math.round(rect.width * STATE_SCALE)));
    this.#gl.resizeState(sw, Math.max(8, Math.round((sw * rect.height) / rect.width)));
    this.#bake();
    this.#busy = this.#now();
  }

  #resizeCanvas(): void {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    let scale = dpr * this.#quality;
    const area = this.#width * this.#height;
    if (area * scale * scale > 1_400_000) scale = Math.sqrt(1_400_000 / area);
    this.#scale = scale;
    this.#canvas.width = Math.max(1, Math.round(this.#width * scale));
    this.#canvas.height = Math.max(1, Math.round(this.#height * scale));
  }

  #resizeGrid(): void {
    const gw = Math.max(1, Math.ceil(this.#width / GRID));
    const gh = Math.max(1, Math.ceil(this.#height / GRID));
    const old = this.#grid;
    const next = new Float32Array(gw * gh).fill(1);
    if (old.length) {
      for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
          const oi = Math.min(this.#gw - 1, Math.floor((i / gw) * this.#gw));
          const oj = Math.min(this.#gh - 1, Math.floor((j / gh) * this.#gh));
          next[j * gw + i] = old[oj * this.#gw + oi]!;
        }
      }
    }
    this.#grid = next;
    this.#gw = gw;
    this.#gh = gh;
  }

  /** Coverage of the text mask per grid cell (0..1), for the CPU mirror. */
  #textCover(ctx: CanvasRenderingContext2D, sw: number, sh: number): Float32Array | null {
    if (!this.#gw) return null;
    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(0, 0, sw, sh).data;
    } catch {
      return null;
    }
    const cover = new Float32Array(this.#gw * this.#gh);
    const sx = sw / this.#width;
    for (let j = 0; j < this.#gh; j++) {
      for (let i = 0; i < this.#gw; i++) {
        const px = Math.min(sw - 1, Math.floor((i + 0.5) * GRID * sx));
        const py = Math.min(sh - 1, Math.floor((j + 0.5) * GRID * sx));
        cover[j * this.#gw + i] = data[(py * sw + px) * 4]! / 255;
      }
    }
    return cover;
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
    this.wipeAt(p.x, p.y);
  };

  #onMove = (e: PointerEvent): void => {
    const hover = e.pointerType === 'mouse' && this.getAttribute('wipe') !== 'drag';
    if (!hover && (e.buttons & 1) === 0) {
      this.#last = null;
      return;
    }
    const p = this.#local(e);
    const a = this.#last ?? p;
    this.#addStroke(a.x, a.y, p.x, p.y, this.#brush());
    this.#last = p;
  };

  /** Queues a wipe capsule, mirrors it on the CPU grid and lets water gather for drips. */
  #addStroke(ax: number, ay: number, bx: number, by: number, radius: number, strength = 1, wet = true): void {
    if (!this.#gl) return;
    this.#segments.push([ax, ay, bx, by, radius, strength]);
    this.#stampGrid(ax, ay, bx, by, radius, strength);
    this.#busy = this.#now();
    if (!wet || this.reducedMotion) return;
    const amount = parseNumber(this.getAttribute('drips'), 0.5, 0, 1);
    const len = Math.hypot(bx - ax, by - ay);
    this.#wet += amount * (len * 0.016 + (len < 1 ? 0.2 : 0));
    while (this.#wet >= 1) {
      this.#wet -= 1;
      if (this.#drips.length >= MAX_DRIPS) {
        this.#wet = 0;
        break;
      }
      const t = this.#random();
      const scale = Math.sqrt(radius / 34);
      this.#spawnDrip(ax + (bx - ax) * t + (this.#random() - 0.5) * radius, ay + (by - ay) * t + radius * (0.72 + this.#random() * 0.2), 0.35 + this.#random() * 1.6, scale);
    }
  }

  #spawnDrip(x: number, y: number, wait: number, scale = 1): void {
    if (this.#drips.length >= MAX_DRIPS) return;
    this.#drips.push({ x, y, x0: x, y0: y, r: clamp((1.7 + this.#random() * 2.1) * scale, 1.2, 6), v: 0, wait, age: 0, alpha: 0, phase: this.#random() * 6.28, dying: false });
  }

  /** Drips start from the bottom of the written strokes, shortly after the fingertip passes. */
  #spawnTextDrips(cover: Float32Array | null, left: number, right: number): void {
    if (!cover || this.reducedMotion) return;
    const amount = parseNumber(this.getAttribute('drips'), 0.5, 0, 1);
    const want = Math.min(MAX_DRIPS - this.#drips.length, Math.round(amount * 9));
    const duration = this.#writing ? this.#writing.duration / 1000 : 1;
    for (let n = 0, tries = 0; n < want && tries < want * 6; tries++) {
      const x = left + this.#random() * (right - left);
      const i = Math.min(this.#gw - 1, Math.floor(x / GRID));
      let bottom = -1;
      for (let j = this.#gh - 1; j >= 0; j--) {
        if (cover[j * this.#gw + i]! > 0.5) {
          bottom = j;
          break;
        }
      }
      if (bottom < 0) continue;
      const pass = ((x - left) / Math.max(1, right - left)) * duration;
      this.#spawnDrip(x, (bottom + 0.9) * GRID, pass + 0.4 + this.#random() * 1.4);
      n++;
    }
  }

  // --- CPU mirror --------------------------------------------------------------------

  #stampGrid(ax: number, ay: number, bx: number, by: number, r: number, strength: number): void {
    const gw = this.#gw;
    if (!gw) return;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / GRID));
    const i1 = Math.min(gw - 1, Math.floor((Math.max(ax, bx) + r) / GRID));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / GRID));
    const j1 = Math.min(this.#gh - 1, Math.floor((Math.max(ay, by) + r) / GRID));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = segmentDistance((i + 0.5) * GRID, (j + 0.5) * GRID, ax, ay, bx, by);
        const t = clamp((d - r * 0.55) / (r * 0.45), 0, 1);
        const c = (1 - t * t * (3 - 2 * t)) * strength;
        const k = j * gw + i;
        if (1 - c < this.#grid[k]!) this.#grid[k] = 1 - c;
      }
    }
  }

  #updateGrid(add: number, front: number | null, sweep: number | null): void {
    const g = this.#grid;
    const gw = this.#gw;
    const gh = this.#gh;
    const cover = this.#writing?.cover;
    let clear = 0;
    for (let j = 0; j < gh; j++) {
      const below = front != null && (j + 0.5) / gh > front + 0.02;
      for (let i = 0; i < gw; i++) {
        const k = j * gw + i;
        let v = Math.min(1, g[k]! + add);
        if (below) v = 0;
        if (sweep != null && cover && (i + 0.5) * GRID < sweep) v = Math.min(v, 1 - cover[k]!);
        g[k] = v;
        if (v < 0.5) clear++;
      }
    }
    this.#cleared = g.length ? clear / g.length : 0;
  }

  // --- frame -------------------------------------------------------------------------

  protected tick(deltaMs: number): void {
    const now = this.#now();
    const realMs = this.#lastTick ? Math.min(100, Math.max(0, now - this.#lastTick)) : 16;
    this.#lastTick = now;
    const reduced = this.reducedMotion;
    const dt = deltaMs / 1000;

    // Regrowth and drips follow `speed`; API transitions run in real time.
    const regrowS = parseNumber(this.getAttribute('regrow'), 7, 0, 120);
    const regrow = regrowS > 0 ? dt / regrowS : 0;
    let fill = 0;
    if (this.#fill) {
      const f = this.#fill;
      const before = f.t;
      f.t = Math.min(1, f.t + realMs / f.duration);
      // The slowest texels grow at 0.55× the mean rate: 1.85× reaches them by the end.
      fill = (f.t - before) * 1.85 + (f.t >= 1 ? 1 : 0);
      if (f.t >= 1) {
        this.#fill = null;
        f.resolve();
      }
    }
    let front: number | null = null;
    if (this.#defog) {
      const d = this.#defog;
      d.t = Math.min(1, d.t + realMs / d.duration);
      front = 1.1 - 1.25 * easeInOutSine(d.t);
      if (d.t >= 1) {
        this.#defog = null;
        d.resolve();
      }
    }
    let text: [number, number] | null = null;
    const w = this.#writing;
    if (w) {
      w.t = Math.min(1, w.t + realMs / w.duration);
      text = [w.left - w.soft + (w.right - w.left + 2 * w.soft) * w.t, w.soft];
    }

    this.#stepDrips(dt, deltaMs, reduced);
    // Without WebGL nothing is wiped, so the mirror (and `cleared`) stays fogged too.
    if (this.#gl) this.#updateGrid(regrow + fill, front, text ? text[0] : null);
    const threshold = parseNumber(this.getAttribute('threshold'), 0.5, 0.05, 1);
    if (!this.#revealed && this.#cleared >= threshold) {
      this.#revealed = true;
      this.dispatchEvent(new CustomEvent<FogRevealDetail>('ane-fog-reveal', { detail: { cleared: this.#cleared }, bubbles: true, composed: true }));
    } else if (this.#revealed && this.#cleared < threshold * 0.5) {
      this.#revealed = false;
    }

    const gl = this.#gl;
    if (gl && this.#width) {
      const active = this.#segments.length > 0 || this.#drips.length > 0 || fill > 0 || front != null || text != null;
      if (active) this.#busy = now;
      // After the last change, keep rendering long enough for the slowest texels to fog over.
      const settle = regrowS > 0 && regrow > 0 ? regrowS * 4500 : 400;
      if (active || now - this.#busy < settle) {
        this.#adapt(now);
        this.#render(gl, regrow, fill, front, text);
      } else {
        this.#lastReal = 0;
      }
    }
    this.#segments = [];
    if (w && w.t >= 1) {
      this.#writing = null;
      w.resolve();
    }
  }

  #stepDrips(dt: number, deltaMs: number, reduced: boolean): void {
    if (reduced) {
      this.#drips = [];
      return;
    }
    const brush = this.#brush();
    for (const d of this.#drips) {
      if (d.wait > 0) {
        d.wait -= dt;
        continue;
      }
      d.age += dt;
      if (d.dying) {
        d.alpha -= dt / 1.2;
        continue;
      }
      d.alpha = Math.min(1, d.alpha + dt / 0.25);
      // Stick-slip: drips hesitate, then slide; bigger drips are faster.
      const s = 0.5 + 0.5 * Math.sin(d.age * 2.3 + d.phase) * Math.sin(d.age * 1.1 + d.phase * 2.1);
      const slip = clamp((s - 0.25) / 0.35, 0, 1);
      const vmax = 26 + 16 * d.r;
      d.v = damp(d.v, vmax * (0.06 + 0.94 * slip * slip), 6, deltaMs);
      const px = d.x;
      const py = d.y;
      d.y += d.v * dt;
      d.x = d.x0 + meander(d.y, d.phase) - meander(d.y0, d.phase);
      if (d.y !== py) this.#addStroke(px, py, d.x, d.y, d.r * 0.85, 0.9, false);
      d.r -= (d.y - py) * 0.0032 * (34 / Math.max(brush, 8)) ** 0.25;
      if (d.r < 1 || d.y > this.#height + 8) d.dying = true;
    }
    this.#drips = this.#drips.filter((d) => d.alpha > 0 || d.wait > 0 || !d.dying);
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

  #render(gl: FogRenderer, regrow: number, fill: number, defog: number | null, text: [number, number] | null): void {
    const [sw] = gl.stateSize;
    const iw = this.#image?.naturalWidth ?? this.#bakeWidth;
    const ih = this.#image?.naturalHeight ?? (this.#bakeAspect ? this.#bakeWidth / this.#bakeAspect : 0);
    const drips: DripLens[] = this.#drips.filter((d) => d.wait <= 0 && d.alpha > 0).map((d) => [d.x, d.y, d.r, d.alpha]);
    this.#frame++;
    gl.render(
      {
        cover: coverUv(iw, ih, this.#width, this.#height),
        scale: this.#scale,
        fog: parseNumber(this.getAttribute('fog'), 0.92, 0, 1),
        tint: this.#tint(),
        blur: parseNumber(this.getAttribute('blur'), 18, 2, 60),
        beads: parseNumber(this.getAttribute('beads'), 0.6, 0, 1),
        seed: (this.#seed() % 97) / 97,
        regrow,
        fill,
        segments: this.#segments,
        text,
        defog,
        drips,
        frame: this.#frame,
      },
      this.#width / sw,
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-fog-glass': FogGlassElement;
  }
  interface HTMLElementEventMap {
    'ane-fog-reveal': CustomEvent<FogRevealDetail>;
  }
}

/** Registers `<ane-fog-glass>` (or a custom tag name). Safe to call more than once. */
export function defineFogGlass(tag = 'ane-fog-glass'): void {
  defineElement(tag, FogGlassElement);
}
