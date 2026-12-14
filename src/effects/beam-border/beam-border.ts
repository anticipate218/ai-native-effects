import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, easeInOutSine, easeOutCubic, parseNumber } from '../../core/math';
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
/* The glow paints outside the element. Layout containment turns that overflow into ink overflow, so it never
   adds scrollable overflow to the page (no sideways scrolling when the element sits against the viewport edge). */
.fx { position: absolute; inset: 0; pointer-events: none; z-index: 1; contain: layout; }
canvas { position: absolute; pointer-events: none; }
`;

type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];

/** Cruise speed: one lap every 4 s at `speed=1`, as a fraction of the perimeter per ms. */
const CRUISE = 1 / 4000;
/** Split beams travel half a lap in this long, then the whole border flashes for FLASH_MS. */
const TRAVEL_MS = 650;
const FLASH_MS = 560;
/** After a burst the single beam fades back in over this long. */
const APPEAR_MS = 280;
/** Tail segments for the core line and for the two soft glow passes. */
const SEGMENTS = 48;
const SOFT_SEGMENTS = 24;
/** Share of the tail a parked beam keeps behind its head; the same length pools ahead of it. */
const POOL = 0.22;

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

/** Radius (CSS px) of the light a beam head throws on the card and its surroundings. */
export const spillRadius = (thickness: number): number => 26 + thickness * 10;

/**
 * Splits a tail of `tail` px for a beam moving at `stretch` (0 parked, 1 at cruise speed or faster):
 * returns the part trailing behind the head and the part pooling ahead of it. A cruising beam is a
 * comet; a parked one gathers into a short, symmetric pool of light.
 */
export function tailSplit(tail: number, stretch: number): [back: number, front: number] {
  const k = clamp(stretch, 0, 1);
  return [tail * (POOL + (1 - POOL) * k), tail * POOL * (1 - k)];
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
 * the border, where it gathers into a pool of light and follows; click and it splits into two beams
 * that race round, meet on the far side and flash the whole border once.
 *
 * @attr color - beam head colour, default `#7c5cff`
 * @attr accent - beam tail colour, default `#5ef2ff`
 * @attr track - static border colour under the beam, default `rgba(255,255,255,0.08)` (`none` to hide)
 * @attr radius - corner radius in px, default: the host's border-radius, else `16`
 * @attr thickness - line width in px, `0.5`-`8`, default `2`
 * @attr length - tail length as a fraction of the perimeter, `0.05`-`0.9`, default `0.28`
 * @attr beams - cruising beams, `1`-`4`, spaced evenly, default `1`
 * @attr glow - strength of the halo and the light thrown on the card, `0`-`1`, default `0.6`
 * @attr attract - pointer attraction radius in px (`0` disables following), default `120`
 * @attr burst - split on click (`on` default | `off`)
 * @attr speed, motion
 * @fires ane-beam-burst - when a click or `burst()` splits the beam (`detail.at` is the arc-length fraction 0..1)
 * @cssprop --ane-beam-radius - corner radius used for the host when `radius` is not set
 */
