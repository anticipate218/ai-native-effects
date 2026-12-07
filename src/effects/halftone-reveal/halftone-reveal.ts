import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, damp, easeInOutSine, parseNumber } from '../../core/math';
import { HalftoneRenderer, INKS, SHAPES, type HalftoneInk, type HalftoneShape } from './halftone-gl';

export type { HalftoneInk, HalftoneShape } from './halftone-gl';

export interface HalftoneCompleteDetail {
  ink: HalftoneInk;
}

/** `dot` (default) | `line` | `square`. */
export function parseShape(raw: string | null | undefined): HalftoneShape {
  const v = (raw ?? '').trim().toLowerCase();
  return (SHAPES as readonly string[]).includes(v) ? (v as HalftoneShape) : 'dot';
}

/** `mono` (default) | `duotone` | `color` | `cmyk`. */
export function parseInk(raw: string | null | undefined): HalftoneInk {
  const v = (raw ?? '').trim().toLowerCase();
  return (INKS as readonly string[]).includes(v) ? (v as HalftoneInk) : 'mono';
}

/** Parses `16/9`, `4:3` or `1.5`; `null` when missing or invalid. Clamped to 0.25..6. */
export function parseRatio(raw: string | null | undefined): number | null {
  if (!raw || !raw.trim()) return null;
  const [a, b] = raw.split(/[/:]/).map((s) => Number(s.trim()));
  const r = b === undefined ? a : a! / b;
  return r != null && Number.isFinite(r) && r > 0 ? clamp(r, 0.25, 6) : null;
}

/** Eased autoplay progress `age` ms after start: holds at 0 for `delay`, then eases to 1 over `duration`. */
export function revealAt(age: number, delay: number, duration: number): number {
  if (duration <= 0) return age >= delay ? 1 : 0;
  // `+ 0` turns easeInOutSine's -0 at the start into 0.
  return easeInOutSine(clamp((age - delay) / duration, 0, 1)) + 0;
}

const BAKE_STEP = 512;
const BAKE_MAX = 4096;

/**
 * Procedural-scene bake size for a host `cssWidth` px wide at `dpr`: the device width rounded up to a
 * multiple of 512 (so small resizes don't re-bake), at least 512 and at most 4096; height follows `ratio`.
 * The renderer additionally clamps to the GPU's MAX_TEXTURE_SIZE.
 */
/** Most canvas pixels rendered per frame; larger hosts render at a lower scale and are upscaled by CSS. */
export const PIXEL_BUDGET = 1_400_000;

/**
 * Canvas pixels per CSS pixel for a `cssWidth` × `cssHeight` host: `dpr × quality`, lowered so the canvas
 * stays within {@link PIXEL_BUDGET}. Returns 1 for empty sizes.
 */
export function renderScale(cssWidth: number, cssHeight: number, dpr: number, quality: number): number {
  const area = Math.max(0, cssWidth) * Math.max(0, cssHeight);
  let scale = Math.max(1, dpr || 1) * clamp(quality, 0.1, 1);
  if (!area) return scale;
  if (area * scale * scale > PIXEL_BUDGET) scale = Math.sqrt(PIXEL_BUDGET / area);
  return scale;
}

export function bakeSize(cssWidth: number, dpr: number, ratio: number): [number, number] {
  const device = Math.max(0, cssWidth) * Math.max(1, dpr || 1);
  const width = clamp(Math.ceil(device / BAKE_STEP) * BAKE_STEP, BAKE_STEP, BAKE_MAX);
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 16 / 9;
  return [width, Math.max(1, Math.round(width / r))];
}

type Rgb = [number, number, number];

