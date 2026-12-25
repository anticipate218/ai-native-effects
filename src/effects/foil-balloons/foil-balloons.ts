import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, createRandom, parseNumber } from '../../core/math';
import { glyphWidth, parseBalloonText, STROKE } from './balloon-font';
import { CELL, layoutBalloons, textureHeight, type Placed } from './balloon-layout';
import { FoilRenderer, type FoilSprite, type Vec3 } from './foil-gl';
import { balloonSurface, paintGlyph } from './glyph-raster';
import type { BalloonMap } from './inflate';
import { knotGeometry, Ribbon, RIBBON_STRIDE, type Rgb } from './ribbon';

/** Foil tints as linear RGB reflectance. */
export const FOILS: Readonly<Record<string, Vec3>> = {
  gold: [1.0, 0.7, 0.29],
  silver: [0.82, 0.9, 1.0],
  rose: [0.96, 0.57, 0.5],
  champagne: [0.93, 0.79, 0.58],
  sapphire: [0.09, 0.22, 0.78],
  ruby: [0.75, 0.035, 0.07],
  emerald: [0.02, 0.45, 0.22],
  pink: [0.97, 0.32, 0.55],
  onyx: [0.07, 0.075, 0.09],
  holo: [0.9, 0.92, 0.95],
};

export type FoilState = 'inflated' | 'deflated' | 'inflating' | 'deflating';