export class BeamBorderElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'color', 'accent', 'track', 'radius', 'thickness', 'length', 'beams', 'glow', 'attract', 'burst'];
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

  /** Lead beam head (arc length, px) and velocity (px/ms of effect time). */
  #s = 0;
  #v = 0;
  #dir = 1;
  /** 0 when parked, 1 at cruise speed: stretches the pooled light into a comet. */
  #stretch = 1;
  /** Rises to 1 while the pointer or focus pulls the beam: a brighter head and more light on the card. */
  #heat = 0;
  /** Fade-in of the single beam after a burst (0..1). */
  #appear = 1;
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
  get #glow(): number {
    return parseNumber(this.getAttribute('glow'), 0.6, 0, 1);
  }
  get #attract(): number {
    return parsePx(this.getAttribute('attract'), 120, 0, 2000);
  }
  get #burstEnabled(): boolean {
    return this.getAttribute('burst') !== 'off';
  }

  /** `true` while a split is in flight. */
  get bursting(): boolean {
    return this.#burst !== null;
  }

  /** The lead beam's head as a fraction of the perimeter (0..1, clockwise from the start of the top edge). */
  get position(): number {
    const L = this.#path?.length ?? 0;
    return L > 0 ? wrap(this.#s, L) / L : 0;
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
    root.innerHTML = `<style>${STYLE}</style><div class="content" part="content"><slot></slot></div><div class="fx"><canvas aria-hidden="true"></canvas></div>`;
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
    if (name === 'radius' || name === 'thickness' || name === 'glow') this.#fit();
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
    const pad = Math.ceil(Math.max(th * 5 + 12, this.#glow > 0 ? spillRadius(th) + 2 : 0));
    const first = !this.#path;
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
    // Start already cruising rather than accelerating from rest.
    if (first) this.#v = CRUISE * this.#path.length * this.#dir;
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
      this.#drawRing(ctx, path, 0, 0.85, false);
      if (target !== null) {
        this.#drawSpill(ctx, path, target, 1.4, 1);
        this.#drawHead(ctx, path, target, 0.8, 1.2);
      }
      return;
    }
    // `deltaMs` is effect time (already scaled by `speed`). Fixed 16 ms substeps keep the spring stable on long frames.
    const cruise = CRUISE * L;
    let remaining = Math.min(deltaMs, 100);
    while (remaining > 0) {
      const dt = Math.min(16, remaining);
      remaining -= dt;
      if (target !== null && !this.#burst) {
        // Critically damped spring towards the nearest border point, the short way round.
        const k = 0.00012;
        const c = 2 * Math.sqrt(k);
        this.#v += (k * loopDelta(this.#s, target, L) - c * this.#v) * dt;
        if (Math.abs(this.#v) > 0.02) this.#dir = Math.sign(this.#v);
      } else {
        this.#v += (cruise * this.#dir - this.#v) * (1 - Math.exp(-dt / 220));
      }
      this.#s = wrap(this.#s + this.#v * dt, L);
      this.#stretch += (clamp(Math.abs(this.#v) / cruise, 0, 1) - this.#stretch) * (1 - Math.exp(-dt / 140));
      const hot = target !== null ? 1 : 0;
      this.#heat += (hot - this.#heat) * (1 - Math.exp(-dt / (hot ? 180 : 480)));
      this.#appear = Math.min(1, this.#appear + dt / APPEAR_MS);
      if (this.#burst) this.#burst.t += dt;
    }

    this.#clear(ctx);
    this.#drawTrack(ctx, path);
    const tail = this.#length * L;
    if (this.#burst) {
      this.#drawBurst(ctx, path, this.#burst, tail);
      return;
    }
    const [back, front] = tailSplit(tail, this.#stretch);
    const heat = this.#heat;
    const appear = easeOutCubic(this.#appear);
    const n = this.#beams;
    for (let i = 0; i < n; i++) {
      const head = this.#s + (i * L) / n;
      const alpha = (i === 0 ? 1 : 0.8) * appear;
      this.#drawSpill(ctx, path, head, alpha * (1 + heat * 0.9), 1 + heat * 0.15);
      this.#drawTail(ctx, path, head, back, this.#dir, alpha);
      this.#drawTail(ctx, path, head, front, -this.#dir, alpha);
      this.#drawHead(ctx, path, head, alpha, 1 + heat * 0.35);
    }
  }

  /** Two beams race from the origin round both sides; where they meet the whole border flashes once. */
  #drawBurst(ctx: CanvasRenderingContext2D, path: RoundRectPath, burst: Burst, tail: number): void {
    const L = path.length;
    const half = L / 2;
    const raw = clamp(burst.t / TRAVEL_MS, 0, 1);
    const travelled = easeInOutSine(raw) * half;
    const len = Math.min(tail, Math.max(1, travelled));
    // A spark where the beam split.
    const spark = 1 - clamp(burst.t / 260, 0, 1);
    if (spark > 0) {
      this.#drawSpill(ctx, path, burst.origin, spark * 1.8, 1.2);
      this.#drawHead(ctx, path, burst.origin, spark, 1 + (1 - spark) * 1.5);
    }
    if (raw < 1) {
      for (const dir of [1, -1]) {
        const head = burst.origin + dir * travelled;
        this.#drawSpill(ctx, path, head, 1, 1);
        this.#drawTail(ctx, path, head, len, dir, 1);
        this.#drawHead(ctx, path, head, 1, 1.15);
      }
      return;
    }
    const f = clamp((burst.t - TRAVEL_MS) / FLASH_MS, 0, 1);
    const meet = burst.origin + half;
    const fade = (1 - f) ** 2;
    this.#drawRing(ctx, path, meet, 0.9 * fade, true);
    this.#drawSpill(ctx, path, meet, 2.4 * fade, 1 + f * 1.2);
    for (const dir of [1, -1]) this.#drawTail(ctx, path, meet, len * (1 - f), dir, 1 - f);
    this.#drawHead(ctx, path, meet, 1.5 * (1 - f), 1 + f * 2.5);
    if (f >= 1) {
      // The light gathers back into one beam at the meeting point and sets off clockwise again.
      this.#s = wrap(meet, L);
      this.#v = 0;
      this.#dir = 1;
      this.#stretch = 0;
      this.#appear = 0;
      this.#burst = null;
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

  /** Comet tail from `head`, `len` px long, trailing opposite to `dir`; fades from color to accent. */
  #drawTail(ctx: CanvasRenderingContext2D, path: RoundRectPath, head: number, len: number, dir: number, alpha: number): void {
    if (len < 0.5 || alpha <= 0) return;
    const th = this.#thickness;
    const glow = this.#glow;
    ctx.globalCompositeOperation = 'lighter';
    // Butt caps: round caps on short segments overlap heavily and additive blending turns each joint into a bead.
    ctx.lineCap = 'butt';
    // A wide haze, a soft glow, then the core line: [segments, width, opacity].
    const passes: Array<[number, number, number]> = [
      [SOFT_SEGMENTS, th * 10, 0.075 * glow],
      [SOFT_SEGMENTS, th * 4.5, 0.12 + 0.16 * glow],
      [SEGMENTS, th, 1],
    ];
    for (const [segments, width, opacity] of passes) {
      if (opacity <= 0) continue;
      const core = segments === SEGMENTS;
      for (let i = 0; i < segments; i++) {
        const u = i / segments;
        let rgb = mixRgb(this.#color, this.#accent, u);
        // The core runs white-hot just behind the head, like a real filament.
        if (core) rgb = mixRgb(rgb, WHITE, 0.6 * (1 - u) ** 3);
        ctx.strokeStyle = rgba(rgb, (1 - u) ** 1.6 * alpha * opacity);
        ctx.lineWidth = width * (1 - u * 0.55);
        ctx.beginPath();
        // Segments abut exactly: under 'lighter', complementary edge coverage sums to 1, while any overlap is drawn twice and shows as a bright seam.
        this.#trace(ctx, path, head - (dir * len * i) / segments, len / segments, -dir);
        ctx.stroke();
      }
    }
  }

  #drawHead(ctx: CanvasRenderingContext2D, path: RoundRectPath, s: number, alpha: number, scale: number): void {
    if (alpha <= 0) return;
    const p = path.at(s);
    const r = this.#thickness * 4 * scale;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, rgba(WHITE, 0.95 * alpha));
    g.addColorStop(0.3, rgba(mixRgb(this.#color, WHITE, 0.3), 0.7 * alpha));
    g.addColorStop(1, rgba(this.#color, 0));
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Soft light the head throws on the card and its surroundings (scaled by `glow`). */
  #drawSpill(ctx: CanvasRenderingContext2D, path: RoundRectPath, s: number, alpha: number, scale: number): void {
    const glow = this.#glow;
    if (glow <= 0 || alpha <= 0) return;
    const p = path.at(s);
    const r = spillRadius(this.#thickness) * scale;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, rgba(this.#color, 0.26 * glow * alpha));
    g.addColorStop(0.4, rgba(mixRgb(this.#color, this.#accent, 0.5), 0.09 * glow * alpha));
    g.addColorStop(1, rgba(this.#accent, 0));
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  }

  /** The whole outline, blending from `color` at `anchor` to `accent` on the far side (and back). */
  #drawRing(ctx: CanvasRenderingContext2D, path: RoundRectPath, anchor: number, alpha: number, soft: boolean): void {
    if (alpha <= 0.002) return;
    const L = path.length;
    const th = this.#thickness;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'butt';
    for (let pass = soft ? 0 : 1; pass < 2; pass++) {
      for (let i = 0; i < SEGMENTS; i++) {
        const from = anchor + (i * L) / SEGMENTS;
        const u = Math.abs(loopDelta(anchor, from + L / (2 * SEGMENTS), L)) / (L / 2);
        ctx.strokeStyle = rgba(mixRgb(this.#color, this.#accent, u), pass === 0 ? alpha * (0.12 + 0.16 * this.#glow) : alpha);
        ctx.lineWidth = pass === 0 ? th * 4.5 : th;
        ctx.beginPath();
        this.#trace(ctx, path, from, L / SEGMENTS, 1);
        ctx.stroke();
      }
    }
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