/** Resolves a CSS colour to 0..1 RGB through a 2D probe context; `fallback` when unavailable. */
export function toRgb(probe: CanvasRenderingContext2D | null, value: string, fallback: Rgb): Rgb {
  if (!probe) return fallback;
  probe.fillStyle = '#000000';
  probe.fillStyle = value;
  const v = String(probe.fillStyle);
  if (/^#[0-9a-f]{6}$/i.test(v)) return [parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255];
  const parts = v.match(/[0-9.]+/g);
  return parts && parts.length >= 3 ? [+parts[0]! / 255, +parts[1]! / 255, +parts[2]! / 255] : fallback;
}

const PAPER_LIGHT = '#f4f1ea';
const PAPER_DARK = '#0e0f13';
const INK_DEFAULT = '#16161a';
const ACCENT_DEFAULT = '#ff4f7b';

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  width: var(--ane-size, 100%);
  aspect-ratio: var(--_ratio, 16 / 9);
  overflow: hidden;
  border-radius: var(--ane-halftone-radius, 14px);
  background: var(--_paper, #f4f1ea);
  contain: layout paint style;
}
:host([hidden]) { display: none; }
canvas { display: block; width: 100%; height: 100%; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

/**
 * `<ane-halftone-reveal>`: a print-style reveal. The picture starts as a halftone screen; the dots
 * swell, merge into a mosaic of the picture's own colours and resolve into the full image.
 *
 * @attr src - image URL (CORS-enabled for WebGL); default: a procedural aerial scene
 * @attr alt - description of the image
 * @attr progress - `0`-`1`; when present the app drives the reveal, otherwise it autoplays
 * @attr duration - autoplay length in ms, default `2600`
 * @attr delay - autoplay hold before the reveal starts, ms, default `400`
 * @attr loop - repeat the autoplay
 * @attr cell - grid pitch in CSS px, default `10`
 * @attr angle - screen angle in degrees, default `45` (`0` for `cmyk`)
 * @attr shape - `dot` (default) | `line` | `square`
 * @attr ink - `mono` (default) | `duotone` | `color` | `cmyk`
 * @attr softness - dot edge softness `0`-`1`, default `0.15`
 * @attr background - paper colour
 * @attr color - ink colour for `mono` / `duotone`
 * @attr accent - second ink (paper) for `duotone`
 * @attr hover - reveal a soft spot under the pointer
 * @attr radius - hover spot radius in CSS px, default `120`
 * @attr ratio - aspect ratio, e.g. `16/9`; defaults to the image's
 * @attr seed - procedural scene seed, default `7`
 * @attr size, speed, motion
 * @fires ane-halftone-complete - when the reveal reaches 1
 * @cssprop --ane-size
 * @cssprop --ane-halftone-radius
 */
export class HalftoneRevealElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'src', 'alt', 'label', 'progress', 'duration', 'delay', 'loop', 'cell', 'angle', 'shape', 'ink', 'softness',
      'background', 'color', 'accent', 'hover', 'radius', 'ratio', 'seed',
    ];
  }

  #canvas!: HTMLCanvasElement;
  #meter!: HTMLElement;
  #gl: HalftoneRenderer | null = null;
  #ctx: CanvasRenderingContext2D | null = null;
  #probe: CanvasRenderingContext2D | null = null;
  #image: HTMLImageElement | null = null;
  /** 2D fallback: a small copy of the picture for CPU sampling (null for tainted images). */
  #pixels: ImageData | null = null;
  #resize: ResizeObserver | null = null;
  #loadToken = 0;
  /** Width of the current procedural bake in texels; 0 = needs a (re-)bake on the next fit. */
  #bakedWidth = 0;
  #dpr = 1;
  /** Canvas pixels per CSS pixel for per-frame rendering: DPR × quality, capped by the pixel budget. */
  #scale = 1;
  /** Render quality 0.3..1; halved on software rasterisers and lowered further when frames run slow. */
  #quality = 1;
  #frameTimes: number[] = [];
  #lastReal = 0;
  #width = 0;
  #height = 0;

  #t = 0;
  #autoStart = 0;
  #completed = false;
  #dirty = true;
  #pointer = { x: 0, y: 0, inside: false, strength: 0 };

  get progress(): number | null {
    const raw = this.getAttribute('progress');
    return raw == null ? null : parseNumber(raw, 0, 0, 1);
  }
  set progress(value: number | null) {
    if (value == null) this.removeAttribute('progress');
    else this.setAttribute('progress', String(clamp(value, 0, 1)));
  }

  /** Displayed reveal, 0..1 (eases towards `progress`). */
  get value(): number {
    return this.#t;
  }

  get webgl(): boolean {
    return this.#gl != null;
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><canvas role='img'></canvas><div class='sr' role='progressbar' aria-valuemin='0' aria-valuemax='100'></div>`;
    this.#canvas = root.querySelector('canvas')!;
    this.#meter = root.querySelector<HTMLElement>('.sr')!;
    try {
      this.#probe = document.createElement('canvas').getContext('2d');
    } catch {
      this.#probe = null;
    }
    this.#syncRatio();
    this.#syncPaper();
    this.#syncAlt();
    const move = (event: PointerEvent): void => {
      const box = this.getBoundingClientRect();
      this.#pointer.x = event.clientX - box.left;
      this.#pointer.y = event.clientY - box.top;
      this.#pointer.inside = true;
      this.#dirty = true;
    };
    this.addEventListener('pointerenter', move);
    this.addEventListener('pointermove', move);
    this.addEventListener('pointerleave', () => {
      this.#pointer.inside = false;
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.#gl && !this.#ctx) this.#initRenderer();
    if (!this.#resize && typeof ResizeObserver === 'function') {
      this.#resize = new ResizeObserver(() => this.#fit());
      this.#resize.observe(this);
    }
    this.#fit();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#resize?.disconnect();
    this.#resize = null;
    if (this.#gl) {
      this.#gl.dispose();
      this.#gl = null;
      this.#swapCanvas();
    }
    this.#ctx = null;
  }

  protected override attributeChanged(name: string): void {
    switch (name) {
      case 'src':
        this.#load();
        break;
      case 'seed':
        if (!this.getAttribute('src')) this.#load();
        break;
      case 'ratio':
        this.#syncRatio();
        if (!this.getAttribute('src')) this.#load();
        break;
      case 'background':
      case 'accent':
      case 'ink':
        this.#syncPaper();
        break;
      case 'alt':
      case 'label':
        this.#syncAlt();
        break;
      case 'progress':
        if (this.getAttribute('progress') == null) this.replay();
        break;
    }
    this.#dirty = true;
    this.tick(0);
  }

  protected override motionChanged(): void {
    this.#dirty = true;
    this.tick(0);
  }

  /** Restarts the autoplay (and re-arms `ane-halftone-complete`). */
  replay(): void {
    this.#autoStart = this.elapsed;
    this.#completed = false;
    if (this.getAttribute('progress') == null) this.#t = 0;
    this.#dirty = true;
  }

  // --- setup ---------------------------------------------------------------------

  #seed(): number {
    return Math.round(parseNumber(this.getAttribute('seed'), 7, 0, 1e9));
  }

  #ink(): HalftoneInk {
    return parseInk(this.getAttribute('ink'));
  }

  #ratio(): number {
    const fixed = parseRatio(this.getAttribute('ratio'));
    if (fixed != null) return fixed;
    if (this.#image) return clamp(this.#image.naturalWidth / this.#image.naturalHeight || 16 / 9, 0.25, 6);
    return 16 / 9;
  }

  #syncRatio(): void {
    this.style.setProperty('--_ratio', String(this.#ratio()));
  }

  /** Paper colour as a CSS string: `background`, else the duotone second ink, else light or dark paper. */
  #paper(): string {
    const bg = this.getAttribute('background');
    if (bg) return bg;
    const ink = this.#ink();
    if (ink === 'duotone') return this.getAttribute('accent') || ACCENT_DEFAULT;
    return ink === 'color' ? PAPER_DARK : PAPER_LIGHT;
  }

  #syncPaper(): void {
    this.style.setProperty('--_paper', this.#paper());
  }

  #syncAlt(): void {
    this.#canvas?.setAttribute('aria-label', this.getAttribute('alt') || this.getAttribute('label') || 'Halftone image');
  }

  #swapCanvas(): void {
    const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
    this.#canvas.replaceWith(fresh);
    this.#canvas = fresh;
    this.#syncAlt();
  }

  #initRenderer(): void {
    this.#gl = HalftoneRenderer.create(this.#canvas);
    if (this.#gl?.software) this.#quality = Math.min(this.#quality, 0.5);
    if (!this.#gl) {
      try {
        this.#ctx = this.#canvas.getContext('2d');
      } catch {
        this.#ctx = null;
      }
    }
    this.#load();
  }

  /** 2D fallback: copies the picture into a small buffer (about 160 px wide) for CPU sampling. */
  #sample(img: HTMLImageElement): void {
    this.#pixels = null;
    try {
      const w = Math.min(160, img.naturalWidth);
      const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      if (!g) return;
      g.drawImage(img, 0, 0, w, h);
      this.#pixels = g.getImageData(0, 0, w, h);
    } catch {
      this.#pixels = null; // tainted: plain fade only
    }
  }

  /**
   * Bakes the procedural scene at a size matched to the displayed width. Skips until the host has a
   * size, and only re-bakes when the display grows past the current bake (shrinking keeps it).
   */
  #bakeScene(): void {
    if (!this.#gl || this.getAttribute('src') || !this.#width) return;
    const [width, height] = bakeSize(this.#width, this.#dpr, this.#ratio());
    if (width <= this.#bakedWidth) return;
    try {
      this.#gl.bakeScene(this.#seed(), width, height);
      this.#bakedWidth = width;
    } catch (error) {
      console.warn('[ai-native-effects] halftone-reveal: could not bake the procedural scene.', error);
    }
  }

  #load(): void {
    const token = ++this.#loadToken;
    const src = this.getAttribute('src');
    if (!src) {
      this.#image = null;
      this.#pixels = null;
      this.#syncRatio();
      this.#bakedWidth = 0;
      this.#bakeScene();
      this.#dirty = true;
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
        this.#syncRatio();
        if (this.#gl) {
          try {
            this.#gl.setImage(img, img.naturalWidth, img.naturalHeight);
          } catch {
            // Cross-origin without CORS: fall back to the 2D renderer (plain fade).
            this.#gl.dispose();
            this.#gl = null;
            this.#swapCanvas();
            this.#ctx = this.#canvas.getContext('2d');
          }
        }
        if (!this.#gl) this.#sample(img);
        this.#fit();
      })
      .catch((error) => console.warn(`[ai-native-effects] halftone-reveal: could not load ${src}`, error));
  }

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.#dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    this.#width = rect.width;
    this.#height = rect.height;
    this.#scale = renderScale(rect.width, rect.height, this.#dpr, this.#quality);
    this.#canvas.width = Math.max(1, Math.round(rect.width * this.#scale));
    this.#canvas.height = Math.max(1, Math.round(rect.height * this.#scale));
    this.#bakeScene();
    this.#dirty = true;
    this.tick(0);
  }

  // --- frame ---------------------------------------------------------------------

  protected tick(deltaMs: number): void {
    const reduced = this.reducedMotion;
    const target = this.progress;
    const prev = this.#t;

    if (target != null) {
      this.#t = reduced ? target : damp(this.#t, target, 7, deltaMs);
      if (Math.abs(this.#t - target) < 0.0005) this.#t = target;
    } else if (reduced) {
      this.#t = 1;
    } else {
      const duration = parseNumber(this.getAttribute('duration'), 2600, 0, 120000);
      const delay = parseNumber(this.getAttribute('delay'), 400, 0, 60000);
      const age = this.elapsed - this.#autoStart;
      this.#t = revealAt(age, delay, duration);
      if (this.hasAttribute('loop') && age > delay + duration + 1800) this.replay();
    }

    if (this.#t >= 1 && !this.#completed) {
      this.#completed = true;
      this.dispatchEvent(new CustomEvent<HalftoneCompleteDetail>('ane-halftone-complete', { detail: { ink: this.#ink() }, bubbles: true, composed: true }));
    }
    if (this.#t < 1 && this.#completed) this.#completed = false;

    const p = this.#pointer;
    const prevStrength = p.strength;
    const want = this.hasAttribute('hover') && p.inside ? 1 : 0;
    p.strength = reduced ? want : damp(p.strength, want, 9, deltaMs);
    if (Math.abs(p.strength - want) < 0.002) p.strength = want;

    const pct = String(Math.round(this.#t * 100));
    if (this.#meter.getAttribute('aria-valuenow') !== pct) {
      this.#meter.setAttribute('aria-label', 'Image reveal');
      this.#meter.setAttribute('aria-valuenow', pct);
    }

    if (this.#dirty || this.#t !== prev || p.strength !== prevStrength) {
      this.#adapt();
      this.#render();
      this.#dirty = false;
    } else {
      this.#lastReal = 0;
    }
  }

  /** Lowers the render quality when consecutive rendered frames run slow (e.g. software WebGL). */
  #adapt(): void {
    if (!this.#gl) return;
    const now = performance.now();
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

  /** Re-applies the render scale to the canvas without re-baking the procedural scene. */
  #resizeCanvas(): void {
    if (!this.#width || !this.#height) return;
    this.#scale = renderScale(this.#width, this.#height, this.#dpr, this.#quality);
    this.#canvas.width = Math.max(1, Math.round(this.#width * this.#scale));
    this.#canvas.height = Math.max(1, Math.round(this.#height * this.#scale));
  }

  #render(): void {
    if (!this.#width) return;
    const ink = this.#ink();
    const dpr = this.#scale;
    const cell = parseNumber(this.getAttribute('cell'), 10, 3, 80) * dpr;
    const radius = parseNumber(this.getAttribute('radius'), 120, 10, 2000) * dpr;
    const p = this.#pointer;
    const paper = toRgb(this.#probe, this.#paper(), ink === 'color' ? [0.055, 0.06, 0.075] : [0.957, 0.945, 0.918]);
    if (this.#gl) {
      const degrees = parseNumber(this.getAttribute('angle'), ink === 'cmyk' ? 0 : 45, -360, 360);
      this.#gl.render({
        cell,
        angle: (degrees * Math.PI) / 180,
        shape: parseShape(this.getAttribute('shape')),
        ink,
        softness: parseNumber(this.getAttribute('softness'), 0.15, 0, 1),
        background: paper,
        ink1: toRgb(this.#probe, this.getAttribute('color') || INK_DEFAULT, [0.086, 0.086, 0.102]),
        ink2: paper,
        progress: this.#t,
        focus: [p.x * dpr, p.y * dpr, radius, p.strength],
      });
      return;
    }
    this.#render2d(cell, radius, paper, ink);
  }

  /** 2D fallback: an unrotated round-dot screen sampled on the CPU, then a fade to the picture. */
  #render2d(cell: number, radius: number, paper: Rgb, ink: HalftoneInk): void {
    const ctx = this.#ctx;
    if (!ctx) return;
    const { width: w, height: h } = this.#canvas;
    const css = (c: Rgb): string => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
    ctx.globalAlpha = 1;
    ctx.fillStyle = css(paper);
    ctx.fillRect(0, 0, w, h);
    const img = this.#image;
    const fit = img ? coverRect(img.naturalWidth, img.naturalHeight, w, h) : null;
    const px = this.#pixels;
    if (img && fit && px) {
      const ink1 = toRgb(this.#probe, this.getAttribute('color') || INK_DEFAULT, [0.086, 0.086, 0.102]);
      const sx = px.width / img.naturalWidth;
      const sy = px.height / img.naturalHeight;
      const ptr = this.#pointer;
      for (let y = cell / 2; y < h + cell; y += cell) {
        for (let x = cell / 2; x < w + cell; x += cell) {
          const ix = Math.min(px.width - 1, Math.max(0, Math.floor((fit.sx + (x / w) * fit.sw) * sx)));
          const iy = Math.min(px.height - 1, Math.max(0, Math.floor((fit.sy + (y / h) * fit.sh) * sy)));
          const o = (iy * px.width + ix) * 4;
          const s: Rgb = [px.data[o]! / 255, px.data[o + 1]! / 255, px.data[o + 2]! / 255];
          const d = Math.hypot(x - ptr.x * this.#scale, y - ptr.y * this.#scale);
          const m = Math.max(this.#t, ptr.strength * (1 - smoothstep(radius * 0.35, radius, d)));
          const base = ink === 'color' ? Math.max(s[0], s[1], s[2]) : 1 - (0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]);
          const cov = Math.min(1, base + m * 1.2);
          if (cov <= 0.002) continue;
          const k = smoothstep(0.2, 0.65, m);
          const dot = ink === 'color' ? s : ink1;
          ctx.fillStyle = css([dot[0] + (s[0] - dot[0]) * k, dot[1] + (s[1] - dot[1]) * k, dot[2] + (s[2] - dot[2]) * k]);
          ctx.beginPath();
          ctx.arc(x, y, Math.sqrt(cov / Math.PI) * cell * (1 + 0.3 * cov * cov), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = smoothstep(0.7, 1, this.#t);
    } else {
      ctx.globalAlpha = this.#t;
    }
    if (ctx.globalAlpha > 0) {
      if (img && fit) ctx.drawImage(img, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, w, h);
      else if (!img) {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#2c4a2a');
        g.addColorStop(1, '#6a6a48');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }
    ctx.globalAlpha = 1;
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Source rectangle that cover-fits an `iw` x `ih` image into `w` x `h`. */
export function coverRect(iw: number, ih: number, w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  const ar = w / h;
  const ir = iw / ih;
  if (ir > ar) {
    const sw = ih * ar;
    return { sx: (iw - sw) / 2, sy: 0, sw, sh: ih };
  }
  const sh = iw / ar;
  return { sx: 0, sy: (ih - sh) / 2, sw: iw, sh };
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-halftone-reveal': HalftoneRevealElement;
  }
  interface HTMLElementEventMap {
    'ane-halftone-complete': CustomEvent<HalftoneCompleteDetail>;
  }
}

/** Registers `<ane-halftone-reveal>` (or a custom tag name). Safe to call more than once. */
export function defineHalftoneReveal(tag = 'ane-halftone-reveal'): void {
  defineElement(tag, HalftoneRevealElement);
}
