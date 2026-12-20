import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, parseNumber } from '../../core/math';
import { WaxRenderer, type RGB } from './wax-gl';
import {
  buildReliefField,
  crackGeometry,
  formatMonogram,
  insideDistance,
  mipChain,
  puddleHarmonics,
  reliefProfile,
  RELIEF_SIZE,
  WAX_MOTIFS,
  type CrackAngles,
  type PuddleHarmonics,
  type ReliefField,
  type WaxMotif,
} from './wax-relief';

export {
  buildReliefField,
  crackGeometry,
  formatMonogram,
  insideDistance,
  mipChain,
  puddleHarmonics,
  reliefProfile,
  RELIEF_SIZE,
  WAX_MOTIFS,
  type CrackAngles,
  type PuddleHarmonics,
  type ReliefField,
  type WaxMotif,
};

export type WaxState = 'molten' | 'stamped' | 'broken';

const DEFAULTS = {
  color: '#8f1d24',
  accent: '#e4b96b',
} as const;

/** Key light: azimuth (radians, y down) and the horizontal part of its unit direction (about 45° up). */
const DEFAULT_AZIMUTH = Math.atan2(-0.8, -0.6);
const LIGHT_XY = 0.7;

const STATE_WORDS: Record<WaxState, string> = {
  stamped: 'sealed',
  broken: 'broken open',
  molten: 'molten wax',
};

const STYLE = /* css */ `
:host {
  display: inline-block;
  position: relative;
  width: var(--ane-size, 220px);
  aspect-ratio: 1 / 1;
  vertical-align: middle;
  contain: layout style;
  touch-action: pan-y;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  border-radius: 50%;
}
:host([interactive="false"]) { cursor: default; }
:host([hidden]) { display: none; }
:host(:focus) { outline: none; }
:host(:focus-visible) { outline: 2px solid var(--ane-focus, currentColor); outline-offset: 2px; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
`;

function cssRgb(probe: CanvasRenderingContext2D | null, value: string | null, fallback: RGB): RGB {
  if (!probe || !value) return fallback;
  probe.fillStyle = '#000000';
  probe.fillStyle = value;
  const parsed = probe.fillStyle;
  if (parsed.startsWith('#') && parsed.length === 7) {
    return [
      parseInt(parsed.slice(1, 3), 16),
      parseInt(parsed.slice(3, 5), 16),
      parseInt(parsed.slice(5, 7), 16),
    ];
  }
  const m = parsed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return fallback;
}

