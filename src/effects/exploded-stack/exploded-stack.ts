import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, damp, easeInOutSine, hump, lerp, parseNumber, springStep } from '../../core/math';

/** A 4×4 matrix in column-major order, the order CSS `matrix3d()` takes. */
export type StackMatrix = number[];

const DEG = Math.PI / 180;

function mul(a: StackMatrix, b: StackMatrix): StackMatrix {
  const out = new Array<number>(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    }
  }
  return out;
}
const translate = (x: number, y: number, z = 0): StackMatrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const scale = (s: number): StackMatrix => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
// CSS rotateX / rotateZ (y points down, z towards the viewer).
const rotateX = (a: number): StackMatrix => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
const rotateZ = (a: number): StackMatrix => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const perspective = (d: number): StackMatrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / d, 0, 0, 0, 1];

/** The stage (the host box) and the layers laid on it. */
export interface StackGeometry {
  width: number;
  height: number;
  layerWidth: number;
  layerHeight: number;
  /** Perspective distance in px; the vanishing point is the stage centre. */
  perspective: number;
}

/** Camera pose of the whole stack. */
export interface StackPose {
  /** Rotation around the screen X axis, degrees (positive tips the top away). */
  tilt: number;
  /** Rotation in the layer plane, degrees (positive is clockwise). */
  twist: number;
  scale: number;
  /** Centre of the stack in stage px. */
  x: number;
  y: number;
}

/** Everything before the per-layer lift: perspective · position · scale · tilt · twist. */
export function stackBase(geo: StackGeometry, pose: StackPose): StackMatrix {
  const ox = geo.width / 2;
  const oy = geo.height / 2;
  let m = mul(translate(ox, oy), perspective(Math.max(1, geo.perspective)));
  m = mul(m, translate(pose.x - ox, pose.y - oy));
  m = mul(m, scale(pose.scale));
  m = mul(m, rotateX(pose.tilt * DEG));
  return mul(m, rotateZ(pose.twist * DEG));
}

/** Matrix of a layer lifted `z` px off the base, for an element with `transform-origin: 0 0` at the stage origin. */
export function stackLayerMatrix(geo: StackGeometry, base: StackMatrix, z: number): StackMatrix {
  return mul(base, translate(-geo.layerWidth / 2, -geo.layerHeight / 2, z));
}

/** Projects layer-local point (x, y, z) through `m` to stage px. */
export function stackProject(m: StackMatrix, x: number, y: number, z = 0): [number, number] {
  const w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
  const iw = 1 / (Math.abs(w) < 1e-6 ? 1e-6 : w);
  return [(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) * iw, (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) * iw];
}

const num = (v: number): string => {
  const s = Math.abs(v) < 1e-9 ? '0' : String(+v.toPrecision(7));
  return s;
};

/** `matrix3d(...)` for a column-major matrix. */
export const stackMatrixCss = (m: StackMatrix): string => `matrix3d(${m.map(num).join(',')})`;

