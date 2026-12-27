import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, parseNumber } from '../../core/math';
import { paintDiorama, parseColor, rgba, type Diorama, type Rgb, type SceneName } from './diorama';
import { GLASS_MARGIN, GlobeRenderer } from './globe-gl';
import { BASE_HEIGHT, BASE_WIDTH, paintPedestal, WOODS, type BaseName } from './pedestal';
import { FLAKE_STRIDE, SnowField } from './snow-model';

const SCENES: Readonly<Record<SceneName, string>> = {
  cabin: 'a snowy cabin',
  tree: 'a decorated tree',
  pines: 'a pine forest',
  none: 'a winter night',
};

const GOLD: Rgb = [255, 206, 108];

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  width: var(--ane-size, 360px);
  max-width: 100%;
  aspect-ratio: 5 / 6;
  contain: layout style;
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
:host([hidden]) { display: none; }
.shadow {
  position: absolute;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(3, 5, 12, 0.7), rgba(3, 5, 12, 0.34) 58%, rgba(3, 5, 12, 0));
  pointer-events: none;
}
.object { position: absolute; touch-action: none; cursor: grab; outline: none; border-radius: 48% 48% 14px 14px; }
:host([data-drag]) .object { cursor: grabbing; }
:host([interactive='false']) .object { cursor: auto; touch-action: auto; }
.object:focus-visible { box-shadow: 0 0 0 2px var(--ane-focus, #9ad4ff); }
canvas { position: absolute; display: block; pointer-events: none; }
`;

interface Drag {
  id: number;
  px: number;
  py: number;
  ox: number;
  oy: number;
  tx: number;
  ty: number;
  moved: boolean;
}

/**
 * `<ane-snow-globe>` — a glass snow globe on a wooden base. Pick it up and shake it: snow lifts off the
 * roofs and the ground, swirls in the water and settles back over a few seconds, collecting on whatever
 * stands inside (a cabin, a tree, pines, golden characters or your own picture).
 *
 * @attr scene - `cabin` (default) | `tree` | `pines` | `none`
 * @attr figure - big golden characters inside the globe instead of the centrepiece, e.g. `2027`
 * @attr src - a picture inside the globe instead (same origin or CORS-enabled)
 * @attr plate - text engraved on the brass plate (empty for no plate)
 * @attr base - `walnut` (default) | `oak` | `ivory` | `onyx`
 * @attr flakes - number of flakes, 0-3000, default 900
 * @attr glitter - share of gold glitter, 0-1, default 0.07
 * @attr ambient - snow that keeps drifting when everything has settled, 0-1, default 0.6
 * @attr settle - seconds to settle after a shake, 2-30, default 7
 * @attr snow - flake color (also `--ane-snow`)
 * @attr sky - color of the evening inside (also `--ane-sky`)
 * @attr glow - color of the windows and lamp (also `--ane-glow`)
 * @attr intro - `false` skips the little shake the first time it is seen
 * @attr interactive - `false` turns off dragging, clicking and the button role
 * @attr label - accessible name
 * @attr seed - varies where trees' snow and flakes land
 * @attr size - CSS length, width of the element (height is 6/5 of it)
 * @attr speed - time scale
 * @attr motion - `auto` | `reduce` | `full`
 * @fires ane-snow-globe-shake - the globe was shaken (`detail.strength`)
 * @fires ane-snow-globe-settle - every flake is back at rest
 */
export class SnowGlobeElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'scene',
      'figure',
      'src',
      'plate',
      'base',
      'flakes',
      'glitter',
      'ambient',
      'settle',
      'snow',
      'sky',
      'glow',
      'intro',
      'interactive',
      'label',
      'seed',
    ];
  }

  #object!: HTMLElement;
  #shadow!: HTMLElement;
  #glass!: HTMLCanvasElement;
  #baseCanvas!: HTMLCanvasElement;
  #probe: CanvasRenderingContext2D | null = null;
  #gl: GlobeRenderer | null = null;
  #flat: CanvasRenderingContext2D | null = null;
  #ro: ResizeObserver | null = null;

  #width = 0;
  #height = 0;
  #radius = 0;
  #texture = 0;
  #quality = 1;
  #frames = 0;
  #dirty = true;
  #stale = { scene: true, field: true, base: true };
  #queued = false;

  #diorama: Diorama | null = null;
  #field: SnowField | null = null;
  #flakeData = new Float32Array(0);
  #snow: Rgb = [255, 255, 255];
  #image: HTMLImageElement | null = null;
  #imageSrc: string | null = null;

  /** Where the globe is relative to its place on the table, in px (y is negative when lifted). */
  #ox = 0;
  #oy = 0;
  #vx = 0;
  #vy = 0;
  #tilt = 0;
  #vtilt = 0;
  #drag: Drag | null = null;
  /** Hand positions reported since the last frame; a slow device gets several per frame. */
  #path: Array<[number, number]> = [];

  #intro = -1;
  #introDone = false;
  #shaking = false;
  #unsettled = false;
  #lastReal = 0;
  #frameTimes: number[] = [];

  get webgl(): boolean {
    return this.#gl !== null;
  }

  /** Frames drawn so far. */
  get frames(): number {
    return this.#frames;
  }

  /** Turbulence left in the water. */
  get energy(): number {
    this.#flush();
    return this.#field?.energy ?? 0;
  }

  /** Every flake that rests is back in its place. */
  get settled(): boolean {
    this.#flush();
    return this.#field?.settled ?? true;
  }

  /** Flakes currently in the water. */
  get airborne(): number {
    this.#flush();
    return this.#field?.airborne ?? 0;
  }

  /** How far the globe is from its place on the table, in px. */
  get offset(): { x: number; y: number } {
    return { x: this.#ox, y: this.#oy };
  }

  /** Where the globe sits inside the element, in px (for overlays). */
  get globe(): { x: number; y: number; radius: number } {
    const { cy } = this.#geometry();
    return { x: this.#width / 2 + this.#ox, y: cy + this.#oy, radius: this.#radius };
  }

  get flakeCount(): number {
    this.#flush();
    return this.#field?.count ?? 0;
  }

  /** Shakes the globe where it stands. */
  shake(strength = 1): void {
    this.#flush();
    const field = this.#field;
    if (!field) return;
    const s = clamp(Number.isFinite(strength) ? strength : 1, 0, 1.5);
    if (s === 0) return;
    this.#introDone = true;
    if (this.reducedMotion) {
      field.scatter();
    } else {
      field.shake(s);
      this.#vtilt += (this.#vtilt >= 0 ? -1 : 1) * 1.4 * s;
      this.#shaking = true;
      this.#unsettled = true;
    }
    this.#dirty = true;
    if (this.reducedMotion) this.#render();
    this.#emit('shake', { strength: s });
  }

  /** Puts all the snow back at once. */
  calm(): void {
    this.#flush();
    this.#field?.calm();
    this.#introDone = true;
    this.#shaking = false;
    this.#unsettled = false;
    this.#dirty = true;
    this.#render();
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><div class="shadow" aria-hidden="true"></div><div class="object"><canvas class="glass" aria-hidden="true"></canvas><canvas class="base" aria-hidden="true"></canvas></div>`;
    this.#object = root.querySelector('.object')!;
    this.#shadow = root.querySelector('.shadow')!;
    this.#glass = root.querySelector('.glass')!;
    this.#baseCanvas = root.querySelector('.base')!;
    try {
      this.#probe = document.createElement('canvas').getContext('2d');
    } catch {
      this.#probe = null;
    }
    this.#syncRole();
    this.#syncColors();
    this.#syncImage();

    this.addEventListener('pointerdown', this.#onDown);
    this.addEventListener('pointermove', this.#onMove);
    this.addEventListener('pointerup', this.#onUp);
    this.addEventListener('pointercancel', this.#onCancel);
    this.#object.addEventListener('keydown', this.#onKey);
    this.#object.addEventListener('click', this.#onClick);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.#gl && !this.#flat) this.#initRenderer();
    if (!this.#ro && typeof ResizeObserver === 'function') {
      this.#ro = new ResizeObserver(() => this.#fit());
      this.#ro.observe(this);
    }
    this.#fit();
    this.#flush();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#ro?.disconnect();
    this.#ro = null;
    this.#release();
    if (this.#gl) {
      this.#gl.dispose();
      this.#gl = null;
      this.#freshCanvas();
    }
    this.#flat = null;
    this.#width = this.#height = 0;
    this.#stale.scene = true;
  }

  protected override attributeChanged(name: string): void {
    switch (name) {
      case 'scene':
      case 'figure':
      case 'src':
        this.#syncImage();
        this.#syncRole();
        this.#stale.scene = this.#stale.field = true;
        // A new little world deserves a swirl.
        if (this.#introDone && !this.reducedMotion) this.#intro = 0.05;
        if (this.#intro >= 0) this.#introDone = false;
        break;
      case 'seed':
        this.#stale.scene = this.#stale.field = true;
        break;
      case 'flakes':
      case 'glitter':
      case 'ambient':
      case 'settle':
        this.#stale.field = true;
        break;
      case 'sky':
      case 'glow':
        this.#stale.scene = true;
        break;
      case 'snow':
        this.#syncColors();
        break;
      case 'plate':
      case 'base':
        this.#stale.base = true;
        this.#syncRole();
        break;
      case 'interactive':
        this.#release();
        this.#syncRole();
        break;
      case 'label':
        this.#syncRole();
        break;
    }
    this.#dirty = true;
    this.#schedule();
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) {
      this.#release();
      this.#ox = this.#oy = this.#vx = this.#vy = this.#tilt = this.#vtilt = 0;
      if (this.#field) {
        this.#field.calm();
        this.#introDone = true;
      }
      this.#shaking = this.#unsettled = false;
    }
    this.#dirty = true;
    this.#render();
  }

  /* -------------------------------------------------------------- settings */

  #num(name: string, fallback: number, min: number, max: number): number {
    return parseNumber(this.getAttribute(name), fallback, min, max);
  }

  #interactive(): boolean {
    return this.getAttribute('interactive') !== 'false';
  }

  #scene(): SceneName {
    const value = this.getAttribute('scene');
    return value && value in SCENES ? (value as SceneName) : 'cabin';
  }

  #figure(): string {
    return [...(this.getAttribute('figure') ?? '').trim()].slice(0, 8).join('');
  }

  #plate(): string {
    return (this.getAttribute('plate') ?? 'Let it snow').trim().slice(0, 40);
  }

  #color(attr: string, property: string, fallback: Rgb): Rgb {
    const value = this.getAttribute(attr) || (this.isConnected ? getComputedStyle(this).getPropertyValue(property).trim() : '');
    return parseColor(this.#probe, value || null, fallback);
  }

  #syncColors(): void {
    this.#snow = this.#color('snow', '--ane-snow', [255, 255, 255]);
  }

  #syncRole(): void {
    if (!this.#object) return;
    const figure = this.#figure();
    const inside = this.getAttribute('src') ? 'your picture' : figure ? `“${figure}”` : SCENES[this.#scene()];
    const plate = this.#plate();
    const name = this.getAttribute('label') || `Snow globe with ${inside}${plate ? `, engraved “${plate}”` : ''}`;
    const object = this.#object;
    if (this.#interactive()) {
      object.setAttribute('role', 'button');
      object.tabIndex = 0;
      object.setAttribute('aria-label', `${name}. Press Enter to shake it.`);
    } else {
      object.setAttribute('role', 'img');
      object.removeAttribute('tabindex');
      object.setAttribute('aria-label', name);
    }
  }

  #syncImage(): void {
    const src = this.getAttribute('src');
    if (src === this.#imageSrc) return;
    this.#imageSrc = src;
    this.#image = null;
    if (!src) return;
    const image = new Image();
    // Without CORS a foreign picture would taint the canvas; let it fail to load instead.
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => {
      if (this.#imageSrc !== src) return;
      this.#image = image;
      this.#stale.scene = this.#stale.field = true;
      this.#dirty = true;
      this.#flush();
      this.#render();
    };
    image.src = src;
  }

  /* -------------------------------------------------------------- building */

  #initRenderer(): void {
    this.#gl = GlobeRenderer.create(this.#glass);
    if (!this.#gl) {
      this.#freshCanvas();
      try {
        this.#flat = this.#glass.getContext('2d');
      } catch {
        this.#flat = null;
      }
    }
    this.toggleAttribute('data-gl', !!this.#gl);
    this.#quality = this.#gl?.software ? 0.66 : 1;
    this.#stale.scene = this.#stale.base = true;
    this.#width = this.#height = 0;
  }

  /** A canvas that held a WebGL context cannot be reused (or painted in 2D). */
  #freshCanvas(): void {
    const fresh = this.#glass.cloneNode(false) as HTMLCanvasElement;
    this.#glass.replaceWith(fresh);
    this.#glass = fresh;
  }

  #geometry(): { side: number; table: number; baseTop: number; cy: number; top: number; baseWidth: number; baseHeight: number } {
    const R = this.#radius;
    const side = R * 2 * GLASS_MARGIN;
    const table = this.#height - R * 0.17;
    const baseWidth = R * BASE_WIDTH;
    const baseHeight = R * BASE_HEIGHT;
    const baseTop = table - baseHeight;
    // The bottom of the sphere sits down inside the collar.
    const cy = baseTop - R * 0.84;
    return { side, table, baseTop, cy, top: cy - side / 2, baseWidth, baseHeight };
  }

  #fit(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (Math.abs(rect.width - this.#width) < 0.5 && Math.abs(rect.height - this.#height) < 0.5) return;
    this.#width = rect.width;
    this.#height = rect.height;
    this.#radius = Math.min(rect.width * 0.345, rect.height * 0.3);
    this.#release();
    this.#ox = this.#oy = this.#vx = this.#vy = 0;
    this.#layout();
    this.#stale.base = true;
    const texture = this.#textureSize();
    if (Math.abs(texture - this.#texture) > this.#texture * 0.15) this.#stale.scene = true;
    this.#flush();
    this.#dirty = true;
    this.#render();
  }

  #textureSize(): number {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2) * (this.#gl?.software ? 0.66 : 1);
    return Math.round(clamp(this.#radius * 2.1 * dpr, 256, 1024));
  }

  #layout(): void {
    const g = this.#geometry();
    const R = this.#radius;
    const place = (el: HTMLElement, left: number, top: number, width: number, height: number): void => {
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
    };
    place(this.#object, (this.#width - g.side) / 2, g.top, g.side, g.table - g.top);
    place(this.#glass, 0, 0, g.side, g.side);
    place(this.#baseCanvas, (g.side - g.baseWidth) / 2, g.baseTop - g.top, g.baseWidth, g.baseHeight);
    this.#object.style.transformOrigin = `50% ${g.cy - g.top + R * 0.6}px`;
    place(this.#shadow, this.#width / 2 - g.baseWidth * 0.66, g.table - R * 0.2, g.baseWidth * 1.32, R * 0.3);
    this.#resizeGlass();
  }

  #resizeGlass(): void {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5) * this.#quality;
    const size = Math.max(1, Math.min(960, Math.round(this.#geometry().side * dpr)));
    this.#glass.width = this.#glass.height = size;
    this.#dirty = true;
  }

  /** Applies pending rebuilds once, however many attributes changed. */
  #schedule(): void {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#flush();
      if (this.#dirty) this.#render();
    });
  }

  #flush(): void {
    if (!this.#width || !this.#object) return;
    const stale = this.#stale;
    if (stale.scene) {
      stale.scene = false;
      this.#texture = this.#textureSize();
      const seed = Math.round(this.#num('seed', 5, 0, 9999));
      this.#diorama = paintDiorama({
        scene: this.#scene(),
        figure: this.getAttribute('src') ? '' : this.#figure(),
        image: this.#image,
        sky: this.#color('sky', '--ane-sky', [35, 68, 122]),
        glow: this.#color('glow', '--ane-glow', [255, 178, 82]),
        seed,
        size: this.#texture,
      });
      this.#gl?.setLayers(this.#diorama.layers);
      this.#dirty = true;
    }
    if (stale.field) {
      stale.field = false;
      const count = Math.round(this.#num('flakes', 900, 0, 3000));
      const previous = this.#field;
      this.#field = new SnowField({
        count,
        glitter: this.#num('glitter', 0.07, 0, 1),
        ambient: this.#num('ambient', 0.6, 0, 1),
        settle: this.#num('settle', 7, 2, 30),
        seed: Math.round(this.#num('seed', 5, 0, 9999)),
        profiles: this.#diorama?.profiles,
      });
      if (previous) {
        this.#field.time = previous.time;
        this.#field.calm();
      }
      this.#flakeData = new Float32Array(count * FLAKE_STRIDE);
      this.#shaking = this.#unsettled = false;
      this.#dirty = true;
    }
    if (stale.base) {
      stale.base = false;
      this.#paintBase();
      this.#dirty = true;
    }
  }

  #paintBase(): void {
    const g = this.#geometry();
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const canvas = this.#baseCanvas;
    canvas.width = Math.max(1, Math.round(g.baseWidth * dpr));
    canvas.height = Math.max(1, Math.round(g.baseHeight * dpr));
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const name = this.getAttribute('base') ?? 'walnut';
    paintPedestal(ctx, this.#radius, (name in WOODS ? name : 'walnut') as BaseName, this.#plate(), Math.round(this.#num('seed', 5, 0, 9999)));
  }

  /* -------------------------------------------------------------- input */

  #point(e: PointerEvent): [number, number] {
    const rect = this.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  #hit(x: number, y: number): boolean {
    const g = this.#geometry();
    const gx = this.#width / 2 + this.#ox;
    if (Math.hypot(x - gx, y - (g.cy + this.#oy)) <= this.#radius * 1.04) return true;
    return Math.abs(x - gx) <= g.baseWidth / 2 && y >= g.baseTop + this.#oy && y <= g.table + this.#oy + 4;
  }

  /** How far the globe may travel: sideways and upwards, without leaving the element. */
  #reach(): { x: number; up: number } {
    const g = this.#geometry();
    return { x: Math.max(0, (this.#width - g.side) / 2), up: Math.max(0, g.top) };
  }

  #onDown = (e: PointerEvent): void => {
    if (!this.#interactive() || e.button > 0 || !this.#width) return;
    const [x, y] = this.#point(e);
    if (!this.#hit(x, y)) return;
    this.#drag = { id: e.pointerId, px: x, py: y, ox: this.#ox, oy: this.#oy, tx: this.#ox, ty: this.#oy, moved: false };
    try {
      this.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no capturable pointer */
    }
    this.toggleAttribute('data-drag', !this.reducedMotion);
  };

  #onMove = (e: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || e.pointerId !== drag.id) return;
    const reach = this.#reach();
    // Browsers merge the moves of one frame into one event; a slow frame must not lose the swings inside it.
    const merged = e.getCoalescedEvents?.() ?? [];
    const rect = this.getBoundingClientRect();
    for (const sample of merged.length ? merged : [e]) {
      const dx = sample.clientX - rect.left - drag.px;
      const dy = sample.clientY - rect.top - drag.py;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      this.#path.push([clamp(drag.ox + dx, -reach.x, reach.x), clamp(drag.oy + dy, -reach.up, 0)]);
    }
    if (this.#path.length > 120) this.#path.splice(0, this.#path.length - 120);
    if (drag.moved) this.#introDone = true;
  };

  #onUp = (e: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || e.pointerId !== drag.id) return;
    this.#release();
    if (!drag.moved) this.shake(0.75);
  };

  #onCancel = (): void => this.#release();

  #release(): void {
    this.#drag = null;
    this.#path = [];
    this.removeAttribute('data-drag');
  }

  #onKey = (e: KeyboardEvent): void => {
    if (!this.#interactive() || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) this.shake(1);
      return;
    }
    const push = e.key === 'ArrowLeft' ? [-1, 0] : e.key === 'ArrowRight' ? [1, 0] : e.key === 'ArrowUp' ? [0, -1] : null;
    if (!push || this.reducedMotion) return;
    e.preventDefault();
    this.#vx += push[0]! * this.#radius * 4;
    this.#vy += push[1]! * this.#radius * 6;
    this.shake(0.3);
  };

  /** Assistive technology activates a button with a click that has no pointer behind it. */
  #onClick = (e: MouseEvent): void => {
    if (this.#interactive() && e.detail === 0) this.shake(1);
  };

  #emit(name: 'shake' | 'settle', detail: Record<string, unknown> = {}): void {
    this.dispatchEvent(new CustomEvent(`ane-snow-globe-${name}`, { detail, bubbles: true, composed: true }));
  }

  /* -------------------------------------------------------------- motion */

  /**
   * Moves the globe (spring to the hand, or back to the table) and the water through one frame. It works in
   * 60 Hz slices and walks through every hand position reported since the last frame, so the same gesture
   * shakes the snow just as hard on a slow device as on a fast one.
   */
  #move(dt: number, field: SnowField): boolean {
    const drag = this.#drag;
    const path = this.#path;
    this.#path = [];
    const reach = this.#reach();
    const R = this.#radius || 1;
    const span = Math.min(dt, 0.25);
    const slices = Math.max(1, Math.round(span * 60));
    const slice = span / slices;
    const steps = Math.max(1, Math.ceil(slice / (1 / 240)));
    const total = slices * steps;
    for (let s = 0, step = 0; s < slices; s++) {
      const vx0 = this.#vx;
      const vy0 = this.#vy;
      for (let i = 0; i < steps; i++, step++) {
        if (drag && path.length) [drag.tx, drag.ty] = path[Math.ceil(((step + 1) * path.length) / total) - 1]!;
        this.#spring(slice / steps, reach);
      }
      field.nudge((this.#vx - vx0) / slice / R, -(this.#vy - vy0) / slice / R, slice);
      field.step(slice);
    }

    const still = !drag && Math.abs(this.#ox) < 0.3 && this.#oy > -0.2 && Math.abs(this.#vx) < 4 && Math.abs(this.#vy) < 4 && Math.abs(this.#tilt) < 0.002 && Math.abs(this.#vtilt) < 0.02;
    if (still && (this.#ox || this.#oy || this.#vx || this.#vy || this.#tilt || this.#vtilt)) {
      this.#ox = this.#oy = this.#vx = this.#vy = this.#tilt = this.#vtilt = 0;
      this.#dirty = true;
    }
    return !still;
  }

  #spring(h: number, reach: { x: number; up: number }): void {
    const drag = this.#drag;
    const scale = this.#radius / 124;
    const ax = drag ? (drag.tx - this.#ox) * 420 - this.#vx * 30 : -this.#ox * 24 - this.#vx * 8;
    const ay = drag ? (drag.ty - this.#oy) * 420 - this.#vy * 30 : this.#oy < 0 || this.#vy < 0 ? 2600 * scale : 0;
    this.#vx += ax * h;
    this.#vy += ay * h;
    this.#ox += this.#vx * h;
    this.#oy += this.#vy * h;
    if (Math.abs(this.#ox) > reach.x) {
      this.#ox = Math.sign(this.#ox) * reach.x;
      this.#vx = 0;
    }
    if (this.#oy < -reach.up) {
      this.#oy = -reach.up;
      this.#vy = 0;
    }
    if (this.#oy > 0) {
      // Back on the table: one small hop, then still.
      this.#oy = 0;
      this.#vy = this.#vy > 150 * scale ? -this.#vy * 0.22 : 0;
    }
    const lean = clamp(this.#vx * 0.00028, -0.13, 0.13);
    this.#vtilt += ((lean - this.#tilt) * 170 - this.#vtilt * 11) * h;
    this.#tilt += this.#vtilt * h;
  }

  protected tick(deltaMs: number): void {
    if (!this.#width) return;
    this.#flush();
    const field = this.#field;
    if (!field) return;
    const dt = deltaMs / 1000;
    if (this.reducedMotion || dt <= 0) {
      if (this.#dirty) this.#render();
      return;
    }
    if (!this.#introDone && this.getAttribute('intro') !== 'false') {
      // A gentle first swirl so the globe is not seen frozen.
      if (this.#intro < 0) this.#intro = 0.45;
      this.#intro -= dt;
      if (this.#intro <= 0) {
        this.#introDone = true;
        this.#intro = -1;
        field.shake(0.55);
        this.#unsettled = true;
      }
    }
    const moving = this.#move(dt, field);

    // A shake is a hard jolt, or a gentler one that still sends a good part of the resting snow up.
    const up = field.energy > 0.1 && field.airborne > Math.max(2, field.restable * 0.12);
    if (!this.#shaking && (field.energy > 0.5 || (up && !this.#unsettled))) {
      this.#shaking = true;
      this.#unsettled = true;
      this.#introDone = true;
      this.#emit('shake', { strength: Math.round(field.energy * 100) / 100 });
    } else if (this.#shaking && field.energy < 0.12 && !this.#drag) {
      this.#shaking = false;
    }
    if (this.#unsettled && field.settled) {
      this.#unsettled = false;
      this.#emit('settle');
      this.#dirty = true;
    }

    // Nothing to redraw once the water is still and no flake is left drifting.
    const idle = !moving && !this.#unsettled && this.#num('ambient', 0.6, 0, 1) === 0 && field.settled;
    if (idle && !this.#dirty) {
      this.#lastReal = 0;
      return;
    }
    this.#adapt(performance.now());
    this.#render();
  }

  /** Lowers the render resolution when most recent frames are slow (single stalls do not count). */
  #adapt(now: number): void {
    if (this.#gl && this.#lastReal && now - this.#lastReal <= 250) {
      this.#frameTimes.push(now - this.#lastReal);
      if (this.#frameTimes.length > 30) this.#frameTimes.shift();
      if (this.#frameTimes.length >= 20 && this.#quality > 0.5) {
        const median = [...this.#frameTimes].sort((a, b) => a - b)[this.#frameTimes.length >> 1]!;
        if (median > 24) {
          this.#quality = Math.max(0.5, this.#quality * 0.8);
          this.#frameTimes = [];
          this.#resizeGlass();
        }
      }
    } else {
      this.#frameTimes = [];
    }
    this.#lastReal = now;
  }

  /* -------------------------------------------------------------- drawing */

  #render(): void {
    const field = this.#field;
    if (!this.#width || !field) return;
    this.#dirty = false;
    this.#frames++;
    const R = this.#radius;
    this.#object.style.transform = this.#ox || this.#oy || this.#tilt ? `translate(${this.#ox.toFixed(2)}px, ${this.#oy.toFixed(2)}px) rotate(${this.#tilt.toFixed(4)}rad)` : '';
    const lift = clamp(-this.#oy / (R || 1), 0, 1);
    this.#shadow.style.transform = `translateX(${this.#ox.toFixed(2)}px) scale(${(1 - lift * 0.34).toFixed(3)})`;
    this.#shadow.style.opacity = (1 - lift * 0.55).toFixed(3);

    const size = this.#glass.width;
    const unit = size / 2 / GLASS_MARGIN;
    const snow = this.#snow;
    const counts = field.pack(this.#flakeData, unit, [snow[0] / 255, snow[1] / 255, snow[2] / 255], [GOLD[0] / 255, GOLD[1] / 255, GOLD[2] / 255]);
    if (this.#gl) {
      this.#gl.render(this.#flakeData, counts, [(-this.#ox / (R || 1)) * 0.22 - this.#tilt * 0.9, (this.#oy / (R || 1)) * 0.16]);
    } else if (this.#flat) {
      this.#paintFlat(this.#flat, size, unit, counts);
    }
  }

  /** Without WebGL2: the same layers and flakes, flat, with painted-on glass. */
  #paintFlat(ctx: CanvasRenderingContext2D, size: number, unit: number, counts: readonly number[]): void {
    const c = size / 2;
    const data = this.#flakeData;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, unit, 0, Math.PI * 2);
    ctx.clip();
    let flake = 0;
    let slice = 0;
    this.#diorama?.layers.forEach((layer, i) => {
      ctx.drawImage(layer.canvas, c - unit, c - unit, unit * 2, unit * 2);
      if (i === 0) return;
      for (let n = counts[slice++] ?? 0; n > 0; n--, flake++) {
        const o = flake * FLAKE_STRIDE;
        ctx.fillStyle = rgba([data[o + 3]! * 255, data[o + 4]! * 255, data[o + 5]! * 255], data[o + 6]!);
        ctx.beginPath();
        ctx.arc(c + data[o]! * unit, c - data[o + 1]! * unit, data[o + 2]! / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const edge = ctx.createRadialGradient(c, c, unit * 0.62, c, c, unit);
    edge.addColorStop(0, 'rgba(6,14,36,0)');
    edge.addColorStop(0.92, 'rgba(10,24,56,0.45)');
    edge.addColorStop(1, 'rgba(190,212,255,0.55)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineCap = 'round';
    ctx.lineWidth = unit * 0.075;
    ctx.beginPath();
    ctx.arc(c, c, unit * 0.82, Math.PI * 1.08, Math.PI * 1.38);
    ctx.stroke();
    ctx.restore();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-snow-globe': SnowGlobeElement;
  }
}

/** Registers `<ane-snow-globe>` (or a custom tag name). Safe to call more than once. */
export function defineSnowGlobe(tag = 'ane-snow-globe'): void {
  defineElement(tag, SnowGlobeElement);
}