const toLinear = (c: RGB): RGB => c.map((v) => (v / 255) ** 2.2) as RGB;
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Ease-out with a small overshoot: the shards spring apart and settle. */
const snapOut = (t: number): number => {
  const c = 1.9;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

/** Shortest signed angle from `a` to `b`. */
const angleTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * `<ane-wax-seal>` — a poured sealing-wax emblem rendered in WebGL2. A brass die presses a bevelled
 * engraving (monogram and border motif) into glossy wax lit by a studio softbox that follows the
 * pointer; a click (or Enter / Space) breaks the seal into three shards, and it can be melted back
 * into a molten dome and stamped again.
 */
export class WaxSealElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'monogram',
      'color',
      'accent',
      'motif',
      'gold',
      'gloss',
      'state',
      'duration',
      'interactive',
      'quality',
      'seed',
      'label',
    ];
  }

  #canvas!: HTMLCanvasElement;
  #probe: CanvasRenderingContext2D | null = null;
  #gl: WaxRenderer | null = null;
  #ro: ResizeObserver | null = null;

  #width = 0;
  #height = 0;
  #quality = 1;
  #scale = 1;
  #frames = 0;
  #dirty = true;

  #colorLinear: RGB = toLinear([143, 29, 36]);
  #accentLinear: RGB = toLinear([228, 185, 107]);
  #colorCss: string = DEFAULTS.color;
  #accentCss: string = DEFAULTS.accent;

  #harmonics: PuddleHarmonics = puddleHarmonics(1);
  #cracks: CrackAngles = crackGeometry(1);
  #reliefDirty = true;

  #state: WaxState = 'stamped';
  #stamp = 1;
  #targetStamp = 1;
  #crack = 0;
  #targetCrack = 0;

  #azimuth = DEFAULT_AZIMUTH;
  #targetAzimuth = DEFAULT_AZIMUTH;
  #press = 0;
  #targetPress = 0;
  #pointerDown = false;
  #downPos: [number, number] | null = null;

  #ownRole = false;
  #ownTabIndex = false;
  #ownLabel = false;

  #lastTick = 0;
  #lastReal = 0;
  #frameTimes: number[] = [];

  get webgl(): boolean {
    return this.#gl !== null;
  }

  get state(): WaxState {
    return this.#state;
  }
  set state(next: WaxState) {
    this.setAttribute('state', next);
  }

  /** Stamping progress (0 = molten, 1 = stamped). */
  get stamped(): number {
    return this.#stamp;
  }

  /** Fracture progress (0 = intact, 1 = shards apart). */
  get cracked(): number {
    return this.#crack;
  }

  get frames(): number {
    return this.#frames;
  }

  get renderScale(): number {
    return this.#scale;
  }

  /** Animates the seal to the stamped state. */
  stamp(): void {
    this.setAttribute('state', 'stamped');
  }

  /** Fractures the seal into three shards. */
  break(): void {
    this.setAttribute('state', 'broken');
  }

  /** Melts the seal back into a molten wax dome. */
  reset(): void {
    this.setAttribute('state', 'molten');
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><canvas role="img"></canvas>`;
    this.#canvas = root.querySelector('canvas')!;
    try {
      this.#probe = document.createElement('canvas').getContext('2d');
    } catch {
      this.#probe = null;
    }
    this.#syncPalette();
    this.#syncSeed();
    this.#syncState(true);
    this.#syncLabel();

    this.addEventListener('pointermove', this.#onMove);
    this.addEventListener('pointerdown', this.#onDown);
    this.addEventListener('pointerup', this.#onUp);
    this.addEventListener('pointercancel', this.#onCancel);
    this.addEventListener('pointerleave', this.#onLeave);
    this.addEventListener('keydown', this.#onKey);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#syncLabel();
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
    this.#pointerDown = false;
    this.#downPos = null;
    if (this.#gl) {
      this.#gl.dispose();
      this.#gl = null;
      const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
      this.#canvas.replaceWith(fresh);
      this.#canvas = fresh;
      this.#width = this.#height = 0;
    }
  }

  protected override attributeChanged(name: string): void {
    switch (name) {
      case 'monogram':
      case 'motif':
        this.#reliefDirty = true;
        this.#syncLabel();
        this.#dirty = true;
        break;
      case 'color':
      case 'accent':
        this.#syncPalette();
        this.#dirty = true;
        break;
      case 'seed':
        this.#syncSeed();
        this.#dirty = true;
        break;
      case 'state':
        this.#syncState(this.reducedMotion);
        this.#syncLabel();
        this.#dirty = true;
        break;
      case 'quality':
        this.#quality = this.#baseQuality();
        this.#resizeCanvas();
        this.#dirty = true;
        break;
      case 'label':
      case 'interactive':
        this.#syncLabel();
        this.#dirty = true;
        break;
      case 'gold':
      case 'gloss':
      case 'duration':
        this.#dirty = true;
        break;
    }
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) {
      this.#stamp = this.#targetStamp;
      this.#crack = this.#targetCrack;
      this.#press = 0;
      this.#targetPress = 0;
      this.#azimuth = DEFAULT_AZIMUTH;
      this.#targetAzimuth = DEFAULT_AZIMUTH;
      this.#dirty = true;
    }
  }

  #num(name: string, fallback: number, min: number, max: number): number {
    return parseNumber(this.getAttribute(name), fallback, min, max);
  }

  #interactive(): boolean {
    return this.getAttribute('interactive') !== 'false';
  }

  #motif(): WaxMotif {
    const raw = (this.getAttribute('motif') ?? 'wreath').toLowerCase();
    return (WAX_MOTIFS as readonly string[]).includes(raw) ? (raw as WaxMotif) : 'wreath';
  }

  #monogram(): string {
    return formatMonogram(this.getAttribute('monogram'));
  }

  #seed(): number {
    return Math.round(this.#num('seed', 1, 0, 9999));
  }

  #baseQuality(): number {
    const explicit = this.getAttribute('quality');
    if (explicit !== null) return parseNumber(explicit, 1, 0.3, 1.5);
    return this.#gl?.software ? 0.5 : 1;
  }

  /** Canvas label, plus button semantics on the host while the seal can be clicked. */
  #syncLabel(): void {
    if (!this.#canvas) return;
    const text = this.getAttribute('label') || `Wax seal ${this.#monogram()}, ${STATE_WORDS[this.#state]}`;
    this.#canvas.setAttribute('aria-label', text);
    if (!this.isConnected) return;
    if (this.#interactive()) {
      if (!this.hasAttribute('role') || this.#ownRole) {
        this.setAttribute('role', 'button');
        this.#ownRole = true;
      }
      if (!this.hasAttribute('tabindex') || this.#ownTabIndex) {
        this.tabIndex = 0;
        this.#ownTabIndex = true;
      }
      if (!this.hasAttribute('aria-label') || this.#ownLabel) {
        this.setAttribute('aria-label', text);
        this.#ownLabel = true;
      }
    } else {
      if (this.#ownRole) this.removeAttribute('role');
      if (this.#ownTabIndex) this.removeAttribute('tabindex');
      if (this.#ownLabel) this.removeAttribute('aria-label');
      this.#ownRole = this.#ownTabIndex = this.#ownLabel = false;
    }
  }

  #syncPalette(): void {
    const cRaw = this.getAttribute('color') || DEFAULTS.color;
    const aRaw = this.getAttribute('accent') || DEFAULTS.accent;
    this.#colorCss = cRaw;
    this.#accentCss = aRaw;
    this.#colorLinear = toLinear(cssRgb(this.#probe, cRaw, [143, 29, 36]));
    this.#accentLinear = toLinear(cssRgb(this.#probe, aRaw, [228, 185, 107]));
  }

  #syncSeed(): void {
    const s = this.#seed();
    this.#harmonics = puddleHarmonics(s);
    this.#cracks = crackGeometry(s);
  }

  #syncState(instant: boolean): void {
    const raw = (this.getAttribute('state') ?? 'stamped').toLowerCase();
    const next: WaxState = raw === 'molten' || raw === 'broken' ? raw : 'stamped';
    this.#state = next;
    this.#targetStamp = next === 'molten' ? 0 : 1;
    this.#targetCrack = next === 'broken' ? 1 : 0;
    if (instant) {
      this.#stamp = this.#targetStamp;
      this.#crack = this.#targetCrack;
    }
  }

  #initRenderer(): void {
    this.#gl = WaxRenderer.create(this.#canvas);
    if (!this.#gl) {
      const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
      this.#canvas.replaceWith(fresh);
      this.#canvas = fresh;
      this.#syncLabel();
    }
    this.toggleAttribute('data-gl', !!this.#gl);
    this.#width = this.#height = 0;
    this.#quality = this.#baseQuality();
    this.#reliefDirty = true;
    this.#dirty = true;
  }

  #ensureRelief(): void {
    if (!this.#reliefDirty) return;
    if (this.#gl) this.#gl.setRelief(buildReliefField(this.#monogram(), this.#motif(), RELIEF_SIZE));
    this.#reliefDirty = false;
  }

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const resized = Math.abs(rect.width - this.#width) > 0.5 || Math.abs(rect.height - this.#height) > 0.5;
    this.#width = rect.width;
    this.#height = rect.height;
    if (!resized) return;
    this.#resizeCanvas();
    this.#dirty = true;
    if (!this.#gl) this.#paintFallback();
    else this.#render();
  }

  #resizeCanvas(): void {
    if (!this.#gl || !this.#width) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    let scale = dpr * this.#quality;
    const area = this.#width * this.#height;
    if (area * scale * scale > 1_200_000) scale = Math.sqrt(1_200_000 / area);
    this.#scale = scale;
    this.#canvas.width = Math.max(1, Math.round(this.#width * scale));
    this.#canvas.height = Math.max(1, Math.round(this.#height * scale));
    this.#dirty = true;
  }

  /** Molten → stamped → broken → stamped, as a click or Enter / Space does. */
  #advance(): void {
    const next: WaxState = this.#state === 'molten' ? 'stamped' : this.#state === 'stamped' ? 'broken' : 'stamped';
    this.setAttribute('state', next);
    this.dispatchEvent(new CustomEvent('ane-wax-seal-change', { detail: { state: next }, bubbles: true, composed: true }));
  }

  #onMove = (e: PointerEvent): void => {
    if (!this.#interactive() || this.reducedMotion || !this.#width || !this.#height) return;
    const rect = this.getBoundingClientRect();
    const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    // The pointer is the lamp: light comes from its side. Near the centre the direction is
    // unreliable, so it blends back towards the default upper-left light.
    const len = Math.hypot(nx, ny);
    const w = clamp((len - 0.08) / 0.32, 0, 1);
    const bx = Math.cos(DEFAULT_AZIMUTH) * (1 - w) + (len > 1e-4 ? nx / len : 0) * w;
    const by = Math.sin(DEFAULT_AZIMUTH) * (1 - w) + (len > 1e-4 ? ny / len : 0) * w;
    if (Math.hypot(bx, by) > 1e-3) this.#targetAzimuth = Math.atan2(by, bx);
    this.#dirty = true;
  };

  #onDown = (e: PointerEvent): void => {
    if (!this.#interactive() || this.reducedMotion) return;
    this.#pointerDown = true;
    this.#downPos = [e.clientX, e.clientY];
    this.#targetPress = 1;
    this.#dirty = true;
  };

  #onUp = (e: PointerEvent): void => {
    if (!this.#pointerDown) return;
    this.#pointerDown = false;
    this.#targetPress = 0;
    this.#dirty = true;
    if (this.#downPos && this.#interactive()) {
      const dx = e.clientX - this.#downPos[0];
      const dy = e.clientY - this.#downPos[1];
      if (Math.hypot(dx, dy) < 12) this.#advance();
    }
    this.#downPos = null;
  };

  #onKey = (e: KeyboardEvent): void => {
    if (!this.#interactive() || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    this.#advance();
  };

  #onCancel = (): void => {
    this.#pointerDown = false;
    this.#downPos = null;
    this.#targetPress = 0;
    this.#dirty = true;
  };

  #onLeave = (): void => {
    if (!this.#interactive() || this.reducedMotion) return;
    this.#pointerDown = false;
    this.#downPos = null;
    this.#targetPress = 0;
    this.#targetAzimuth = DEFAULT_AZIMUTH;
    this.#dirty = true;
  };

  protected tick(deltaMs: number): void {
    const now = performance.now();
    const realMs = this.#lastTick ? Math.min(100, Math.max(0, now - this.#lastTick)) : 16;
    this.#lastTick = now;
    if (!this.#width || !this.#height) return;

    let moving = false;
    if (this.reducedMotion) {
      if (this.#stamp !== this.#targetStamp || this.#crack !== this.#targetCrack) {
        this.#stamp = this.#targetStamp;
        this.#crack = this.#targetCrack;
        this.#dirty = true;
      }
    } else {
      const dur = this.#num('duration', 650, 100, 4000);
      const step = deltaMs / dur;

      if (this.#stamp !== this.#targetStamp) {
        const diff = this.#targetStamp - this.#stamp;
        this.#stamp = Math.abs(diff) <= step ? this.#targetStamp : this.#stamp + Math.sign(diff) * step;
        moving = true;
      }

      if (this.#crack !== this.#targetCrack) {
        const diff = this.#targetCrack - this.#crack;
        const crackStep = step * 1.35;
        this.#crack = Math.abs(diff) <= crackStep ? this.#targetCrack : this.#crack + Math.sign(diff) * crackStep;
        moving = true;
      }

      const k = 1 - Math.exp(-realMs * 0.012);
      const turn = angleTo(this.#azimuth, this.#targetAzimuth);
      if (turn !== 0) {
        this.#azimuth = Math.abs(turn) < 1e-3 ? this.#targetAzimuth : this.#azimuth + turn * k;
        moving = true;
      }
      const dp = this.#targetPress - this.#press;
      if (dp !== 0) {
        this.#press = Math.abs(dp) < 5e-4 ? this.#targetPress : this.#press + dp * k;
        moving = true;
      }
    }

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

  #adapt(now: number): void {
    if (this.#lastReal && now - this.#lastReal <= 250) {
      this.#frameTimes.push(now - this.#lastReal);
      if (this.#frameTimes.length > 15) this.#frameTimes.shift();
      const avg = this.#frameTimes.reduce((a, b) => a + b, 0) / this.#frameTimes.length;
      if (this.#frameTimes.length >= 8 && avg > 24 && this.#quality > 0.35) {
        this.#quality = Math.max(0.35, this.#quality * 0.75);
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
    if (!gl || !this.#width || !this.#height) return;
    this.#ensureRelief();
    const stamp = smooth(this.#stamp);
    // Opening snaps apart with a small overshoot; closing (melting back together) eases.
    const crack = this.#targetCrack > 0 ? snapOut(this.#crack) : smooth(this.#crack);
    const lx = Math.cos(this.#azimuth) * LIGHT_XY;
    const ly = Math.sin(this.#azimuth) * LIGHT_XY;
    gl.render({
      width: this.#width,
      height: this.#height,
      color: this.#colorLinear,
      accent: this.#accentLinear,
      stamp,
      melt: 1 - stamp,
      crack,
      press: this.#press,
      gold: this.#num('gold', 0.45, 0, 1),
      gloss: this.#num('gloss', 0.68, 0, 1),
      light: [lx, ly, Math.sqrt(1 - LIGHT_XY * LIGHT_XY)],
      lobes: this.#harmonics.lobes,
      crackAngles: this.#cracks.angles,
      crackHub: this.#cracks.hub,
      seed: this.#seed(),
    });
    this.#dirty = false;
    this.#frames++;
  }

  #paintFallback(): void {
    if (this.#gl || !this.#width || !this.#height) return;
    const k = Math.min(globalThis.devicePixelRatio || 1, 2);
    this.#canvas.width = Math.max(1, Math.round(this.#width * k));
    this.#canvas.height = Math.max(1, Math.round(this.#height * k));
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = this.#canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    try {
      const cx = this.#width / 2;
      const cy = this.#height / 2;
      const r = Math.min(this.#width, this.#height) * 0.39;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, this.#width, this.#height);
      ctx.fillStyle = this.#colorCss;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.#accentCss;
      ctx.lineWidth = Math.max(2, r * 0.05);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = this.#accentCss;
      ctx.font = `700 ${Math.round(r * 0.75)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.#monogram(), cx, cy + r * 0.04);
      this.#dirty = false;
      this.#frames++;
    } catch {
      /* partial 2D context */
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-wax-seal': WaxSealElement;
  }
}

/** Registers `<ane-wax-seal>` (or a custom tag name). Safe to call more than once. */
export function defineWaxSeal(tag = 'ane-wax-seal'): void {
  defineElement(tag, WaxSealElement);
}
