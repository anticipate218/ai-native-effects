import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, parseNumber } from '../../core/math';
import { WaxRenderer, type RGB } from './wax-gl';
import {
  buildReliefHeightfield,
  crackGeometry,
  formatMonogram,
  puddleHarmonics,
  WAX_MOTIFS,
  type CrackAngles,
  type PuddleHarmonics,
  type WaxMotif,
} from './wax-relief';

export {
  buildReliefHeightfield,
  crackGeometry,
  formatMonogram,
  puddleHarmonics,
  WAX_MOTIFS,
  type CrackAngles,
  type PuddleHarmonics,
  type WaxMotif,
};

export type WaxState = 'molten' | 'stamped' | 'broken';

const DEFAULTS = {
  color: '#8f1d24',
  accent: '#e4b96b',
} as const;

const DEFAULT_LIGHT: [number, number] = [-0.38, -0.52];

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
}
:host([interactive="false"]) { cursor: default; }
:host([hidden]) { display: none; }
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

/**
 * `<ane-wax-seal>` — a 3D poured sealing-wax emblem rendered in WebGL2.
 * Supports molten, stamped (embossed brass-die relief with metallic rubbing), and broken
 * (3-way brittle fracture) states, plus interactive studio lighting and press feedback.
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
  #reliefData: Uint8Array | null = null;
  #reliefDirty = true;

  #state: WaxState = 'stamped';
  #stamp = 1;
  #targetStamp = 1;
  #crack = 0;
  #targetCrack = 0;

  #lightX = DEFAULT_LIGHT[0];
  #lightY = DEFAULT_LIGHT[1];
  #targetLightX = DEFAULT_LIGHT[0];
  #targetLightY = DEFAULT_LIGHT[1];
  #press = 0;
  #targetPress = 0;
  #pointerDown = false;
  #downPos: [number, number] | null = null;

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

  get stamped(): number {
    return this.#stamp;
  }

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

  /** Resets the seal to a molten wax dome. */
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
        this.#syncLabel();
        break;
      case 'gold':
      case 'gloss':
      case 'duration':
      case 'interactive':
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
      this.#lightX = DEFAULT_LIGHT[0];
      this.#lightY = DEFAULT_LIGHT[1];
      this.#targetLightX = DEFAULT_LIGHT[0];
      this.#targetLightY = DEFAULT_LIGHT[1];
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

  #syncLabel(): void {
    const custom = this.getAttribute('label');
    this.#canvas.setAttribute('aria-label', custom || `Wax seal ${this.#monogram()} (${this.#state})`);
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
    if (next === 'molten') {
      this.#targetStamp = 0;
      this.#targetCrack = 0;
    } else if (next === 'stamped') {
      this.#targetStamp = 1;
      this.#targetCrack = 0;
    } else {
      this.#targetStamp = 1;
      this.#targetCrack = 1;
    }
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
    }
    this.toggleAttribute('data-gl', !!this.#gl);
    this.#width = this.#height = 0;
    this.#quality = this.#baseQuality();
    this.#reliefDirty = true;
    this.#dirty = true;
  }

  #ensureRelief(): void {
    if (!this.#reliefDirty) return;
    this.#reliefData = buildReliefHeightfield(this.#monogram(), this.#motif(), 256);
    if (this.#gl) this.#gl.setRelief(this.#reliefData, 256);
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

  #onMove = (e: PointerEvent): void => {
    if (!this.#interactive() || this.reducedMotion || !this.#width || !this.#height) return;
    const rect = this.getBoundingClientRect();
    const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    this.#targetLightX = clamp(-nx * 0.68, -0.75, 0.75);
    this.#targetLightY = clamp(-ny * 0.68, -0.75, 0.75);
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
      if (Math.hypot(dx, dy) < 12) {
        const next: WaxState = this.#state === 'molten' ? 'stamped' : this.#state === 'stamped' ? 'broken' : 'stamped';
        this.setAttribute('state', next);
        this.dispatchEvent(new CustomEvent('ane-wax-seal-change', { detail: { state: next }, bubbles: true, composed: true }));
      }
    }
    this.#downPos = null;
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
    this.#targetLightX = DEFAULT_LIGHT[0];
    this.#targetLightY = DEFAULT_LIGHT[1];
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
        if (Math.abs(diff) <= step * 1.15 || Math.abs(diff) < 1e-4) {
          this.#stamp = this.#targetStamp;
        } else {
          this.#stamp += Math.sign(diff) * step;
        }
        moving = true;
      }

      if (this.#crack !== this.#targetCrack) {
        const diff = this.#targetCrack - this.#crack;
        const crackStep = step * 1.35;
        if (Math.abs(diff) <= crackStep * 1.15 || Math.abs(diff) < 1e-4) {
          this.#crack = this.#targetCrack;
        } else {
          this.#crack += Math.sign(diff) * crackStep;
        }
        moving = true;
      }

      const k = 1 - Math.exp(-realMs * 0.014);
      const approach = (cur: number, target: number): [number, boolean] => {
        const d = target - cur;
        if (Math.abs(d) < 5e-4) return [target, cur !== target];
        return [cur + d * k, true];
      };

      let ch = false;
      [this.#lightX, ch] = approach(this.#lightX, this.#targetLightX);
      moving ||= ch;
      [this.#lightY, ch] = approach(this.#lightY, this.#targetLightY);
      moving ||= ch;
      [this.#press, ch] = approach(this.#press, this.#targetPress);
      moving ||= ch;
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
    const lz = Math.sqrt(Math.max(0.18, 1 - this.#lightX * this.#lightX - this.#lightY * this.#lightY));
    gl.render({
      width: this.#width,
      height: this.#height,
      color: this.#colorLinear,
      accent: this.#accentLinear,
      stamp: this.#stamp,
      crack: this.#crack,
      press: this.#press,
      gold: this.#num('gold', 0.45, 0, 1),
      gloss: this.#num('gloss', 0.68, 0, 1),
      light: [this.#lightX, this.#lightY, lz],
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
      const r = Math.min(this.#width, this.#height) * 0.4;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, this.#width, this.#height);
      ctx.fillStyle = this.#colorCss;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.#accentCss;
      ctx.lineWidth = Math.max(2, r * 0.06);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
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
