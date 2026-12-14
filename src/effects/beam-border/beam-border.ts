import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, easeInOutSine, parseNumber } from '../../core/math';
import { loopDelta, RoundRectPath, wrap } from './path';

export { loopDelta, RoundRectPath, wrap } from './path';

const STYLE = /* css */ `
:host {
  display: inline-block;
  position: relative;
  vertical-align: middle;
  border-radius: var(--ane-beam-radius, 16px);
}
:host([hidden]) { display: none; }
.content { position: relative; border-radius: inherit; }
/* border-radius is not inherited: pass it through the slot so slotted content can use \`border-radius: inherit\`. */
slot { border-radius: inherit; }
canvas { position: absolute; pointer-events: none; z-index: 1; }
`;

type Rgb = [number, number, number];

/** Cruise speed: one lap every 4 s at `speed=1`, expressed as a fraction of the perimeter per ms. */
const CRUISE = 1 / 4000;
/** Split beams travel half a lap in this long, then flash for FLASH_MS. */
const TRAVEL_MS = 650;
const FLASH_MS = 260;
const SEGMENTS = 48;

/** Blends two colours: `u = 0` gives `a`, `u = 1` gives `b`. */
export function mixRgb(a: Rgb, b: Rgb, u: number): Rgb {
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/** Parses the two forms a canvas normalises `fillStyle` to: `#rrggbb` and `rgba(r, g, b, a)`. */
export function parseCanvasColor(value: string, fallback: Rgb): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const nums = value.match(/-?\d*\.?\d+/g);
  if (nums && nums.length >= 3) return [Number(nums[0]), Number(nums[1]), Number(nums[2])];
  return fallback;
}

/** Reads a CSS-pixel attribute written either as a plain number (`16`) or with a unit (`16px`). */
export const parsePx = (value: string | null, fallback: number, min: number, max: number): number =>
  parseNumber(value?.trim().replace(/px$/i, '') ?? null, fallback, min, max);

const rgba = (c: Rgb, a: number): string =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp(a, 0, 1).toFixed(3)})`;

interface Burst {
  origin: number;
  t: number;
}

/**
 * `<ane-beam-border>`: wraps a card or button and runs a comet-tailed beam around its rounded border.
 * The beam is drawn along an arc-length parameterised path, so it keeps a constant speed through the
 * corners. Bring the pointer (or keyboard focus) close and the beam springs to the nearest point on
 * the border and follows it; click and it splits into two beams that race round and flash where they meet.
 *
 * @attr color - beam head colour, default `#7c5cff`
 * @attr accent - beam tail colour, default `#5ef2ff`
 * @attr track - static border colour under the beam, default `rgba(255,255,255,0.08)` (`none` to hide)
 * @attr radius - corner radius in px, default: the host's border-radius, else `16`
 * @attr thickness - line width in px, `0.5`-`8`, default `2`
 * @attr length - tail length as a fraction of the perimeter, `0.05`-`0.9`, default `0.28`
 * @attr beams - cruising beams, `1`-`4`, spaced evenly, default `1`
 * @attr attract - pointer attraction radius in px (`0` disables following), default `120`
 * @attr burst - split on click (`on` default | `off`)
 * @attr speed, motion
 * @fires ane-beam-burst - when a click splits the beam (`detail.at` is the arc-length fraction 0..1)
 * @cssprop --ane-beam-radius - corner radius used for the host when `radius` is not set
 */