/** Screen-space bounding box of the stack's layers between z = 0 and `zTop`. */
export function stackBounds(geo: StackGeometry, pose: StackPose, zTop: number): { minX: number; minY: number; maxX: number; maxY: number } {
  const base = stackBase(geo, pose);
  const m = stackLayerMatrix(geo, base, 0);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const z of [0, zTop]) {
    for (const [x, y] of [[0, 0], [geo.layerWidth, 0], [0, geo.layerHeight], [geo.layerWidth, geo.layerHeight]] as const) {
      const [px, py] = stackProject(m, x, y, z);
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Bounds of the stack over every camera angle within `spread` degrees of the pose (pointer look-around). */
function reachBounds(geo: StackGeometry, pose: StackPose, zTop: number, spread: { tilt: number; twist: number }): { minX: number; minY: number; maxX: number; maxY: number } {
  const out = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const dt of spread.tilt ? [-1, 1] : [0]) {
    for (const dw of spread.twist ? [-1, 0, 1] : [0]) {
      const b = stackBounds(geo, { ...pose, tilt: pose.tilt + dt * spread.tilt, twist: pose.twist + dw * spread.twist }, zTop);
      out.minX = Math.min(out.minX, b.minX);
      out.minY = Math.min(out.minY, b.minY);
      out.maxX = Math.max(out.maxX, b.maxX);
      out.maxY = Math.max(out.maxY, b.maxY);
    }
  }
  return out;
}

/**
 * The largest exploded pose (never bigger than `maxScale`) whose layers fit inside `box`, centred in it,
 * for every camera angle within `spread` degrees (the pointer parallax range).
 */
export function stackFit(
  geo: StackGeometry,
  tilt: number,
  twist: number,
  zTop: number,
  box: { x0: number; y0: number; x1: number; y1: number },
  maxScale = 1,
  spread = { tilt: 0, twist: 0 },
): StackPose {
  const bw = Math.max(1, box.x1 - box.x0);
  const bh = Math.max(1, box.y1 - box.y0);
  const pose: StackPose = { tilt, twist, scale: Math.min(1, maxScale), x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  // Perspective makes the projected size slightly non-linear in scale: three passes converge.
  for (let pass = 0; pass < 3; pass++) {
    let b = reachBounds(geo, pose, zTop, spread);
    const k = Math.min(bw / Math.max(1, b.maxX - b.minX), bh / Math.max(1, b.maxY - b.minY));
    pose.scale = clamp(pose.scale * k, 0.05, maxScale);
    b = reachBounds(geo, pose, zTop, spread);
    pose.x += (box.x0 + box.x1) / 2 - (b.minX + b.maxX) / 2;
    pose.y += (box.y0 + box.y1) / 2 - (b.minY + b.maxY) / 2;
  }
  return pose;
}

/** Share of progress spent turning the camera before the layers start to lift. */
const LEAD = 0.12;

/**
 * How far layer `i` of `n` (0 = bottom) has lifted at stack progress `p`: 0 flat, 1 fully apart.
 * The top layer leaves first and each layer below follows `stagger` later, so the stack peels
 * apart from the top and lands bottom-up. Values above 1 (spring overshoot) pass through.
 */
export function stackSeparation(p: number, i: number, n: number, stagger: number): number {
  if (n <= 1 || i <= 0) return 0;
  const st = Math.min(Math.max(0, stagger), 0.6 / (n - 1));
  const delay = LEAD + st * (n - 1 - i);
  // Every layer arrives at p = 1, so the gaps are even at rest.
  const u = (p - delay) / (1 - delay);
  if (u <= 0) return 0;
  // Ease in, then linear: the spring supplies the ease-out, and its overshoot carries on without a kink.
  const a = 0.35;
  return (u < a ? (u * u) / (2 * a) : u - a / 2) / (1 - a / 2);
}

/** Camera share of progress `p`: the stack turns to its exploded angle during the first 72%. */
export const stackTurn = (p: number): number => easeInOutSine(clamp(p / 0.72, 0, 1));

/** Parses `"x y"` fractions of the layer box (`data-anchor`). */
function parseAnchor(value: string | null): [number, number] | null {
  if (!value) return null;
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 2 || !parts.every(Number.isFinite)) return null;
  return [clamp(parts[0]!, 0, 1), clamp(parts[1]!, 0, 1)];
}

/**
 * Computed colours of `color-mix()` come back as `color(srgb r g b / a)`; canvas 2D wants rgb()/rgba().
 */
export function canvasColor(value: string, fallback: string): string {
  const v = value.trim();
  if (!v) return fallback;
  const m = /^color\(srgb\s+([-\d.e+]+)\s+([-\d.e+]+)\s+([-\d.e+]+)(?:\s*\/\s*([-\d.e+]+)(%?))?\)$/i.exec(v);
  if (!m) return v;
  const c = (s: string | undefined): number => Math.round(clamp(Number(s), 0, 1) * 255);
  const a = m[4] === undefined ? 1 : clamp(Number(m[4]) / (m[5] ? 100 : 1), 0, 1);
  return `rgba(${c(m[1])}, ${c(m[2])}, ${c(m[3])}, ${+a.toFixed(3)})`;
}

const parseLength = (value: string | null, fallback: number, min: number, max: number): number =>
  parseNumber(value?.trim().replace(/px$/, ''), fallback, min, max);

const STYLE = /* css */ `
:host {
  --_accent: var(--ane-stack-accent, #8b7bff);
  --_ink: var(--ane-stack-ink, #eef0ff);
  --_muted: var(--ane-stack-muted, color-mix(in srgb, var(--_ink) 62%, transparent));
  --_line: var(--ane-stack-line, color-mix(in srgb, var(--_ink) 45%, transparent));
  --_sheet: var(--ane-stack-sheet, #c9d1ff);
  --_radius: var(--ane-stack-radius, 16px);
  display: block;
  position: relative;
  width: 100%; /* the layers are absolutely positioned: without this a centring parent shrinks the host to 0 */
  height: var(--ane-size, 440px);
  contain: layout;
  -webkit-tap-highlight-color: transparent;
}
:host([hidden]) { display: none; }
:host(:focus-visible) { outline: 2px solid var(--_accent); outline-offset: 4px; border-radius: 12px; }
.stage { position: absolute; inset: 0; isolation: isolate; contain: layout; }
::slotted(*) {
  position: absolute !important;
  left: 0 !important;
  top: 0 !important;
  width: var(--_lw) !important;
  height: var(--_lh) !important;
  margin: 0 !important;
  box-sizing: border-box;
  transform-origin: 0 0;
}
.plate, .cover, .floor {
  position: absolute; left: 0; top: 0; width: var(--_lw); height: var(--_lh);
  transform-origin: 0 0; pointer-events: none; border-radius: var(--_radius); opacity: 0;
}
.sheet, .hl { position: absolute; inset: 0; border-radius: inherit; }
.sheet {
  background: linear-gradient(155deg, color-mix(in srgb, var(--_sheet) 16%, transparent), color-mix(in srgb, var(--_sheet) 5%, transparent) 55%, color-mix(in srgb, var(--_sheet) 9%, transparent));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_sheet) 34%, transparent), inset 0 1px 0 color-mix(in srgb, #fff 34%, transparent);
}
.hl { inset: -2px; opacity: 0; box-shadow: 0 0 0 1.5px var(--_accent), 0 0 34px color-mix(in srgb, var(--_accent) 55%, transparent), inset 0 0 40px color-mix(in srgb, var(--_accent) 22%, transparent); }
.cover { overflow: hidden; opacity: 1; }
.cover i {
  position: absolute; top: -20%; bottom: -20%; left: 0; width: 55%; opacity: 0;
  background: linear-gradient(100deg, transparent 8%, color-mix(in srgb, #fff 9%, transparent) 38%, color-mix(in srgb, #fff 34%, transparent) 50%, color-mix(in srgb, #fff 9%, transparent) 62%, transparent 92%);
}
.floor {
  left: 0; top: 0; width: calc(var(--_lw) * 1.4); height: calc(var(--_lh) * 1.4); border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, #000 55%, transparent), transparent);
}
.floor[data-grid] {
  border-radius: 0;
  background:
    radial-gradient(circle, color-mix(in srgb, var(--_sheet) 46%, transparent) 0 1.1px, transparent 1.5px) 0 0 / 20px 20px,
    radial-gradient(closest-side, color-mix(in srgb, #000 50%, transparent), transparent 85%);
  -webkit-mask: radial-gradient(closest-side, #000 45%, transparent);
  mask: radial-gradient(closest-side, #000 45%, transparent);
}
canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 9998; }
.tags { position: absolute; inset: 0; pointer-events: none; z-index: 9999; }
.tag {
  position: absolute; left: 0; top: 0; display: grid; grid-template-columns: auto auto; column-gap: 8px; align-items: baseline;
  margin: 0; padding: 4px 8px 5px; border: 0; border-radius: 8px; background: none; color: var(--_ink);
  font: 600 13px/1.3 ui-sans-serif, system-ui, 'Segoe UI', sans-serif; letter-spacing: -.005em; text-align: left; white-space: nowrap;
  cursor: pointer; pointer-events: auto; opacity: 0; visibility: hidden;
}
.tag[hidden] { display: none; }
.tag:focus-visible { outline: 2px solid var(--_accent); outline-offset: 1px; }
.tag .n { font: 600 10px/1 ui-monospace, 'Cascadia Mono', Consolas, monospace; letter-spacing: .14em; color: var(--_accent); }
.tag .d { grid-column: 2; font-weight: 450; font-size: 11.5px; color: var(--_muted); }
.tag[aria-pressed='true'] .t { color: color-mix(in srgb, var(--_accent) 55%, var(--_ink)); }
:host([data-compact]) .tag { font-size: 11.5px; column-gap: 6px; padding: 3px 5px; }
:host([data-compact]) .tag .d { display: none; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

type Trigger = 'hover' | 'scroll' | 'manual';

interface LayerParts {
  plate: HTMLElement;
  hl: HTMLElement;
  cover: HTMLElement;
  band: HTMLElement;
  tag: HTMLButtonElement;
  lift: number;
  /** Glint progress in ms (-1 idle) and strength. */
  glint: number;
  glintPower: number;
  sep: number;
  css: string;
  tagCss: string;
  /** Label box (measured in #fit). */
  w: number;
  h: number;
  mid: number;
}

const GLINT_MS = 1150;
const PAD = 12;
const GUTTER = 28;
const INTERACTIVE = 'a[href], button, input, select, textarea, summary, label, [contenteditable=""], [contenteditable="true"], [tabindex]';

/**
 * `<ane-exploded-stack>`: an interface that comes apart into its layers. Each child element is one
 * layer (bottom first) and together they compose a normal, interactive UI. On hover, scroll or
 * command the stack turns to an axonometric view and the layers lift apart along their normal,
 * peeling from the top, with glass sheets, a light sweep, a dotted floor and leader-line callouts.
 * Hover or focus a callout to inspect its layer. Collapsing puts every pixel back where it was.
 *
 * Children: `data-label` (callout title), `data-note` (second line), `data-anchor` (`"x y"`, fractions
 * of the layer where the leader line starts; default: the corner nearest the callouts).
 *
 * @attr trigger - `hover` (default: pointer, focus or tap) | `scroll` (explodes as it reaches the middle of the viewport) | `manual`
 * @attr exploded - boolean: explode (with any trigger)
 * @attr progress - `0`-`1`: drive the stack yourself (overrides the trigger)
 * @attr gap - distance between layers in px, default `80`
 * @attr tilt - camera tilt in degrees, `0`-`80`, default `52`
 * @attr twist - rotation in the layer plane in degrees, `-90`-`90`, default `-30`
 * @attr perspective - CSS perspective in px, default `1800`
 * @attr parallax - pointer look-around in degrees, `0`-`20`, default `6`
 * @attr stagger - delay between layers as a share of the transition, `0`-`0.2`, default `0.1`
 * @attr layer-width - layer width in px (default: the host width)
 * @attr layer-height - layer height in px (default: the host height)
 * @attr callouts - `right` (default) | `left` | `none`
 * @attr sheets - opacity of the glass sheet behind each layer when apart, `0`-`1`, default `1`
 * @attr floor - `grid` (default) | `shadow` | `none`
 * @attr accent - colour of the callout numbers, anchors and the inspected layer's outline
 * @attr label - accessible name, default `Exploded view`
 * @attr size - height (CSS length), default `440px`
 * @attr speed - animation time scale (`0` switches instantly); motion - `auto` | `reduce` | `full`
 * @cssprop --ane-stack-accent, --ane-stack-ink, --ane-stack-muted, --ane-stack-line, --ane-stack-sheet, --ane-stack-radius
 * @fires ane-stack-change - `detail.exploded` when the stack starts exploding or collapsing
 * @fires ane-stack-inspect - `detail.index` when the inspected layer changes (`-1` = none)
 */
export class ExplodedStackElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [
      ...super.observedAttributes,
      'trigger', 'exploded', 'progress', 'gap', 'tilt', 'twist', 'perspective', 'parallax', 'stagger',
      'layer-width', 'layer-height', 'callouts', 'sheets', 'floor', 'accent', 'label',
    ];
  }

  #slot: HTMLSlotElement | null = null;
  #stage: HTMLElement | null = null;
  #floor: HTMLElement | null = null;
  #tags: HTMLElement | null = null;
  #canvas: HTMLCanvasElement | null = null;
  #ctx: CanvasRenderingContext2D | null = null;
  #live: HTMLElement | null = null;
  #probe: HTMLElement | null = null;
  #resize: ResizeObserver | null = null;
  #layers: HTMLElement[] = [];
  #parts: LayerParts[] = [];
  #geo: StackGeometry = { width: 0, height: 0, layerWidth: 0, layerHeight: 0, perspective: 1800 };
  #flat: StackPose = { tilt: 0, twist: 0, scale: 1, x: 0, y: 0 };
  #open: StackPose = { tilt: 52, twist: -30, scale: 1, x: 0, y: 0 };
  #anchor: [number, number] = [1, 1];
  #colW = 0;
  #dpr = 1;
  #colors = { accent: '#8b7bff', line: 'rgba(238,240,255,.45)' };

  #p = 0;
  #v = 0;
  #target = 0;
  #state = false;
  #hover = false;
  #focus = false;
  #pinned = false;
  #scrollTarget = 0;
  #scrollDirty = true;
  #look = { x: 0, y: 0, tx: 0, ty: 0 };
  #dim = 0;
  #hoverInspect = -1;
  #lockInspect = -1;
  #inspected = -1;
  #dirty = true;
  #lastNow = 0;
  #wasIdle = true;
  #tap: { id: number; x: number; y: number } | null = null;
  #waiters: Array<() => void> = [];

  /** The layer elements, bottom first. */
  get layers(): HTMLElement[] {
    // slotchange is asynchronous: if children were added since, collect them now.
    if (this.#layers.length !== this.children.length) this.#collect();
    return this.#layers;
  }

  /** Animated progress, `0` (flat) to `1` (apart). */
  get progress(): number {
    return clamp(this.#p, 0, 1);
  }
  set progress(value: number) {
    this.setAttribute('progress', String(clamp(Number(value) || 0, 0, 1)));
  }

  /** Whether the stack is exploding or exploded (its target state). */
  get exploded(): boolean {
    return this.#target > 0.5;
  }
  set exploded(value: boolean) {
    this.toggleAttribute('exploded', Boolean(value));
  }

  /** Index of the inspected layer, `-1` for none. */
  get inspected(): number {
    return this.#inspected;
  }

  /** Whether the stack is still moving. */
  get moving(): boolean {
    return !this.#settled();
  }

  /** Explodes the stack (sets `exploded`); resolves when it has settled. */
  explode(): Promise<void> {
    this.toggleAttribute('exploded', true);
    return this.#whenSettled();
  }

  /** Collapses the stack (removes `exploded`, releases a tap); resolves when it has settled. */
  collapse(): Promise<void> {
    this.#pinned = false;
    this.toggleAttribute('exploded', false);
    this.#syncTarget();
    return this.#whenSettled();
  }

  toggle(): Promise<void> {
    return this.exploded ? this.collapse() : this.explode();
  }

  /** Highlights layer `index` (lifts it, outlines it, dims the rest); `-1` or no argument clears. */
  inspect(index = -1): void {
    const n = this.layers.length;
    this.#lockInspect = index >= 0 && index < n ? Math.floor(index) : -1;
    this.#syncInspect();
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style><div class="stage" part="stage"><div class="floor" part="floor"></div><slot></slot></div><canvas aria-hidden="true"></canvas><div class="tags" part="callouts"></div><div class="sr" aria-live="polite"></div><i class="probe" hidden></i>`;
    this.#slot = root.querySelector('slot');
    this.#stage = root.querySelector('.stage');
    this.#floor = root.querySelector('.floor');
    this.#tags = root.querySelector('.tags');
    this.#canvas = root.querySelector('canvas');
    this.#ctx = this.#canvas?.getContext('2d') ?? null;
    this.#live = root.querySelector('.sr');
    this.#probe = root.querySelector('.probe');
    if (!this.hasAttribute('role')) this.setAttribute('role', 'group');
    this.setAttribute('aria-roledescription', 'exploded view');
    this.#syncLabel();
    this.#slot?.addEventListener('slotchange', () => this.#collect());
    this.addEventListener('pointerenter', this.#onEnter);
    this.addEventListener('pointerleave', this.#onLeave);
    this.addEventListener('pointermove', this.#onMove);
    this.addEventListener('pointerdown', this.#onDown);
    this.addEventListener('pointerup', this.#onUp);
    this.addEventListener('pointercancel', () => (this.#tap = null));
    this.addEventListener('focusin', this.#onFocusIn);
    this.addEventListener('focusout', this.#onFocusOut);
    this.addEventListener('keydown', this.#onKey);
    this.#collect();
    this.#syncAccess();
    this.#syncFloor();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.#resize && typeof ResizeObserver === 'function') {
      this.#resize = new ResizeObserver(() => this.#fit());
      this.#resize.observe(this);
    }
    addEventListener('scroll', this.#onScroll, { passive: true, capture: true });
    addEventListener('resize', this.#onScroll, { passive: true });
    void document.fonts?.ready?.then(() => this.isConnected && this.#fit());
    this.#fit();
    this.#syncTarget();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#resize?.disconnect();
    this.#resize = null;
    removeEventListener('scroll', this.#onScroll, { capture: true });
    removeEventListener('resize', this.#onScroll);
    this.#jumpToTarget();
  }

  protected override attributeChanged(name: string): void {
    if (name === 'label') this.#syncLabel();
    if (name === 'accent') {
      const accent = this.getAttribute('accent');
      if (accent) this.style.setProperty('--ane-stack-accent', accent);
      else this.style.removeProperty('--ane-stack-accent');
      this.#syncColors();
    }
    if (name === 'floor') this.#syncFloor();
    if (name === 'trigger') {
      this.#pinned = false;
      this.#scrollDirty = true;
      this.#syncAccess();
    }
    if (['gap', 'tilt', 'twist', 'perspective', 'parallax', 'layer-width', 'layer-height', 'callouts'].includes(name)) this.#fit();
    this.#syncTarget();
    this.#dirty = true;
  }

  protected override motionChanged(): void {
    if (this.reducedMotion) this.#jumpToTarget();
    this.#fit();
    this.#dirty = true;
  }

  protected override visibilityChanged(visible: boolean): void {
    // Paused off-screen: finish the transition rather than leave promises hanging.
    if (!visible) this.#jumpToTarget();
    else this.#scrollDirty = true;
  }

  get #trigger(): Trigger {
    const t = this.getAttribute('trigger');
    return t === 'scroll' || t === 'manual' ? t : 'hover';
  }

  get #callouts(): 'right' | 'left' | 'none' {
    const c = this.getAttribute('callouts');
    return c === 'left' || c === 'none' ? c : 'right';
  }

  get #gap(): number {
    return parseLength(this.getAttribute('gap'), 80, 0, 400);
  }

  get #parallax(): number {
    return this.reducedMotion ? 0 : parseNumber(this.getAttribute('parallax'), 6, 0, 20);
  }

  /** Reduced motion, `speed="0"` or off screen (the loop is paused there): state changes apply at once. */
  get #instant(): boolean {
    return this.reducedMotion || this.speed === 0 || !this.onScreen;
  }

  #syncLabel(): void {
    if (!this.hasAttribute('aria-labelledby')) this.setAttribute('aria-label', this.getAttribute('label') || 'Exploded view');
  }

  #syncAccess(): void {
    // In hover mode keyboard users explode the stack by focusing it.
    if (this.#trigger === 'hover') {
      if (!this.hasAttribute('tabindex')) {
        this.tabIndex = 0;
        this.dataset.aneTab = '';
      }
    } else if (this.dataset.aneTab !== undefined) {
      this.removeAttribute('tabindex');
      delete this.dataset.aneTab;
    }
  }

  #syncFloor(): void {
    const floor = this.getAttribute('floor');
    if (!this.#floor) return;
    this.#floor.hidden = floor === 'none';
    this.#floor.toggleAttribute('data-grid', floor !== 'shadow' && floor !== 'none');
    this.#dirty = true;
  }

  #syncColors(): void {
    const probe = this.#probe;
    if (!probe || typeof getComputedStyle !== 'function') return;
    probe.style.color = 'var(--_accent)';
    this.#colors.accent = canvasColor(getComputedStyle(probe).color, this.#colors.accent);
    probe.style.color = 'var(--_line)';
    this.#colors.line = canvasColor(getComputedStyle(probe).color, this.#colors.line);
    this.#dirty = true;
  }

  #collect(): void {
    const assigned = this.#slot?.assignedElements() as HTMLElement[] | undefined;
    const previous = this.#layers;
    this.#layers = assigned?.length ? assigned : ([...this.children] as HTMLElement[]);
    // Layers taken out of the stack get their own styles back.
    for (const old of previous) {
      if (this.#layers.includes(old)) continue;
      old.style.removeProperty('transform');
      old.style.removeProperty('opacity');
      old.style.removeProperty('z-index');
    }
    const n = this.#layers.length;
    const stage = this.#stage;
    const tags = this.#tags;
    if (!stage || !tags) return;
    for (const part of this.#parts) {
      part.plate.remove();
      part.cover.remove();
      part.tag.remove();
    }
    this.#parts = this.#layers.map((layer, i) => {
      layer.style.zIndex = String(3 * i + 2);
      const plate = document.createElement('div');
      plate.className = 'plate';
      plate.setAttribute('part', 'sheet');
      plate.style.zIndex = String(3 * i + 1);
      plate.innerHTML = '<div class="sheet"></div><div class="hl"></div>';
      const cover = document.createElement('div');
      cover.className = 'cover';
      cover.style.zIndex = String(3 * i + 3);
      cover.innerHTML = '<i></i>';
      stage.append(plate, cover);
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'tag';
      tag.setAttribute('part', 'callout');
      tag.setAttribute('aria-pressed', 'false');
      tag.tabIndex = -1;
      const label = layer.dataset.label?.trim() || `Layer ${i + 1}`;
      const note = layer.dataset.note?.trim();
      // Spaces between the parts keep the accessible name readable ("02 Data Live area chart").
      tag.innerHTML = `<span class="n"></span> <span class="t"></span>${note ? ' <span class="d"></span>' : ''}`;
      tag.querySelector('.n')!.textContent = String(i + 1).padStart(2, '0');
      tag.querySelector('.t')!.textContent = label;
      if (note) tag.querySelector('.d')!.textContent = note;
      tag.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') this.#setHoverInspect(i);
      });
      tag.addEventListener('pointerleave', () => this.#setHoverInspect(-1));
      tag.addEventListener('focus', () => this.#setHoverInspect(i));
      tag.addEventListener('blur', () => this.#setHoverInspect(-1));
      tag.addEventListener('click', () => this.inspect(this.#lockInspect === i ? -1 : i));
      tags.append(tag);
      return {
        plate, hl: plate.querySelector('.hl')!, cover, band: cover.querySelector('i')!, tag,
        lift: 0, glint: -1, glintPower: 1, sep: 0, css: '', tagCss: '', w: 0, h: 0, mid: 0,
      };
    });
    if (this.#lockInspect >= n) this.#lockInspect = -1;
    if (this.#hoverInspect >= n) this.#hoverInspect = -1;
    this.#syncInspect();
    this.#fit();
  }

  /** Measures the stage, the callouts and the two poses. */
  #fit(): void {
    if (!this.#stage) return;
    const rect = this.getBoundingClientRect();
    const sw = rect.width;
    const sh = rect.height;
    const lw = parseLength(this.getAttribute('layer-width'), sw, 1, 8000);
    const lh = parseLength(this.getAttribute('layer-height'), sh, 1, 8000);
    this.#geo = { width: sw, height: sh, layerWidth: lw, layerHeight: lh, perspective: parseNumber(this.getAttribute('perspective'), 1800, 300, 8000) };
    this.style.setProperty('--_lw', `${lw}px`);
    this.style.setProperty('--_lh', `${lh}px`);
    this.toggleAttribute('data-compact', sw > 0 && sw < 480);
    this.#syncColors();
    // Layers that fill the host stay at 1:1; bigger layers are scaled down with a margin.
    const fits = lw <= sw + 0.5 && lh <= sh + 0.5;
    const s0 = !sw || !sh || fits ? 1 : Math.max(0.05, Math.min((sw - 2 * PAD) / lw, (sh - 2 * PAD) / lh));
    this.#flat = { tilt: 0, twist: 0, scale: s0, x: sw / 2, y: sh / 2 };

    const side = this.#callouts;
    let col = 0;
    for (const part of this.#parts) {
      part.tag.hidden = side === 'none';
      if (side === 'none') continue;
      part.w = part.tag.offsetWidth;
      part.h = part.tag.offsetHeight;
      const title = part.tag.querySelector<HTMLElement>('.t');
      part.mid = title ? title.offsetTop + title.offsetHeight / 2 : part.h / 2;
      col = Math.max(col, part.w);
    }
    this.#colW = side === 'none' ? 0 : Math.min(col, sw * 0.46);
    const n = this.#parts.length;
    const gap = this.#gap;
    const tilt = parseNumber(this.getAttribute('tilt'), 52, 0, 80);
    const twist = parseNumber(this.getAttribute('twist'), -30, -90, 90);
    const reserve = this.#colW ? this.#colW + GUTTER : 0;
    const box = {
      x0: PAD + (side === 'left' ? reserve : 0),
      x1: sw - PAD - (side === 'right' ? reserve : 0),
      y0: PAD + 6,
      y1: sh - PAD - 6,
    };
    // Room for the inspected layer's extra lift and the idle float.
    const zTop = Math.max(0, n - 1) * gap + gap * 0.45 + 4;
    const look = this.#parallax;
    this.#open = sw && sh ? stackFit(this.#geo, tilt, twist, zTop, box, s0, { tilt: look * 0.6, twist: look }) : { ...this.#flat, tilt, twist };

    // Default anchor: the layer corner nearest the callouts in the exploded pose.
    const m = stackLayerMatrix(this.#geo, stackBase(this.#geo, this.#open), 0);
    let best = -Infinity;
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const [x] = stackProject(m, fx * lw, fy * lh);
      const score = side === 'left' ? -x : x;
      if (score > best) {
        best = score;
        this.#anchor = [fx, fy];
      }
    }

    if (this.#canvas) {
      this.#dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
      this.#canvas.width = Math.max(1, Math.round(sw * this.#dpr));
      this.#canvas.height = Math.max(1, Math.round(sh * this.#dpr));
    }
    this.#scrollDirty = true;
    this.#dirty = true;
    this.#wasIdle = false;
    for (const part of this.#parts) part.css = '';
    this.#render();
  }

  #onScroll = (): void => {
    this.#scrollDirty = true;
  };

  #readScroll(): void {
    if (!this.#scrollDirty || this.#trigger !== 'scroll') return;
    this.#scrollDirty = false;
    const rect = this.getBoundingClientRect();
    const vh = globalThis.innerHeight || 1;
    // 0 while the centre is below 92% of the viewport, 1 once it reaches the middle.
    const t = clamp((vh * 0.92 - (rect.top + rect.height / 2)) / (vh * 0.42), 0, 1);
    const next = this.reducedMotion ? (t > 0.5 ? 1 : 0) : t;
    if (next !== this.#scrollTarget) {
      this.#scrollTarget = next;
      this.#syncTarget();
    }
  }

  #syncTarget(): void {
    const attr = this.getAttribute('progress');
    let target: number;
    if (attr !== null && attr.trim() !== '') target = parseNumber(attr, 0, 0, 1);
    else if (this.hasAttribute('exploded')) target = 1;
    else if (this.#trigger === 'scroll') target = this.#scrollTarget;
    else if (this.#trigger === 'hover') target = this.#hover || this.#focus || this.#pinned ? 1 : 0;
    else target = 0;
    this.#target = target;
    const state = target > 0.5;
    if (state !== this.#state) {
      this.#state = state;
      this.#syncTabs();
      if (this.#live) this.#live.textContent = state ? `Exploded view, ${this.#layers.length} layers` : 'Collapsed';
      this.dispatchEvent(new CustomEvent('ane-stack-change', { detail: { exploded: state }, bubbles: true, composed: true }));
    }
    if (this.#instant) this.#jumpToTarget();
    this.#dirty = true;
  }

  /** Callouts join the tab order (and become focusable at once, before they fade in) while exploded. */
  #syncTabs(): void {
    const reachable = this.#state && this.#callouts !== 'none';
    for (const part of this.#parts) {
      part.tag.tabIndex = this.#state ? 0 : -1;
      if (reachable) part.tag.style.visibility = 'visible';
    }
  }

  #setHoverInspect(i: number): void {
    this.#hoverInspect = i;
    this.#syncInspect();
  }

  #syncInspect(): void {
    const next = this.#hoverInspect >= 0 ? this.#hoverInspect : this.#lockInspect;
    this.#parts.forEach((part, i) => part.tag.setAttribute('aria-pressed', String(i === this.#lockInspect)));
    if (next === this.#inspected) return;
    this.#inspected = next;
    this.#dirty = true;
    if (this.#instant) {
      this.#parts.forEach((part, i) => (part.lift = i === next ? 1 : 0));
      this.#dim = next >= 0 && this.#p > 0.05 ? 1 : 0;
      this.#render();
    }
    this.dispatchEvent(new CustomEvent('ane-stack-inspect', { detail: { index: next }, bubbles: true, composed: true }));
  }

  #jumpToTarget(): void {
    this.#p = this.#target;
    this.#v = 0;
    for (const part of this.#parts) part.glint = -1;
    this.#dirty = true;
    this.#render();
    this.#flush();
  }

  #settled(): boolean {
    return Math.abs(this.#p - this.#target) < 0.0005 && Math.abs(this.#v) < 0.002;
  }

  #whenSettled(): Promise<void> {
    if (this.#settled() || !this.isConnected) return Promise.resolve();
    return new Promise((resolve) => this.#waiters.push(resolve));
  }

  #flush(): void {
    if (!this.#waiters.length || !this.#settled()) return;
    const waiters = this.#waiters;
    this.#waiters = [];
    waiters.forEach((resolve) => resolve());
  }

  #onEnter = (e: PointerEvent): void => {
    // Composed enter/leave events from the callouts reach the host too: only the host's own count.
    if (e.pointerType !== 'mouse' || e.composedPath()[0] !== this) return;
    this.#hover = true;
    this.#syncTarget();
  };

  #onLeave = (e: PointerEvent): void => {
    if (e.composedPath()[0] !== this) return;
    this.#look.tx = 0;
    this.#look.ty = 0;
    if (e.pointerType !== 'mouse') return;
    this.#hover = false;
    this.#syncTarget();
  };

  #onMove = (e: PointerEvent): void => {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.#look.tx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    this.#look.ty = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    if (this.#tap && e.pointerId === this.#tap.id && Math.hypot(e.clientX - this.#tap.x, e.clientY - this.#tap.y) > 10) this.#tap = null;
  };

  #onDown = (e: PointerEvent): void => {
    this.#tap = e.pointerType === 'mouse' ? null : { id: e.pointerId, x: e.clientX, y: e.clientY };
  };

  #onUp = (e: PointerEvent): void => {
    const tap = this.#tap;
    this.#tap = null;
    if (!tap || tap.id !== e.pointerId || this.#trigger !== 'hover') return;
    // A tap on interactive content (or a callout) is for that content, not for the stack.
    for (const node of e.composedPath()) {
      if (node === this) break;
      if (node instanceof Element && (node.matches(INTERACTIVE) || node.classList.contains('tag'))) return;
    }
    this.#pinned = !this.#pinned;
    this.#look.tx = 0;
    this.#look.ty = 0;
    this.#syncTarget();
  };

  #onFocusIn = (): void => {
    this.#focus = true;
    this.#syncTarget();
  };

  #onFocusOut = (e: FocusEvent): void => {
    const next = e.relatedTarget as Node | null;
    if (next && (this.contains(next) || this.shadowRoot?.contains(next))) return;
    this.#focus = false;
    this.#syncTarget();
  };

  #onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      if (this.#lockInspect >= 0) this.inspect(-1);
      else if (this.#pinned) {
        this.#pinned = false;
        this.#syncTarget();
      } else return;
      e.preventDefault();
      return;
    }
    if (e.target !== this) return;
    if ((e.key === 'Enter' || e.key === ' ') && this.#trigger === 'hover') {
      e.preventDefault();
      this.#pinned = !this.#pinned;
      this.#syncTarget();
    }
  };

  protected tick(deltaMs: number): void {
    const now = performance.now();
    const real = this.#lastNow ? Math.min(64, Math.max(0, now - this.#lastNow)) : 16;
    this.#lastNow = now;
    // A zero-size (hidden) stack still runs its spring, so promises settle; #render() skips drawing.
    this.#readScroll();

    if (!this.#settled()) {
      if (this.#instant) this.#jumpToTarget();
      else {
        const before = this.#p;
        // Sub-steps keep the spring stable at high speeds.
        let left = deltaMs;
        while (left > 0) {
          const step = Math.min(16, left);
          [this.#p, this.#v] = springStep(this.#p, this.#v, this.#target, step, 64, 12.4);
          left -= step;
        }
        if (this.#settled()) {
          this.#p = this.#target;
          this.#v = 0;
        }
        this.#glints(before);
        this.#dirty = true;
      }
    }

    // Interaction smoothing runs in real time.
    const look = this.#look;
    const lookTarget = this.reducedMotion ? 0 : 1;
    const nx = damp(look.x, look.tx * lookTarget, 5, real);
    const ny = damp(look.y, look.ty * lookTarget, 5, real);
    if (Math.abs(nx - look.x) > 1e-4 || Math.abs(ny - look.y) > 1e-4) this.#dirty = true;
    look.x = nx;
    look.y = ny;
    const dimTarget = this.#inspected >= 0 && this.#p > 0.05 ? 1 : 0;
    // Ease towards the targets and snap the last thousandth, redrawing on the snap too.
    const ease = (from: number, to: number, rate: number): number =>
      this.#instant || Math.abs(from - to) <= 1e-3 ? to : damp(from, to, rate, real);
    this.#parts.forEach((part, i) => {
      const lift = ease(part.lift, i === this.#inspected ? 1 : 0, 11);
      if (lift !== part.lift) {
        part.lift = lift;
        this.#dirty = true;
      }
      if (part.glint >= 0) {
        part.glint += deltaMs;
        if (part.glint > GLINT_MS) part.glint = -1;
        this.#dirty = true;
      }
    });
    const dim = ease(this.#dim, dimTarget, 9);
    if (dim !== this.#dim) {
      this.#dim = dim;
      this.#dirty = true;
    }
    // The layers float a little while apart.
    if (!this.reducedMotion && this.#p > 0.001) this.#dirty = true;

    if (this.#dirty) this.#render();
    this.#flush();
  }

  /** Starts light sweeps: on each layer as it finishes lifting, and over the whole UI as it locks shut. */
  #glints(before: number): void {
    const n = this.#parts.length;
    const stagger = parseNumber(this.getAttribute('stagger'), 0.1, 0, 0.2);
    this.#parts.forEach((part, i) => {
      if (i === 0) return;
      const a = stackSeparation(before, i, n, stagger);
      const b = stackSeparation(this.#p, i, n, stagger);
      if (this.#target > 0.5 && a < 0.9 && b >= 0.9) {
        part.glint = 0;
        part.glintPower = 1;
      }
    });
    const top = this.#parts[n - 1];
    if (top && this.#target < 0.5 && before > 0.04 && this.#p <= 0.04) {
      top.glint = 0;
      top.glintPower = 0.85;
    }
  }

  #render(): void {
    this.#dirty = false;
    const parts = this.#parts;
    const layers = this.#layers;
    const geo = this.#geo;
    const n = parts.length;
    if (!n || !geo.width || !geo.height) return;
    const p = Math.max(0, this.#p);
    const turn = stackTurn(p);
    const gap = this.#gap;
    const stagger = parseNumber(this.getAttribute('stagger'), 0.1, 0, 0.2);
    const parallax = this.#parallax;
    const flat = this.#flat;
    const open = this.#open;
    const pose: StackPose = {
      tilt: lerp(0, open.tilt - this.#look.y * parallax * 0.6, turn),
      twist: lerp(0, open.twist + this.#look.x * parallax, turn),
      scale: lerp(flat.scale, open.scale, turn),
      x: lerp(flat.x, open.x, turn),
      y: lerp(flat.y, open.y, turn),
    };
    const base = stackBase(geo, pose);
    // Callout labels are placed from the same pose without look-around, float or lift, so a label never
    // slides out from under the pointer that is hovering it; only its leader line follows the layer.
    const steady = stackBase(geo, { ...pose, tilt: open.tilt * turn, twist: open.twist * turn });
    const t = this.elapsed / 1000;
    const sheets = parseNumber(this.getAttribute('sheets'), 1, 0, 1);
    // isFlat: the layers lie flat, so they get a plain 2D transform (crisp text) even while a sweep plays.
    // idle: nothing left to draw either; dim, lifts and sweeps snap to exact values, so the last frame is
    // always written before redraws stop.
    let isFlat = turn < 1e-5;
    const rest: number[] = [];
    const zs = parts.map((part, i) => {
      part.sep = stackSeparation(p, i, n, stagger);
      const float = this.reducedMotion ? 0 : Math.sin(t * ((Math.PI * 2) / 4) + i * 1.7) * 3 * Math.min(1, part.sep);
      rest.push(i * gap * part.sep);
      const z = i * gap * part.sep + float + part.lift * gap * 0.45 * turn;
      if (Math.abs(z) > 1e-4 || part.lift !== 0) isFlat = false;
      return z;
    });
    const idle = isFlat && this.#dim === 0 && parts.every((part) => part.glint < 0);
    if (idle && this.#wasIdle) {
      this.#drawCallouts([], [], 0);
      return;
    }
    this.#wasIdle = idle;
    const matrices: StackMatrix[] = [];
    const steadies: StackMatrix[] = [];
    parts.forEach((part, i) => {
      const layer = layers[i];
      const m = stackLayerMatrix(geo, base, zs[i]!);
      matrices.push(m);
      steadies.push(stackLayerMatrix(geo, steady, rest[i]!));
      let css: string;
      if (isFlat) {
        // Pixel-exact when flat: a plain 2D transform keeps text crisp.
        const s = flat.scale;
        const tx = flat.x - (geo.layerWidth * s) / 2;
        const ty = flat.y - (geo.layerHeight * s) / 2;
        css = s === 1 ? `translate(${Math.round(tx)}px, ${Math.round(ty)}px)` : `matrix(${num(s)},0,0,${num(s)},${num(tx)},${num(ty)})`;
      } else css = stackMatrixCss(m);
      const dim = i === this.#inspected ? 0 : this.#dim * 0.62;
      if (css !== part.css) {
        part.css = css;
        if (layer) layer.style.transform = css;
        part.plate.style.transform = css;
        part.cover.style.transform = css;
      }
      if (layer) layer.style.opacity = dim ? (1 - dim).toFixed(3) : '';
      const sheet = i === 0 ? 0 : sheets * clamp(part.sep * 1.6, 0, 1) * (1 - dim * 0.8);
      part.plate.style.opacity = Math.max(sheet, part.lift * turn).toFixed(3);
      part.hl.style.opacity = (part.lift * turn).toFixed(3);
      if (part.glint >= 0 && !this.reducedMotion) {
        const u = part.glint / GLINT_MS;
        const x = lerp(-0.65, 1.1, easeInOutSine(u)) * geo.layerWidth;
        part.band.style.transform = `translateX(${x.toFixed(1)}px) skewX(-14deg)`;
        part.band.style.opacity = (hump(u) * part.glintPower).toFixed(3);
      } else part.band.style.opacity = '0';
    });
    if (this.#floor && !this.#floor.hidden) {
      const fm = stackLayerMatrix(geo, base, -gap * 0.7 - 8);
      // The floor is 1.4× the layer: shift it so it stays centred under the stack.
      const centred = mul(fm, translate(-geo.layerWidth * 0.2, -geo.layerHeight * 0.2));
      this.#floor.style.transform = stackMatrixCss(centred);
      this.#floor.style.opacity = (turn * 0.95).toFixed(3);
    }
    this.#drawCallouts(matrices, steadies, turn);
  }

  /** `matrices`: the layers as drawn (leader-line anchors); `steadies`: the same without look-around, float or lift (label rows). */
  #drawCallouts(matrices: StackMatrix[], steadies: StackMatrix[], turn: number): void {
    const ctx = this.#ctx;
    const geo = this.#geo;
    const side = this.#callouts;
    const parts = this.#parts;
    if (ctx) {
      ctx.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0);
      ctx.clearRect(0, 0, geo.width, geo.height);
    }
    const visible = side !== 'none' && matrices.length === parts.length && turn > 0;
    const items = parts.map((part, i) => {
      const layer = this.#layers[i];
      const anchor = parseAnchor(layer?.getAttribute('data-anchor') ?? null) ?? this.#anchor;
      const [ax, ay] = visible ? stackProject(matrices[i]!, anchor[0] * geo.layerWidth, anchor[1] * geo.layerHeight) : [0, 0];
      const ry = visible ? stackProject(steadies[i]!, anchor[0] * geo.layerWidth, anchor[1] * geo.layerHeight)[1] : 0;
      // The base layer has nowhere to lift from: its callout follows the camera instead.
      const share = i === 0 ? clamp((turn - 0.55) / 0.45, 0, 1) : clamp((part.sep - 0.45) / 0.45, 0, 1);
      return { part, i, ax, ay, ry, line: share, alpha: clamp((share - 0.35) / 0.65, 0, 1), y: ry - part.mid };
    });
    if (visible) {
      // Stack the labels in anchor order without overlaps, inside the stage.
      const order = [...items].sort((a, b) => a.ry - b.ry);
      let bottom = -Infinity;
      for (const it of order) {
        it.y = Math.max(it.y, bottom + 4);
        bottom = it.y + it.part.h;
      }
      let top = geo.height - PAD;
      for (let k = order.length - 1; k >= 0; k--) {
        const it = order[k]!;
        it.y = Math.min(it.y, top - it.part.h);
        top = it.y - 4;
      }
      for (const it of order) it.y = Math.max(PAD * 0.5, it.y);
    }
    for (const it of items) {
      const { part } = it;
      const shown = visible && it.alpha > 0.01;
      const lx = side === 'left' ? PAD : geo.width - PAD - this.#colW;
      const slide = (1 - it.alpha) * 10 * (side === 'left' ? -1 : 1);
      const css = shown ? `translate(${(lx + slide).toFixed(1)}px, ${it.y.toFixed(1)}px)` : '';
      if (css && css !== part.tagCss) {
        part.tagCss = css;
        part.tag.style.transform = css;
      }
      part.tag.style.opacity = shown ? it.alpha.toFixed(3) : '0';
      const reachable = side !== 'none' && (shown || this.#state);
      const visibility = reachable ? 'visible' : 'hidden';
      if (part.tag.style.visibility !== visibility) part.tag.style.visibility = visibility;
      if (!ctx || !visible || it.line <= 0.01) continue;
      // Leader: anchor → elbow → label, drawn out from the anchor.
      const ly = it.y + part.mid;
      const ex = side === 'left' ? lx + part.w + 4 : lx - 4;
      const dir = side === 'left' ? -1 : 1;
      let kx = ex - dir * 22;
      if ((kx - it.ax) * dir < 6) kx = it.ax + dir * 6;
      const pts: Array<[number, number]> = [[it.ax, it.ay], [kx, ly], [ex, ly]];
      const lengths = [Math.hypot(kx - it.ax, ly - it.ay), Math.abs(ex - kx)];
      let budget = (lengths[0]! + lengths[1]!) * easeInOutSine(it.line);
      const active = it.i === this.#inspected;
      ctx.strokeStyle = active ? this.#colors.accent : this.#colors.line;
      ctx.lineWidth = active ? 1.5 : 1;
      ctx.globalAlpha = Math.min(1, it.line * 1.4) * (active || this.#dim < 0.01 ? 1 : 1 - this.#dim * 0.5);
      ctx.beginPath();
      ctx.moveTo(pts[0]![0], pts[0]![1]);
      for (let k = 0; k < 2 && budget > 0; k++) {
        const [x0, y0] = pts[k]!;
        const [x1, y1] = pts[k + 1]!;
        const len = lengths[k]!;
        const u = len > 0 ? Math.min(1, budget / len) : 1;
        ctx.lineTo(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u);
        budget -= len;
      }
      ctx.stroke();
      // Anchor: a dot in a ring.
      ctx.fillStyle = this.#colors.accent;
      ctx.beginPath();
      ctx.arc(it.ax, it.ay, active ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.#colors.accent;
      ctx.lineWidth = 1;
      ctx.globalAlpha *= 0.55;
      ctx.beginPath();
      ctx.arc(it.ax, it.ay, active ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-exploded-stack': ExplodedStackElement;
  }
  interface HTMLElementEventMap {
    'ane-stack-change': CustomEvent<{ exploded: boolean }>;
    'ane-stack-inspect': CustomEvent<{ index: number }>;
  }
}

/** Registers `<ane-exploded-stack>` (or a custom tag name). Safe to call more than once. */
export function defineExplodedStack(tag = 'ane-exploded-stack'): void {
  defineElement(tag, ExplodedStackElement);
}