export interface BalloonInfo {
  char: string;
  /** Centre in CSS px relative to the element. */
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Balloon {
  placed: Placed;
  variant: number;
  map: BalloonMap | null;
  /** Interaction offsets (spring back to 0). */
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  spin: number;
  vspin: number;
  /** Inflation progress 0..1 and seconds still to wait before it moves. */
  progress: number;
  wait: number;
  dent: { u: number; v: number; amp: number; t: number } | null;
  squash: number;
  ribbon: Ribbon | null;
  tint: Vec3;
  holo: number;
}

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  width: var(--ane-size, 100%);
  aspect-ratio: 16 / 9;
  contain: layout style;
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
:host([hidden]) { display: none; }
:host([data-drag]) { cursor: grabbing; }
:host([data-over]) { cursor: grab; }
.art, canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
`;

const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Ease-out with a small overshoot: the film snaps taut. */
const puff = (t: number): number => {
  const c = 1.3;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

const toLinear = (c: number): number => (c / 255) ** 2.2;
const toSrgb = (c: number): number => Math.round(255 * clamp(c, 0, 1) ** (1 / 2.2));

/** Parses a CSS colour into 0..255 sRGB through a canvas. */
function cssRgb(probe: CanvasRenderingContext2D | null, value: string, fallback: Rgb): Rgb {
  if (!probe) return fallback;
  probe.fillStyle = '#000000';
  probe.fillStyle = value;
  const parsed = String(probe.fillStyle);
  if (/^#[0-9a-f]{6}$/i.test(parsed)) {
    return [parseInt(parsed.slice(1, 3), 16), parseInt(parsed.slice(3, 5), 16), parseInt(parsed.slice(5, 7), 16)];
  }
  const m = parsed.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : fallback;
}

/**
 * `<ane-foil-balloons>` — text as inflated foil number and letter balloons on satin ribbons. Each glyph is
 * blown up from its outline (heat-sealed edge, seam puckers, folds) and reflects a photo studio that turns
 * with the pointer. Balloons drift, bump into each other, dent when poked, can be dragged and let go, and
 * inflate or deflate one after another.
 *
 * @attr text - characters to show; `|` or a newline starts a new line (A–Z, 0–9, punctuation, ♥ ★, any other character)
 * @attr color - gold | silver | rose | champagne | sapphire | ruby | emerald | pink | onyx | holo or any CSS color; a comma list cycles per character
 * @attr ribbon - ribbon color, `match` (default) or `none`
 * @attr ambient - color of the room reflected in the foil
 * @attr inflate - 0 (flat) to 1 (full); when absent the balloons puff up the first time they are seen
 * @attr intro - `false` skips that first puff-up
 * @attr float - drifting amount, 0..2
 * @attr crinkle - wrinkle strength, 0..2
 * @attr shadow - drop shadow strength, 0..1
 * @attr gap - space between characters in glyph units (a glyph is 127 units tall)
 * @attr interactive - `false` disables pointer play
 * @attr label - accessible name (defaults to the text)
 * @attr seed - varies tilt, drift and creases
 * @attr speed - time scale
 * @attr motion - `auto` | `reduce` | `full`
 */
export class FoilBalloonsElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'text',
      'color',
      'ribbon',
      'ambient',
      'inflate',
      'intro',
      'float',
      'crinkle',
      'shadow',
      'gap',
      'interactive',
      'label',
      'seed',
    ];
  }

  #art!: HTMLElement;
  #canvas!: HTMLCanvasElement;
  #ribbonData: Float32Array = new Float32Array(0);
  #probe: CanvasRenderingContext2D | null = null;
  #gl: FoilRenderer | null = null;
  #ro: ResizeObserver | null = null;

  #width = 0;
  #height = 0;
  #quality = 1;
  #frames = 0;
  #dirty = true;
  #started = false;

  #balloons: Balloon[] = [];
  #target = 1;
  #reported: FoilState | null = null;

  #ambient: Vec3 = [0.02, 0.012, 0.035];
  #ribbonColor: Rgb | 'match' | null = 'match';

  #light: [number, number] = [0, 0];
  #lightTarget: [number, number] = [0, 0];
  #pointer: { x: number; y: number; t: number } | null = null;
  #drag: { index: number; dx: number; dy: number; x0: number; y0: number; moved: boolean; id: number; u: number; v: number } | null = null;

  #lastReal = 0;
  #frameTimes: number[] = [];

  get webgl(): boolean {
    return this.#gl !== null;
  }

  get frames(): number {
    return this.#frames;
  }

  /** Balloon positions, for custom overlays (and tests). */
  get balloons(): BalloonInfo[] {
    return this.#balloons.map((b) => {
      const [x, y] = this.#center(b);
      return { char: b.placed.key, x, y, width: (glyphWidth(b.placed.key) + STROKE) * b.placed.unit, height: (100 + STROKE) * b.placed.unit };
    });
  }

  /** Mean inflation, 0 (flat) to 1 (full). */
  get inflation(): number {
    if (!this.#balloons.length) return this.#target;
    return this.#balloons.reduce((sum, b) => sum + b.progress, 0) / this.#balloons.length;
  }

  get state(): FoilState {
    const done = this.#balloons.every((b) => b.progress === this.#target);
    if (done) return this.#target >= 0.5 ? 'inflated' : 'deflated';
    return this.#target >= 0.5 ? 'inflating' : 'deflating';
  }

  /** Puffs the balloons up one after another. */
  inflate(): void {
    this.setAttribute('inflate', '1');
  }

  /** Lets the air out one after another. */
  deflate(): void {
    this.setAttribute('inflate', '0');
  }

  toggle(): void {
    if (this.#target >= 0.5) this.deflate();
    else this.inflate();
  }

  /** Dents a balloon at texture point (u, v) and knocks it away. */
  poke(index = Math.floor(Math.random() * this.#balloons.length), u = 0.5, v = 0.45, strength = 1): void {
    const b = this.#balloons[index];
    if (!b) return;
    if (!this.reducedMotion) {
      b.dent = { u, v, amp: 1.5 * strength, t: 0 };
      b.squash = 0;
      const du = 0.5 - u;
      const dv = 0.5 - v;
      const d = Math.hypot(du, dv) || 1;
      const push = 130 * strength * (b.placed.hh / 100);
      b.vx += (du / d) * push;
      b.vy += (d < 0.05 ? -push : (dv / d) * push);
      b.vspin += (u - 0.5) * (v - 0.5) * 6 * strength + (du > 0 ? -0.5 : 0.5) * strength;
    }
    this.#dirty = true;
    this.dispatchEvent(new CustomEvent('ane-foil-balloons-poke', { detail: { index, char: b.placed.key }, bubbles: true, composed: true }));
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><div class="art" role="img"><canvas class="foil" aria-hidden="true"></canvas></div>`;
    this.#art = root.querySelector('.art')!;
    this.#canvas = root.querySelector('.foil')!;
    try {
      this.#probe = document.createElement('canvas').getContext('2d');
    } catch {
      this.#probe = null;
    }
    this.#syncColors();
    this.#syncLabel();
    this.#syncBalloons();