export class BeamBorderElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'color', 'accent', 'track', 'radius', 'thickness', 'length', 'beams', 'attract', 'burst'];
  }

  #canvas: HTMLCanvasElement | null = null;
  #ctx: CanvasRenderingContext2D | null = null;
  #resize: ResizeObserver | null = null;
  #path: RoundRectPath | null = null;
  #width = 0;
  #height = 0;
  #pad = 0;
  #color: Rgb = [124, 92, 255];
  #accent: Rgb = [94, 242, 255];
  #track = 'rgba(255,255,255,0.08)';

  /** Lead beam head (arc length, px) and velocity (px/ms). */
  #s = 0;
  #v = 0;
  #dir = 1;
  #pointerTarget: number | null = null;
  #focusTarget: number | null = null;
  #burst: Burst | null = null;
  #dirty = true;

  get #thickness(): number {
    return parsePx(this.getAttribute('thickness'), 2, 0.5, 8);
  }
  get #length(): number {
    return parseNumber(this.getAttribute('length'), 0.28, 0.05, 0.9);
  }
  get #beams(): number {
    return Math.round(parseNumber(this.getAttribute('beams'), 1, 1, 4));
  }
  get #attract(): number {
    return parsePx(this.getAttribute('attract'), 120, 0, 2000);
  }
  get #burstEnabled(): boolean {
    return this.getAttribute('burst') !== 'off';
  }

  /** `true` while a click split is in flight. */
  get bursting(): boolean {
    return this.#burst !== null;
  }

  /** Splits the beam from arc-length fraction `at` (0..1, default: the lead beam's position). */
  burst(at?: number): void {
    const path = this.#path;
    if (!path || !path.length || this.reducedMotion) return;
    const origin = at === undefined ? this.#s : wrap(at, 1) * path.length;
    this.#burst = { origin, t: 0 };
    this.dispatchEvent(new CustomEvent('ane-beam-burst', { bubbles: true, composed: true, detail: { at: origin / path.length } }));
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><div class="content" part="content"><slot></slot></div><canvas aria-hidden="true"></canvas>`;
    this.#canvas = root.querySelector('canvas');
    this.#ctx = this.#canvas?.getContext('2d') ?? null;
    this.#syncColors();
    this.#syncRadius();
    this.addEventListener('click', this.#onClick);
    this.addEventListener('focusin', this.#onFocusIn);
    this.addEventListener('focusout', this.#onFocusOut);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.#resize && typeof ResizeObserver === 'function') {
      this.#resize = new ResizeObserver(() => this.#fit());
      this.#resize.observe(this);
    }
    globalThis.addEventListener?.('pointermove', this.#onPointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.#onPointerLeave);
    this.#fit();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#resize?.disconnect();
    this.#resize = null;
    globalThis.removeEventListener?.('pointermove', this.#onPointerMove);
    document.documentElement.removeEventListener('pointerleave', this.#onPointerLeave);
    this.#pointerTarget = null;
  }

  protected override attributeChanged(name: string): void {
    if (name === 'color' || name === 'accent' || name === 'track') this.#syncColors();
    if (name === 'radius') this.#syncRadius();
    if (name === 'radius' || name === 'thickness') this.#fit();
    if (name === 'attract' && this.#attract === 0) this.#pointerTarget = null;
    this.#dirty = true;
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) this.#burst = null;
    this.#dirty = true;
    this.tick(0);
  }

  #syncColors(): void {
    const ctx = this.#ctx;
    const style = getComputedStyle(this);
    const color = this.getAttribute('color') || style.getPropertyValue('--ane-primary').trim() || '#7c5cff';
    const accent = this.getAttribute('accent') || style.getPropertyValue('--ane-accent').trim() || '#5ef2ff';
    const resolve = (value: string, fallback: Rgb): Rgb => {
      if (!ctx) return parseCanvasColor(value, fallback);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = value;
      return parseCanvasColor(String(ctx.fillStyle), fallback);
    };
    this.#color = resolve(color, [124, 92, 255]);
    this.#accent = resolve(accent, [94, 242, 255]);
    this.#track = this.getAttribute('track') || 'rgba(255,255,255,0.08)';
  }

  #syncRadius(): void {
    const radius = this.getAttribute('radius');
    if (radius !== null && radius !== '') this.style.setProperty('--ane-beam-radius', `${parsePx(radius, 16, 0, 999)}px`);
    else this.style.removeProperty('--ane-beam-radius');
  }

  #radius(): number {
    const attr = this.getAttribute('radius');
    if (attr !== null && attr !== '') return parsePx(attr, 16, 0, 999);
    const computed = parseFloat(getComputedStyle(this).borderTopLeftRadius);
    return Number.isFinite(computed) ? computed : 16;
  }

  /** Sizes the canvas (host + glow margin) and rebuilds the path, keeping the beam's relative position. */
  #fit(): void {
    const canvas = this.#canvas;
    if (!canvas) return;
    const rect = this.getBoundingClientRect();
    const th = this.#thickness;
    const pad = Math.ceil(th * 5 + 12);
    const fraction = this.#path?.length ? this.#s / this.#path.length : 0;
    this.#width = rect.width;
    this.#height = rect.height;
    this.#pad = pad;
    Object.assign(canvas.style, { left: `${-pad}px`, top: `${-pad}px`, width: `${rect.width + pad * 2}px`, height: `${rect.height + pad * 2}px` });
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round((rect.width + pad * 2) * dpr));
    canvas.height = Math.max(1, Math.round((rect.height + pad * 2) * dpr));
    this.#ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    const inset = th / 2;
    this.#path = new RoundRectPath(pad + inset, pad + inset, rect.width - th, rect.height - th, Math.max(0, this.#radius() - inset));
    this.#s = fraction * this.#path.length;
    this.#dirty = true;
    this.tick(0);
  }

  /** Arc length on the outline closest to a viewport point, or `null` if it is outside the attraction radius. */
  #targetFor(clientX: number, clientY: number, ignoreRadius = false): number | null {
    const path = this.#path;
    if (!path || !path.length) return null;
    const rect = this.getBoundingClientRect();
    const x = clientX - rect.left + this.#pad;
    const y = clientY - rect.top + this.#pad;
    const s = path.nearest(x, y);
    if (ignoreRadius) return s;
    const attract = this.#attract;
    if (attract <= 0) return null;
    const inside = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    const q = path.at(s);
    return inside || Math.hypot(q.x - x, q.y - y) <= attract ? s : null;
  }

  #onPointerMove = (event: PointerEvent): void => {
    const target = this.#targetFor(event.clientX, event.clientY);
    if (target !== this.#pointerTarget) this.#dirty = true;
    this.#pointerTarget = target;
  };

  #onPointerLeave = (): void => {
    this.#pointerTarget = null;
    this.#dirty = true;
  };

  #onFocusIn = (event: FocusEvent): void => {
    const el = event.composedPath()[0];
    if (!(el instanceof Element) || this.#attract <= 0) return;
    const r = el.getBoundingClientRect();
    this.#focusTarget = this.#targetFor(r.left + r.width / 2, r.top + r.height / 2, true);
    this.#dirty = true;
  };

  #onFocusOut = (): void => {
    queueMicrotask(() => {
      if (!this.matches(':focus-within')) this.#focusTarget = null;
      this.#dirty = true;
    });
  };

  #onClick = (event: MouseEvent): void => {
    if (!this.#burstEnabled || this.reducedMotion || !this.#path) return;
    const target = this.#targetFor(event.clientX, event.clientY, true);
    if (target !== null) this.burst(target / this.#path.length);
  };

  protected tick(deltaMs: number): void {
    const ctx = this.#ctx;
    const path = this.#path;
    if (!ctx || !path || !path.length || !this.#width) return;
    const L = path.length;
    const target = this.#focusTarget ?? this.#pointerTarget;
    if (this.reducedMotion) {
      if (!this.#dirty) return;
      this.#dirty = false;
      this.#clear(ctx);
      this.#drawStatic(ctx, path, target);
      return;
    }
    // `deltaMs` is effect time (already scaled by `speed`). Fixed 16 ms substeps keep the spring stable on long frames.
    let remaining = Math.min(deltaMs, 100);
    while (remaining > 0) {
      const dt = Math.min(16, remaining);
      remaining -= dt;
      if (target !== null) {
        const k = 0.00012;
        const c = 2 * Math.sqrt(k);
        this.#v += (k * loopDelta(this.#s, target, L) - c * this.#v) * dt;
        if (Math.abs(this.#v) > 0.02) this.#dir = Math.sign(this.#v);
      } else {
        const cruise = CRUISE * L * this.#dir;
        this.#v += (cruise - this.#v) * (1 - Math.exp(-dt / 220));
      }
      this.#s = wrap(this.#s + this.#v * dt, L);
      if (this.#burst) this.#burst.t += dt;
    }

    this.#clear(ctx);
    this.#drawTrack(ctx, path);
    const tail = this.#length * L;
    const burst = this.#burst;
    if (burst) {
      const half = L / 2;
      const raw = clamp(burst.t / TRAVEL_MS, 0, 1);
      const u = easeInOutSine(raw);
      const travelled = u * half;
      const len = Math.min(tail, Math.max(1, travelled));
      this.#drawBeam(ctx, path, burst.origin + travelled, len, 1, 1);
      this.#drawBeam(ctx, path, burst.origin - travelled, len, -1, 1);
      if (raw >= 1) {
        const f = clamp((burst.t - TRAVEL_MS) / FLASH_MS, 0, 1);
        this.#drawHead(ctx, path, burst.origin + half, (1 - f) * 1.4, 1 + f * 3);
        if (f >= 1) {
          this.#s = wrap(burst.origin + half, L);
          this.#burst = null;
        }
      }
    } else {
      const n = this.#beams;
      for (let i = 0; i < n; i++) this.#drawBeam(ctx, path, this.#s + (i * L) / n, tail, this.#dir, i === 0 ? 1 : 0.8);
    }
  }

  #clear(ctx: CanvasRenderingContext2D): void {
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.#width + this.#pad * 2, this.#height + this.#pad * 2);
  }

  /** Traces the outline from `from` for `len` px in direction `dir` as a polyline. */
  #trace(ctx: CanvasRenderingContext2D, path: RoundRectPath, from: number, len: number, dir: number): void {
    const steps = Math.max(2, Math.ceil(len / 2));
    for (let i = 0; i <= steps; i++) {
      const p = path.at(from + (dir * len * i) / steps);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
  }

  #drawTrack(ctx: CanvasRenderingContext2D, path: RoundRectPath): void {
    if (this.#track === 'none') return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = this.#track;
    ctx.lineWidth = this.#thickness;
    ctx.beginPath();
    this.#trace(ctx, path, 0, path.length, 1);
    ctx.closePath();
    ctx.stroke();
  }

  /** Comet beam: head at `head`, tail of `len` px trailing opposite to `dir`, fading color to accent. */
  #drawBeam(ctx: CanvasRenderingContext2D, path: RoundRectPath, head: number, len: number, dir: number, alpha: number): void {
    const th = this.#thickness;
    ctx.globalCompositeOperation = 'lighter';
    // Butt caps: round caps on short segments overlap heavily and additive blending turns each joint into a bead.
    ctx.lineCap = 'butt';
    for (let pass = 0; pass < 2; pass++) {
      const glow = pass === 0;
      for (let i = 0; i < SEGMENTS; i++) {
        const u = i / SEGMENTS;
        const fade = (1 - u) ** 1.6 * alpha;
        ctx.strokeStyle = rgba(mixRgb(this.#color, this.#accent, u), glow ? fade * 0.22 : fade);
        ctx.lineWidth = glow ? th * 4.5 * (1 - u * 0.5) : th * (1 - u * 0.6);
        ctx.beginPath();
        // Segments abut exactly: under 'lighter', complementary edge coverage sums to 1, while any overlap is drawn twice and shows as a bright seam.
        this.#trace(ctx, path, head - (dir * len * i) / SEGMENTS, len / SEGMENTS, -dir);
        ctx.stroke();
      }
    }
    this.#drawHead(ctx, path, head, alpha, 1);
  }

  #drawHead(ctx: CanvasRenderingContext2D, path: RoundRectPath, s: number, alpha: number, scale: number): void {
    if (alpha <= 0) return;
    const p = path.at(s);
    const r = this.#thickness * 4 * scale;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, rgba([255, 255, 255], 0.9 * alpha));
    g.addColorStop(0.35, rgba(this.#color, 0.6 * alpha));
    g.addColorStop(1, rgba(this.#color, 0));
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Reduced motion: a static color-to-accent ring, plus an instant soft highlight near the pointer/focus. */
  #drawStatic(ctx: CanvasRenderingContext2D, path: RoundRectPath, target: number | null): void {
    const L = path.length;
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = this.#thickness;
    ctx.lineCap = 'butt';
    const n = SEGMENTS * 2;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      ctx.strokeStyle = rgba(mixRgb(this.#color, this.#accent, 1 - Math.abs(1 - 2 * u)), 0.85);
      ctx.beginPath();
      this.#trace(ctx, path, u * L, L / n + 0.5, 1);
      ctx.stroke();
    }
    if (target !== null) this.#drawHead(ctx, path, target, 0.8, 1.2);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-beam-border': BeamBorderElement;
  }
}

/** Registers `<ane-beam-border>` (or a custom tag name). Safe to call more than once. */
export function defineBeamBorder(tag = 'ane-beam-border'): void {
  defineElement(tag, BeamBorderElement);
}