    this.addEventListener('pointerdown', this.#onDown);
    this.addEventListener('pointermove', this.#onMove);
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
    this.#drag = null;
    this.#pointer = null;
    if (this.#gl) {
      this.#gl.dispose();
      this.#gl = null;
      this.#freshCanvas();
    }
    this.#width = this.#height = 0;
  }

  protected override attributeChanged(name: string): void {
    this.#dirty = true;
    switch (name) {
      case 'text':
        this.#syncLabel();
        this.#syncBalloons();
        this.#layout();
        break;
      case 'color':
      case 'ambient':
        this.#syncColors();
        break;
      case 'ribbon': {
        const had = this.#ribbonColor !== null;
        this.#syncColors();
        // Without ribbons the balloons get the room below them.
        if (had !== (this.#ribbonColor !== null)) this.#layout();
        break;
      }
      case 'label':
        this.#syncLabel();
        break;
      case 'inflate':
        this.#setTarget(this.#inflateAttr(), this.reducedMotion);
        break;
      case 'gap':
      case 'seed':
        this.#layout();
        break;
    }
    if (this.#width && this.#gl) this.#render();
  }

  protected override motionChanged(reduced: boolean): void {
    if (!reduced) return;
    for (const b of this.#balloons) {
      b.ox = b.oy = b.vx = b.vy = b.spin = b.vspin = 0;
      b.progress = this.#target;
      b.wait = 0;
      b.dent = null;
      b.squash = 1;
      if (b.ribbon) this.#resetRibbon(b);
    }
    this.#light = [0, 0];
    this.#lightTarget = [0, 0];
    this.#drag = null;
    this.toggleAttribute('data-drag', false);
    this.#dirty = true;
  }

  #num(name: string, fallback: number, min: number, max: number): number {
    return parseNumber(this.getAttribute(name), fallback, min, max);
  }

  #interactive(): boolean {
    return this.getAttribute('interactive') !== 'false';
  }

  #text(): string {
    return this.getAttribute('text') ?? '2027';
  }

  #seed(): number {
    return Math.round(this.#num('seed', 3, 0, 9999));
  }

  #inflateAttr(): number {
    return this.#num('inflate', 1, 0, 1);
  }

  #syncLabel(): void {
    if (!this.#art) return;
    this.#art.setAttribute('aria-label', this.getAttribute('label') || `${this.#text().replace(/\s*[|\n]\s*/g, ' ')} in foil balloons`);
  }

  #syncColors(): void {
    const ambient = cssRgb(this.#probe, this.getAttribute('ambient') || '#2b1d45', [43, 29, 69]);
    this.#ambient = [toLinear(ambient[0]), toLinear(ambient[1]), toLinear(ambient[2])];
    const ribbon = (this.getAttribute('ribbon') ?? 'match').trim();
    this.#ribbonColor = ribbon === 'none' ? null : ribbon === '' || ribbon === 'match' ? 'match' : cssRgb(this.#probe, ribbon, [236, 214, 160]);
    this.#balloons.forEach((b, i) => Object.assign(b, this.#foil(i)));
  }

  #foil(index: number): { tint: Vec3; holo: number } {
    const list = (this.getAttribute('color') || 'gold')
      .split(/,(?![^(]*\))/)
      .map((c) => c.trim())
      .filter(Boolean);
    const name = list[index % Math.max(1, list.length)] ?? 'gold';
    const preset = FOILS[name.toLowerCase()];
    if (preset) return { tint: preset, holo: name.toLowerCase() === 'holo' ? 0.85 : 0 };
    const rgb = cssRgb(this.#probe, name, [232, 182, 76]);
    return { tint: [toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2])], holo: 0 };
  }

  /** Rebuilds the balloon list; characters that stay in place keep their air and motion. */
  #syncBalloons(): void {
    const keys = parseBalloonText(this.#text())
      .flat()
      .filter((key) => key !== ' ');
    const seen = new Map<string, number>();
    const previous = this.#balloons;
    const rendered = this.#started;
    this.#balloons = keys.map((key, i) => {
      const variant = seen.get(key) ?? 0;
      seen.set(key, variant + 1);
      const old = previous[i];
      if (old && old.placed.key === key && old.variant === variant) return old;
      if (rendered) this.#reported = null;
      const fresh: Balloon = {
        placed: { key, line: 0, x: 0, y: 0, hw: 0, hh: 0, unit: 0, roll: 0, rand: [0.5, 0.5, 0.5, 0.5] },
        variant,
        map: null,
        ox: 0,
        oy: 0,
        vx: 0,
        vy: 0,
        spin: 0,
        vspin: 0,
        // A changed character in a balloon that was already showing puffs up again.
        progress: rendered && !this.reducedMotion ? 0 : this.#target,
        wait: rendered ? 0.05 : 0,
        dent: null,
        squash: 1,
        ribbon: null,
        ...this.#foil(i),
      };
      return fresh;
    });
  }

  #initRenderer(): void {
    this.#gl = FoilRenderer.create(this.#canvas);
    if (!this.#gl) this.#freshCanvas();
    this.toggleAttribute('data-gl', !!this.#gl);
    this.#quality = this.#gl?.software ? 0.66 : 1;
    this.#width = this.#height = 0;
    this.#dirty = true;
  }

  /** A canvas that held a WebGL context cannot be reused (or painted in 2D). */
  #freshCanvas(): void {
    const fresh = this.#canvas.cloneNode(false) as HTMLCanvasElement;
    this.#canvas.replaceWith(fresh);
    this.#canvas = fresh;
  }

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const resized = Math.abs(rect.width - this.#width) > 0.5 || Math.abs(rect.height - this.#height) > 0.5;
    this.#width = rect.width;
    this.#height = rect.height;
    if (!resized) return;
    if (!this.#started) this.#start();
    this.#layout();
    this.#resizeCanvases();
    this.#dirty = true;
    this.#render();
  }

  /** First time on screen: decide whether to puff up from flat. */
  #start(): void {
    this.#started = true;
    const intro = !this.hasAttribute('inflate') && this.getAttribute('intro') !== 'false' && !this.reducedMotion;
    this.#target = this.#inflateAttr();
    this.#balloons.forEach((b, i) => {
      b.progress = intro ? 0 : this.#target;
      b.wait = intro ? 0.25 + i * 0.18 : 0;
    });
    if (!intro) this.#reported = this.state;
  }

  #resizeCanvases(): void {
    let scale = Math.min(globalThis.devicePixelRatio || 1, 1.5) * this.#quality;
    const area = this.#width * this.#height;
    if (area * scale * scale > 2_200_000) scale = Math.sqrt(2_200_000 / area);
    this.#canvas.width = Math.max(1, Math.round(this.#width * scale));
    this.#canvas.height = Math.max(1, Math.round(this.#height * scale));
  }

  #layout(): void {
    if (!this.#width || !this.#height) return;
    const placed = layoutBalloons(parseBalloonText(this.#text()), this.#width, this.#height, {
      gap: this.#num('gap', 5, -20, 60),
      tail: this.#ribbonColor === null ? 0.06 : 0.25,
      seed: this.#seed(),
    });
    const rnd = createRandom(this.#seed() * 31 + 5);
    this.#balloons.forEach((b, i) => {
      const p = placed[i];
      if (!p) return;
      b.placed = p;
      b.ox = b.oy = b.vx = b.vy = b.spin = b.vspin = 0;
      const texH = textureHeight(p.hh * 2, Math.min(globalThis.devicePixelRatio || 1, 1.5) * (this.#gl?.software ? 0.66 : 1));
      b.map = this.#gl ? balloonSurface(p.key, texH, this.#seed(), b.variant) : null;
      const key = this.#glyphKey(b);
      if (b.map && !this.#gl!.has(key)) this.#gl!.setGlyph(key, b.map);
      const [ax, ay] = this.#anchor(b, this.elapsed / 1000);
      const length = clamp(this.#height - ay - 4, 24, this.#height * 0.34) * (0.86 + rnd() * 0.14);
      b.ribbon = new Ribbon(length, rnd() * Math.PI * 2, Math.min(p.hh * 0.16, 20));
      b.ribbon.reset(ax, ay);
    });
    this.#gl?.keep(new Set(this.#balloons.map((b) => this.#glyphKey(b))));
    // Building surfaces stalls a frame or two; do not let that count against the frame rate.
    this.#lastReal = 0;
    this.#frameTimes = [];
  }

  #glyphKey(b: Balloon): string {
    return `${b.placed.key}|${b.map?.height ?? 0}|${this.#seed()}|${b.variant}`;
  }

  /** How full a balloon looks: height of the film (overshoots a little), and how crumpled. */
  #air(b: Balloon): { height: number; crumple: number; wrinkle: number; full: number } {
    const p = b.progress;
    const full = smooth(p);
    const height = this.#target >= 0.5 && p < 1 ? Math.max(0, puff(p)) : full;
    return { height: 0.05 + 0.95 * height, crumple: (1 - full) ** 1.4, wrinkle: 1 + 0.25 * (1 - full), full };
  }

  /** A balloon swells very slightly as it fills. */
  #grow(height: number): number {
    return 0.965 + 0.035 * height;
  }

  /** Floating pose at time t (seconds): periodic over 10 s so recordings loop. */
  #pose(b: Balloon, t: number): { x: number; y: number; roll: number; yaw: number; pitch: number } {
    const { rand, hh, roll } = b.placed;
    const air = smooth(b.progress);
    const amount = this.reducedMotion ? 0 : this.#num('float', 1, 0, 2) * air;
    const w = (Math.PI * 2) / 10;
    const unit = hh / 100;
    const sag = (1 - air) * hh * 0.12;
    return {
      x: Math.sin(w * t + rand[2] * 6.28) * 3.2 * unit * amount,
      y: Math.sin(2 * w * t + rand[3] * 6.28) * 5 * unit * amount + sag,
      roll: roll * (1 + (1 - air) * 2.6) + Math.sin(w * t + rand[1] * 6.28) * 0.035 * amount,
      yaw: Math.sin(w * t + rand[0] * 6.28) * 0.26 * amount,
      pitch: Math.sin(2 * w * t + rand[2] * 3.1) * 0.08 * amount,
    };
  }

  #center(b: Balloon): [number, number] {
    const pose = this.#pose(b, this.elapsed / 1000);
    return [b.placed.x + pose.x + b.ox, b.placed.y + pose.y + b.oy];
  }

  /** Where the ribbon ties on, in element pixels. */
  #anchor(b: Balloon, t: number): [number, number] {
    const pose = this.#pose(b, t);
    const [u, v] = b.map?.anchor ?? [0.5, 1 - 6 / CELL];
    const grow = this.#grow(this.#air(b).height);
    const lx = (u * 2 - 1) * b.placed.hw * grow * Math.cos(pose.yaw);
    const ly = (v * 2 - 1) * b.placed.hh * grow;
    const roll = pose.roll + b.spin;
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    return [b.placed.x + pose.x + b.ox + c * lx - s * ly, b.placed.y + pose.y + b.oy + s * lx + c * ly - 2];
  }

  #resetRibbon(b: Balloon): void {
    const [ax, ay] = this.#anchor(b, this.elapsed / 1000);
    b.ribbon?.reset(ax, ay);
  }

  /** Texture coordinates of an element point on a balloon, and whether it hits the film. */
  #local(b: Balloon, x: number, y: number): { u: number; v: number; hit: boolean } {
    const pose = this.#pose(b, this.elapsed / 1000);
    const [cx, cy] = this.#center(b);
    const roll = pose.roll + b.spin;
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const dx = x - cx;
    const dy = y - cy;
    const u = (c * dx + s * dy) / (b.placed.hw * Math.cos(pose.yaw)) / 2 + 0.5;
    const v = (-s * dx + c * dy) / b.placed.hh / 2 + 0.5;
    let hit = u > 0 && u < 1 && v > 0 && v < 1;
    const map = b.map?.hit;
    if (hit && map) {
      // A few texels of slack around thin strokes.
      const tx = Math.floor(u * map.width);
      const ty = Math.floor(v * map.height);
      hit = false;
      for (let j = -2; j <= 2 && !hit; j++) {
        for (let i = -2; i <= 2 && !hit; i++) {
          const a = tx + i;
          const bb = ty + j;
          if (a >= 0 && bb >= 0 && a < map.width && bb < map.height && map.data[bb * map.width + a]! > 110) hit = true;
        }
      }
    }
    return { u, v, hit };
  }

  #pick(x: number, y: number): { index: number; u: number; v: number } | null {
    for (let i = this.#balloons.length - 1; i >= 0; i--) {
      const hit = this.#local(this.#balloons[i]!, x, y);
      if (hit.hit) return { index: i, u: hit.u, v: hit.v };
    }
    return null;
  }

  #point(e: PointerEvent): [number, number] {
    const rect = this.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  #onDown = (e: PointerEvent): void => {
    if (!this.#interactive() || e.button > 0) return;
    const [x, y] = this.#point(e);
    const found = this.#pick(x, y);
    if (!found) return;
    const b = this.#balloons[found.index]!;
    this.#drag = { index: found.index, dx: x - b.ox, dy: y - b.oy, x0: x, y0: y, moved: false, id: e.pointerId, u: found.u, v: found.v };
    try {
      this.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no capturable pointer */
    }
    this.toggleAttribute('data-drag', !this.reducedMotion);
  };

  #onMove = (e: PointerEvent): void => {
    if (!this.#interactive() || !this.#width) return;
    const [x, y] = this.#point(e);
    const now = performance.now();
    const last = this.#pointer;
    this.#pointer = { x, y, t: now };
    const drag = this.#drag;
    if (drag && Math.hypot(x - drag.x0, y - drag.y0) > 7) drag.moved = true;
    if (!drag && e.pointerType === 'mouse') this.toggleAttribute('data-over', this.#pick(x, y) !== null);
    if (this.reducedMotion) return;
    this.#lightTarget = [clamp(x / this.#width - 0.5, -0.5, 0.5) * 1.1, clamp(0.5 - y / this.#height, -0.5, 0.5) * 0.5];
    this.#dirty = true;
    if (!last) return;
    const mx = x - last.x;
    const my = y - last.y;
    if (drag) return;
    for (const b of this.#balloons) {
      b.ribbon?.brush(x, y, mx, my, 26);
      const { u, v, hit } = this.#local(b, x, y);
      if (!hit || b.progress < 0.5) continue;
      // A hand passing over: the balloon gives way along the motion and turns a little.
      b.vx = clamp(b.vx + mx * 2.4 + (0.5 - u) * 12, -260, 260);
      b.vy = clamp(b.vy + my * 2.4 + (0.5 - v) * 12, -260, 260);
      b.vspin = clamp(b.vspin + (mx * (v - 0.5) - my * (u - 0.5)) * 0.03, -2, 2);
    }
  };

  #onUp = (e: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || drag.id !== e.pointerId) return;
    this.#drag = null;
    this.toggleAttribute('data-drag', false);
    if (!drag.moved) this.poke(drag.index, drag.u, drag.v);
    this.#dirty = true;
  };

  #onCancel = (): void => {
    this.#drag = null;
    this.toggleAttribute('data-drag', false);
  };

  #onLeave = (): void => {
    this.#pointer = null;
    this.toggleAttribute('data-over', false);
    this.#lightTarget = [0, 0];
    this.#dirty = true;
  };

  #setTarget(value: number, instant: boolean): void {
    // Asking again for the same amount must not stall balloons that are already on their way.
    if (value === this.#target && !instant) return;
    this.#target = value;
    const inflating = value >= 0.5;
    this.#balloons.forEach((b, i) => {
      const order = inflating ? i : this.#balloons.length - 1 - i;
      b.wait = order * (inflating ? 0.16 : 0.11);
      if (instant) {
        b.progress = value;
        b.wait = 0;
      }
    });
    this.#reported = null;
    if (instant) this.#report();
  }

  #report(): void {
    const state = this.state;
    if (state !== 'inflated' && state !== 'deflated') return;
    if (this.#reported === state) return;
    this.#reported = state;
    this.dispatchEvent(new CustomEvent('ane-foil-balloons-change', { detail: { state }, bubbles: true, composed: true }));
  }

  /** Advances air, springs, collisions and ribbons. Returns false when nothing moves any more. */
  #simulate(dt: number): boolean {
    let moving = false;
    const t = this.elapsed / 1000;
    for (const b of this.#balloons) {
      if (b.progress !== this.#target) {
        moving = true;
        if (b.wait > 0) b.wait -= dt;
        else {
          const step = dt / (this.#target >= 0.5 ? 1.15 : 0.9);
          const d = this.#target - b.progress;
          b.progress = Math.abs(d) <= step ? this.#target : b.progress + Math.sign(d) * step;
          if (b.progress === this.#target) this.#report();
        }
      }
      if (b.dent) {
        b.dent.t += dt;
        moving = true;
        if (b.dent.t > 1.4) b.dent = null;
      }
      if (b.squash < 1) {
        b.squash = Math.min(1, b.squash + dt);
        moving = true;
      }
    }

    // Springs, in small steps: stiffness ~1 Hz, lightly damped so they bob back.
    const substeps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      for (let i = 0; i < this.#balloons.length; i++) {
        const b = this.#balloons[i]!;
        if (this.#drag?.index === i && this.#drag.moved && this.#pointer) {
          const limit = b.placed.hh * 0.9;
          let tx = this.#pointer.x - this.#drag.dx;
          let ty = this.#pointer.y - this.#drag.dy;
          const d = Math.hypot(tx, ty);
          if (d > 0) {
            const soft = limit * Math.tanh(d / limit);
            tx *= soft / d;
            ty *= soft / d;
          }
          [tx, ty] = this.#within(b, tx, ty);
          const k = 1 - Math.exp(-h * 18);
          b.vx = ((tx - b.ox) * k) / h;
          b.vy = ((ty - b.oy) * k) / h;
          b.ox += (tx - b.ox) * k;
          b.oy += (ty - b.oy) * k;
          b.vspin += (-b.vx * 0.00002 - b.spin * 0.02) * h * 60;
          continue;
        }
        // An emptying bag stops bouncing.
        const slack = 6 * (1 - smooth(b.progress));
        b.vx += (-46 * b.ox - (2.6 + slack) * b.vx) * h;
        b.vy += (-46 * b.oy - (2.6 + slack) * b.vy) * h;
        b.ox += b.vx * h;
        b.oy += b.vy * h;
        const [ox, oy] = this.#within(b, b.ox, b.oy);
        if (ox !== b.ox) b.vx *= -0.35;
        if (oy !== b.oy) b.vy *= -0.35;
        b.ox = ox;
        b.oy = oy;
        b.vspin += (-30 * b.spin - (2.2 + slack) * b.vspin) * h;
        b.spin += b.vspin * h;
      }
      this.#collide(h);
    }
    for (const b of this.#balloons) {
      const energy = Math.abs(b.ox) + Math.abs(b.oy) + Math.abs(b.vx) * 0.1 + Math.abs(b.vy) * 0.1 + Math.abs(b.spin) * 60 + Math.abs(b.vspin) * 6;
      if (energy < 0.15 && this.#drag === null) b.ox = b.oy = b.vx = b.vy = b.spin = b.vspin = 0;
      else moving = true;
      if (b.ribbon && this.#ribbonColor !== null) {
        const [ax, ay] = this.#anchor(b, t);
        b.ribbon.step(ax, ay, dt, 0.88 + 0.06 * smooth(b.progress));
        if (b.ribbon.speed() > 0.02) moving = true;
      }
    }
    return moving;
  }

  /** Keeps a spring offset inside the frame: past it the canvas would slice the balloon off. */
  #within(b: Balloon, ox: number, oy: number): [number, number] {
    const { x, y, hw, hh } = b.placed;
    return [clamp(ox, Math.min(0, hw - x), Math.max(0, this.#width - hw - x)), clamp(oy, Math.min(0, hh - y), Math.max(0, this.#height - hh - y))];
  }

  /** Neighbouring balloons nudge each other apart when pushed together. */
  #collide(h: number): void {
    for (let i = 0; i < this.#balloons.length; i++) {
      const a = this.#balloons[i]!;
      if (a.progress < 0.5) continue;
      for (let j = i + 1; j < this.#balloons.length; j++) {
        const b = this.#balloons[j]!;
        if (b.progress < 0.5 || a.placed.line !== b.placed.line) continue;
        const dx = b.placed.x + b.ox - (a.placed.x + a.ox);
        const dy = b.placed.y + b.oy - (a.placed.y + a.oy);
        const min = ((glyphWidth(a.placed.key) + glyphWidth(b.placed.key)) / 2 + STROKE) * a.placed.unit * 0.96;
        const rest = Math.abs(b.placed.x - a.placed.x);
        const d = Math.hypot(dx, dy);
        const overlap = Math.min(min, rest) - d;
        if (overlap <= 0 || d === 0) continue;
        const push = overlap * 160 * h;
        const nx = dx / d;
        const ny = dy / d;
        a.vx -= nx * push;
        a.vy -= ny * push;
        b.vx += nx * push;
        b.vy += ny * push;
      }
    }
  }

  protected tick(deltaMs: number): void {
    if (!this.#width || !this.#height) return;
    const dt = deltaMs / 1000;
    let moving = false;
    if (this.reducedMotion) {
      for (const b of this.#balloons) {
        if (b.progress !== this.#target) {
          b.progress = this.#target;
          b.wait = 0;
          moving = true;
        }
      }
      if (moving) this.#report();
    } else if (dt > 0) {
      moving = this.#simulate(dt);
      const k = 1 - Math.exp(-dt * 6);
      for (const i of [0, 1] as const) {
        const d = this.#lightTarget[i] - this.#light[i];
        if (d === 0) continue;
        this.#light[i] = Math.abs(d) < 1e-3 ? this.#lightTarget[i] : this.#light[i] + d * k;
        moving = true;
      }
      // Floating never stops while there is air in the balloons.
      if (this.#num('float', 1, 0, 2) > 0 && this.#balloons.some((b) => b.progress > 0)) moving = true;
    }
    if (!moving && !this.#dirty) {
      this.#lastReal = 0;
      return;
    }
    if (this.#gl) this.#adapt(performance.now());
    this.#render();
  }

  /** Lowers the render resolution when most recent frames are slow (single stalls do not count). */
  #adapt(now: number): void {
    if (this.#lastReal && now - this.#lastReal <= 250) {
      this.#frameTimes.push(now - this.#lastReal);
      if (this.#frameTimes.length > 30) this.#frameTimes.shift();
      if (this.#frameTimes.length >= 20 && this.#quality > 0.5) {
        const median = [...this.#frameTimes].sort((a, b) => a - b)[this.#frameTimes.length >> 1]!;
        if (median > 24) {
          this.#quality = Math.max(0.5, this.#quality * 0.8);
          this.#frameTimes = [];
          this.#resizeCanvases();
        }
      }
    } else {
      this.#frameTimes = [];
    }
    this.#lastReal = now;
  }

  #render(): void {
    if (!this.#width || !this.#height) return;
    this.#dirty = false;
    this.#frames++;
    if (!this.#gl) {
      this.#paintFallback();
      return;
    }
    const t = this.elapsed / 1000;
    const crinkle = this.#num('crinkle', 1, 0, 2);
    const sprites: FoilSprite[] = this.#balloons.map((b) => {
      const pose = this.#pose(b, t);
      const air = this.#air(b);
      const s = b.squash < 1 ? 0.06 * Math.exp(-b.squash * 5) * Math.sin(b.squash * Math.PI * 8) : 0;
      const grow = this.#grow(air.height);
      const dent = b.dent;
      const depth = dent ? dent.amp * Math.exp(-dent.t * 3) * Math.cos(dent.t * Math.PI * 4.4) : 0;
      return {
        key: this.#glyphKey(b),
        cx: b.placed.x + pose.x + b.ox,
        cy: b.placed.y + pose.y + b.oy,
        hw: b.placed.hw,
        hh: b.placed.hh,
        roll: pose.roll + b.spin,
        yaw: pose.yaw + clamp(b.vx * 0.0014, -0.35, 0.35),
        pitch: pose.pitch + clamp(-b.vy * 0.001, -0.25, 0.25),
        squashX: grow * (1 + s),
        squashY: grow * (1 - s),
        inflate: air.height,
        wrinkle: crinkle * air.wrinkle,
        crumple: air.crumple * (0.35 + 0.65 * Math.min(1, crinkle)),
        dent: dent ? [dent.u, dent.v, depth, 0.085] : [0, 0, 0, 0],
        tint: b.tint,
        holo: b.holo,
      };
    });
    const unit = this.#balloons[0]?.placed.unit ?? 1;
    this.#gl.render({
      width: this.#width,
      height: this.#height,
      sprites,
      light: this.#light,
      ambient: this.#ambient,
      shadow: [9 * unit, 13 * unit, this.#num('shadow', 0.3, 0, 1)],
      phase: t * 0.1,
      ribbons: this.#ribbonGeometry(),
    });
  }

  #ribbonRgb(b: Balloon): Rgb {
    if (this.#ribbonColor !== null && this.#ribbonColor !== 'match') return this.#ribbonColor;
    return [toSrgb(b.tint[0] * 0.9 + 0.04), toSrgb(b.tint[1] * 0.9 + 0.04), toSrgb(b.tint[2] * 0.9 + 0.04)];
  }

  /** One strip per ribbon and one for the little foil neck it is tied around. */
  #ribbonGeometry(): { data: Float32Array; strips: [number, number][] } {
    const strips: [number, number][] = [];
    if (this.#ribbonColor === null) return { data: this.#ribbonData, strips };
    const needed = this.#balloons.reduce((sum, b) => sum + (b.ribbon ? b.ribbon.points * 2 + 4 : 0), 0) * RIBBON_STRIDE;
    if (this.#ribbonData.length < needed) this.#ribbonData = new Float32Array(needed);
    const t = this.elapsed / 1000;
    let at = 0;
    for (const b of this.#balloons) {
      if (!b.ribbon) continue;
      const color = this.#ribbonRgb(b);
      const count = b.ribbon.geometry(this.#ribbonData, at, color, Math.max(2.5, b.placed.unit * 4.2));
      strips.push([at, count]);
      at += count;
      const [ax, ay] = this.#anchor(b, t);
      const knot = knotGeometry(this.#ribbonData, at, ax, ay, b.placed.unit * 4.2, color);
      strips.push([at, knot]);
      at += knot;
    }
    return { data: this.#ribbonData, strips };
  }

  /** Without WebGL: flat foil-coloured glyphs with a soft sheen. */
  #paintFallback(): void {
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = this.#canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    try {
      const k = this.#canvas.width / this.#width;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, this.#width, this.#height);
      for (const b of this.#balloons) {
        if (!b.ribbon || this.#ribbonColor === null) continue;
        const color = this.#ribbonRgb(b);
        ctx.strokeStyle = `rgb(${color[0]} ${color[1]} ${color[2]})`;
        ctx.lineWidth = Math.max(1.5, b.placed.unit * 2.4);
        ctx.beginPath();
        for (let i = 0; i < b.ribbon.points; i++) ctx.lineTo(b.ribbon.x[i]!, b.ribbon.y[i]!);
        ctx.stroke();
      }
      for (const b of this.#balloons) {
        const { unit, key } = b.placed;
        const [cx, cy] = this.#center(b);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(b.placed.roll);
        ctx.scale(unit, unit);
        const w = glyphWidth(key);
        const g = ctx.createLinearGradient(-w / 2, -64, w / 2, 64);
        const c = (f: number): string => `rgb(${toSrgb(b.tint[0] * f)} ${toSrgb(b.tint[1] * f)} ${toSrgb(b.tint[2] * f)})`;
        g.addColorStop(0, c(0.95));
        g.addColorStop(0.3, '#fff8e8');
        g.addColorStop(0.5, c(0.55));
        g.addColorStop(0.75, c(1));
        g.addColorStop(1, c(0.4));
        ctx.translate(-w / 2, -50);
        paintGlyph(ctx, key, g);
        ctx.restore();
      }
    } catch {
      /* partial 2D context */
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-foil-balloons': FoilBalloonsElement;
  }
}

/** Registers `<ane-foil-balloons>` (or a custom tag name). Safe to call more than once. */
export function defineFoilBalloons(tag = 'ane-foil-balloons'): void {
  defineElement(tag, FoilBalloonsElement);
}
