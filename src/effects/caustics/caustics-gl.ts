import { MAX_WAVES, type RGB } from './caustics-model';

/**
 * WebGL2 renderer for `<ane-caustics>`. Three passes per frame:
 *
 * 1. **Ripples** (only while there are any): a height field of the water surface, in CSS px, on a
 *    coarse grid (one texel per 4 CSS px), stepped at 60 Hz with a damped wave equation. Pointer
 *    wakes, splashes and rain drops press cosine-shaped dimples into it; the grid edges reflect
 *    waves like pool walls (open water absorbs them in a sponge layer instead).
 * 2. **Caustics**: a dense triangle mesh laid over the water surface. Every vertex refracts the
 *    sunlight through the local surface normal (ambient swell + ripples) down to the floor; each
 *    triangle then adds `area before / area after` to a light texture with additive blending, so
 *    light that converges builds bright lines and light that spreads leaves the floor darker.
 * 3. **Composite**: each pixel refracts the view ray through the surface to find the floor point
 *    it sees (the tiles wobble), lights it with the caustics, filters it through the water colour
 *    and adds a faint sky sheen and the sun glints of the steepest ripples.
 */

export const MAX_IMPULSES = 24;
/** CSS px per ripple-simulation texel. */
export const SIM_TEXEL = 4;
/** Widest ripple grid; larger elements use coarser texels. */
export const SIM_MAX = 640;
/** Simulation steps per second. */
export const SIM_HZ = 60;
/** Velocity damping per simulation step: ripples fade within about three seconds. */
export const SIM_DAMP = 0.984;
/**
 * Stronger damping for the last faint traces (below FADE_AMP CSS px): caustics magnify even tiny
 * ripples, so they are faded out over a fifth of a second instead of being cut off.
 */
export const FADE_DAMP = 0.9;
export const FADE_AMP = 0.06;
/**
 * The glitter is lit from a lower angle than the caustics (about 31° from overhead, top left), so
 * only steep facets (ripple rings, wave crests) flash instead of a broad glare across the water.
 */
const GLINT: RGB = (() => {
  const v: RGB = [-0.35, -0.5, 1];
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
})();
/**
 * The floor seen through the water is displaced as if it were this fraction of the light's depth:
 * deep enough water to focus crisp caustics, without the tiles melting under the swell.
 */
export const VIEW_DEPTH = 0.55;
/** Brightest a single caustics triangle may get (avoids infinite focus spikes). */
const MAX_FOCUS = 9;

const FULL_VERT = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** Surface slope (dh/dx, dh/dy) at a point in CSS px: analytic swell plus the ripple grid. */
const SURFACE = /* glsl */ `
uniform sampler2D uSim;
uniform vec2 uSimSize;      // texels
uniform float uSimTexel;    // CSS px per texel
uniform float uSimOn;
uniform vec4 uWave[${MAX_WAVES}]; // kx, ky (rad per CSS px), amplitude (CSS px), phase
vec2 slope(vec2 p) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    vec4 w = uWave[i];
    g += w.z * w.xy * cos(dot(w.xy, p) + w.w);
  }
  if (uSimOn > 0.5) {
    vec2 uv = p / (uSimSize * uSimTexel);
    vec2 e = 1.0 / uSimSize;
    float hx = textureLod(uSim, uv + vec2(e.x, 0.0), 0.0).r - textureLod(uSim, uv - vec2(e.x, 0.0), 0.0).r;
    float hy = textureLod(uSim, uv + vec2(0.0, e.y), 0.0).r - textureLod(uSim, uv - vec2(0.0, e.y), 0.0).r;
    g += vec2(hx, hy) / (2.0 * uSimTexel);
  }
  return g;
}`;

const SIM_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uState;   // r: height (CSS px), g: velocity (CSS px per step)
uniform ivec2 uSize;
uniform vec4 uImp[${MAX_IMPULSES}];  // segment x0, y0, x1, y1 (texels, rows top to bottom)
uniform vec2 uImpS[${MAX_IMPULSES}]; // radius (texels), depth (CSS px; negative presses down)
uniform int uImpCount;
uniform float uDamp;
uniform float uOpen;        // 1 = open water: a sponge layer absorbs waves at the edges
out vec4 outColor;
float capsule(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 hi = uSize - 1;
  vec2 s = texelFetch(uState, c, 0).rg;
  // Clamped neighbours: the edges reflect waves like the walls of a pool.
  float sum = texelFetch(uState, min(c + ivec2(1, 0), hi), 0).r
            + texelFetch(uState, max(c - ivec2(1, 0), ivec2(0)), 0).r
            + texelFetch(uState, min(c + ivec2(0, 1), hi), 0).r
            + texelFetch(uState, max(c - ivec2(0, 1), ivec2(0)), 0).r;
  // Leapfrog wave equation, Courant number^2 = 0.475 (stable below 0.5).
  float v = (s.g + (sum * 0.25 - s.r) * 1.9) * uDamp;
  if (uOpen > 0.5) {
    ivec2 e = min(c, hi - c);
    v *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 10.0, float(min(e.x, e.y))));
  }
  float h = s.r + v;
  vec2 p = gl_FragCoord.xy;
  for (int i = 0; i < ${MAX_IMPULSES}; i++) {
    if (i >= uImpCount) break;
    float r = uImpS[i].x;
    float d = capsule(p, uImp[i].xy, uImp[i].zw);
    if (d < r) h += uImpS[i].y * (0.5 + 0.5 * cos(3.14159265 * d / r));
  }
  outColor = vec4(h, v, 0.0, 1.0);
}`;

const CAUSTICS_VERT = /* glsl */ `#version 300 es
precision highp float;
${SURFACE}
uniform int uCols;          // vertices per mesh row
uniform vec2 uOrigin;       // CSS px of the first vertex
uniform vec2 uCell;         // CSS px between vertices
uniform vec2 uSize;         // CSS px of the floor (the element)
uniform vec3 uLight;        // direction the sunlight travels (z < 0)
uniform float uDepth;       // CSS px
uniform float uWalls;
out vec2 vFlat;
out float vEdge;
void main() {
  int i = gl_VertexID % uCols;
  int j = gl_VertexID / uCols;
  vec2 p = uOrigin + vec2(float(i), float(j)) * uCell;
  // Light enters only inside the walls; a few px of penumbra keep the wall shadow soft.
  float wall = min(min(p.x, p.y), min(uSize.x - p.x, uSize.y - p.y));
  vEdge = uWalls > 0.5 ? smoothstep(0.0, 9.0, wall) : 1.0;
  vec3 n = normalize(vec3(-slope(p), 1.0));
  vec3 t = refract(uLight, n, 0.75);
  vec3 t0 = refract(uLight, vec3(0.0, 0.0, 1.0), 0.75);
  vec2 hit = p + t.xy * (uDepth / max(-t.z, 0.25));
  // Where this bit of light would land on flat water: the reference area for the focus ratio.
  vFlat = p + t0.xy * (uDepth / -t0.z);
  gl_Position = vec4(hit / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;

const CAUSTICS_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vFlat;
in float vEdge;
uniform float uTexel;       // CSS px per caustics texel
out vec4 outColor;
void main() {
  // The triangle is rasterised where its light lands, so one texel spans uTexel CSS px of the
  // landed triangle; vFlat's derivatives give the area that light covered on flat water.
  vec2 a = dFdx(vFlat), b = dFdy(vFlat);
  float focus = abs(a.x * b.y - a.y * b.x) / (uTexel * uTexel);
  outColor = vec4(min(focus, ${MAX_FOCUS.toFixed(1)}) * vEdge, 0.0, 0.0, 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */ `#version 300 es
precision highp float;
${SURFACE}
uniform sampler2D uFloor;
uniform sampler2D uCaustics;
uniform vec2 uRes;          // canvas px
uniform vec2 uSize;         // CSS px
uniform float uDepth;       // apparent depth for the view (the eye judges water shallower than it is)
uniform vec3 uWater;        // linear transmittance over a white floor
uniform vec3 uSun;          // unit vector towards the light that makes the glitter
uniform vec3 uSunColor;     // linear
uniform float uLight;       // caustics strength
uniform float uGlints;
uniform float uWalls;       // 1 = pool walls (shade the floor along the edges)
uniform float uCausticGain; // undoes the scale of 8-bit caustics
uniform vec2 uLightTexel;   // 1 / caustics texture size
out vec4 outColor;

vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(c, vec3(1.0 / 2.2)); }
vec2 hash22(vec2 q) {
  vec3 a = fract(vec3(q.xyx) * vec3(0.1031, 0.1030, 0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.xx + a.yz) * a.zy);
}
// Linear up to 0.8, then a soft roll-off to 1: the water colour stays exact, caustics glow.
vec3 shoulder(vec3 c) {
  vec3 over = max(c - 0.8, 0.0);
  return min(c, vec3(0.8)) + 0.2 * (1.0 - exp(-over / 0.2));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uSize / uRes);
  vec2 g = slope(p);
  vec3 n = normalize(vec3(-g, 1.0));
  // Looking straight down: the floor point seen through this bit of surface.
  vec3 t = refract(vec3(0.0, 0.0, -1.0), n, 0.75);
  vec2 f = p + t.xy * (uDepth / max(-t.z, 0.25));
  vec2 uv = f / uSize;
  vec3 albedo = toLinear(texture(uFloor, uv).rgb);
  // A small tent filter hides the facets of the light mesh without softening the lines much.
  vec2 o = uLightTexel * 0.6;
  float focus = 0.25 * uCausticGain * (texture(uCaustics, uv + o).r + texture(uCaustics, uv - o).r
    + texture(uCaustics, uv + vec2(o.x, -o.y)).r + texture(uCaustics, uv + vec2(-o.x, o.y)).r);

  // Sky light plus the focused sun, normalised so flat water over a white floor shows uWater exactly.
  float sun = 0.68 * uLight;
  vec3 light = (vec3(0.3) + uSunColor * focus * sun) / (0.3 + sun);
  vec3 col = albedo * light * uWater;

  if (uWalls > 0.5) {
    float d = min(min(p.x, p.y), min(uSize.x - p.x, uSize.y - p.y));
    col *= mix(0.78, 1.0, smoothstep(0.0, 40.0, d));
  }

  // Surface: a faint sky sheen on the slopes, and sun glitter where tiny facets catch the sun.
  float tilt = 1.0 - n.z;
  col += vec3(0.55, 0.72, 0.8) * (0.008 + 2.2 * tilt);
  if (uGlints > 0.0) {
    // Glitter only where the swell already leans towards the sun; tiny facets in those patches flash.
    float base = max(dot(reflect(vec3(0.0, 0.0, -1.0), n), uSun), 0.0);
    float facing = pow(base, 60.0);
    if (facing > 0.002) {
      vec2 cell = floor(p / 5.0);
      vec2 jit = hash22(cell) - 0.5;
      vec3 ng = normalize(vec3(-(g + jit * 0.07), 1.0));
      float s = max(dot(reflect(vec3(0.0, 0.0, -1.0), ng), uSun), 0.0);
      float spot = 1.0 - smoothstep(0.3, 1.5, length(fract(p / 5.0) * 5.0 - 2.5 - jit * 1.6));
      col += uSunColor * uGlints * (pow(s, 1800.0) * 6.0 * spot + facing * 0.06);
    }
  }

  // Bright light spills into all channels, then rolls off towards white instead of clipping.
  float peak = max(max(col.r, col.g), col.b);
  col += max(peak - 0.75, 0.0) * 0.8;
  outColor = vec4(toSrgb(shoulder(col)), 1.0);
}`;

const SIM_UNIFORMS = ['uState', 'uSize', 'uImp', 'uImpS', 'uImpCount', 'uDamp', 'uOpen'] as const;
const SURFACE_UNIFORMS = ['uSim', 'uSimSize', 'uSimTexel', 'uSimOn', 'uWave'] as const;
const CAUSTICS_UNIFORMS = [...SURFACE_UNIFORMS, 'uCols', 'uOrigin', 'uCell', 'uSize', 'uLight', 'uDepth', 'uWalls', 'uTexel'] as const;
const COMPOSITE_UNIFORMS = [
  ...SURFACE_UNIFORMS, 'uFloor', 'uCaustics', 'uRes', 'uSize', 'uDepth', 'uWater', 'uSun', 'uSunColor', 'uLight', 'uGlints', 'uWalls', 'uCausticGain', 'uLightTexel',
] as const;

/** A ripple impulse in CSS px: segment x0, y0, x1, y1, radius, depth (negative presses the water down). */
export type Impulse = [number, number, number, number, number, number];

export interface WaterFrame {
  /** Element size in CSS px. */
  width: number;
  height: number;
  /** Per-train wave vector, amplitude and current phase: `[kx, ky, amp, phase]` × MAX_WAVES. */
  waves: Float32Array;
  /** Ripple simulation steps to run this frame (impulses go into the first). */
  steps: number;
  /** Velocity damping per step (SIM_DAMP, or FADE_DAMP while the last traces fade). */
  damp: number;
  impulses: Impulse[];
  /** Water depth in CSS px. */
  depth: number;
  /** Direction the sunlight travels (unit, z < 0). */
  light: RGB;
  sunColor: RGB;
  /** Linear transmittance of the water over a white floor. */
  water: RGB;
  caustics: number;
  glints: number;
  walls: boolean;
  /** Caustics texels per CSS px. */
  causticScale: number;
}

/** Most texels in the caustics texture and most vertices in the light mesh (big heroes get coarser). */
export const MAX_LIGHT_TEXELS = 900_000;
export const MAX_MESH_VERTICES = 260_000;

/**
 * Caustics texture size and light-mesh spacing for an element of `width` × `height` CSS px:
 * `scale` texels per CSS px (capped by MAX_LIGHT_TEXELS); mesh cells of 1.6 texels, coarser when
 * the mesh would pass MAX_MESH_VERTICES; with open edges the mesh reaches past the element so
 * light also comes in from outside.
 */
export function causticsLayout(width: number, height: number, scale: number, depth: number, walls: boolean): { lw: number; lh: number; cell: number; margin: number } {
  const area = Math.max(1, width * height);
  const cs = Math.min(scale, Math.sqrt(MAX_LIGHT_TEXELS / area));
  const lw = Math.max(2, Math.round(width * cs));
  const lh = Math.max(2, Math.round(height * cs));
  const margin = walls ? 0 : Math.min(240, depth * 0.35 + 24);
  const meshArea = (width + margin * 2) * (height + margin * 2);
  const cell = Math.max((width / lw) * 1.6, Math.sqrt(meshArea / MAX_MESH_VERTICES));
  return { lw, lh, cell, margin };
}

type Target = { tex: WebGLTexture; fb: WebGLFramebuffer };
type Locations<T extends readonly string[]> = Record<T[number], WebGLUniformLocation | null>;

function compile(gl: WebGL2RenderingContext, vert: string, frag: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('createShader failed');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(program)}`);
  return program;
}

function locate<T extends readonly string[]>(gl: WebGL2RenderingContext, program: WebGLProgram, names: T): Locations<T> {
  const out = {} as Locations<T>;
  for (const name of names) out[name as T[number]] = gl.getUniformLocation(program, name);
  return out;
}

export class CausticsRenderer {
  readonly gl: WebGL2RenderingContext;
  /** A software rasteriser (SwiftShader, llvmpipe…): start at a lower resolution. */
  readonly software: boolean;
  /** Float render targets are available, so the ripple simulation runs. */
  readonly ripples: boolean;
  #sim: WebGLProgram;
  #caustics: WebGLProgram;
  #composite: WebGLProgram;
  #ls: Locations<typeof SIM_UNIFORMS>;
  #lc: Locations<typeof CAUSTICS_UNIFORMS>;
  #lo: Locations<typeof COMPOSITE_UNIFORMS>;
  #vao: WebGLVertexArrayObject;
  #mesh: WebGLVertexArrayObject;
  #indices: WebGLBuffer;
  #meshKey = '';
  #meshCount = 0;
  #floor: WebGLTexture;
  #state: [Target, Target] | null = null;
  #cur = 0;
  #simSize: [number, number] = [0, 0];
  #simTexel = SIM_TEXEL;
  #light: Target | null = null;
  #lightSize: [number, number] = [0, 0];

  static create(canvas: HTMLCanvasElement): CausticsRenderer | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    } catch {
      return null;
    }
    if (!gl) return null;
    try {
      return new CausticsRenderer(gl);
    } catch (error) {
      console.warn('[ai-native-effects] caustics: WebGL setup failed, using the fallback.', error);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
    this.ripples = !!gl.getExtension('EXT_color_buffer_float');
    this.#sim = compile(gl, FULL_VERT, SIM_FRAG);
    this.#caustics = compile(gl, CAUSTICS_VERT, CAUSTICS_FRAG);
    this.#composite = compile(gl, FULL_VERT, COMPOSITE_FRAG);
    this.#ls = locate(gl, this.#sim, SIM_UNIFORMS);
    this.#lc = locate(gl, this.#caustics, CAUSTICS_UNIFORMS);
    this.#lo = locate(gl, this.#composite, COMPOSITE_UNIFORMS);
    this.#vao = gl.createVertexArray();
    this.#mesh = gl.createVertexArray();
    this.#indices = gl.createBuffer();
    this.#floor = this.#texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([236, 244, 242, 255]));
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  #texture(filter: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  #target(width: number, height: number, float: boolean): Target {
    const gl = this.gl;
    const tex = this.#texture(gl.LINEAR);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb };
  }

  #drop(target: Target | null): void {
    if (!target) return;
    this.gl.deleteFramebuffer(target.fb);
    this.gl.deleteTexture(target.tex);
  }

  /** Uploads the painted floor (or a CORS image already fitted to the element). */
  setFloor(source: TexImageSource): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#floor);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Ripple grid size in texels and CSS px per texel. */
  get simulation(): { width: number; height: number; texel: number } {
    return { width: this.#simSize[0], height: this.#simSize[1], texel: this.#simTexel };
  }

  /** Sizes the ripple grid for an element of `width` × `height` CSS px (flat water after a resize). */
  resize(width: number, height: number): void {
    if (!this.ripples) return;
    const texel = Math.max(SIM_TEXEL, width / SIM_MAX);
    const sw = Math.max(2, Math.ceil(width / texel));
    const sh = Math.max(2, Math.ceil(height / texel));
    if (this.#state && sw === this.#simSize[0] && sh === this.#simSize[1]) return;
    this.#drop(this.#state?.[0] ?? null);
    this.#drop(this.#state?.[1] ?? null);
    this.#state = [this.#target(sw, sh, true), this.#target(sw, sh, true)];
    this.#cur = 0;
    this.#simSize = [sw, sh];
    this.#simTexel = texel;
  }

  /** Flattens the water (both ripple buffers to zero). */
  calm(): void {
    const gl = this.gl;
    for (const t of this.#state ?? []) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  #ensureLight(width: number, height: number): void {
    if (this.#light && width === this.#lightSize[0] && height === this.#lightSize[1]) return;
    this.#drop(this.#light);
    this.#light = this.#target(width, height, this.ripples);
    this.#lightSize = [width, height];
  }

  #ensureMesh(cols: number, rows: number): void {
    const key = `${cols}x${rows}`;
    if (key === this.#meshKey) return;
    const gl = this.gl;
    const cells = (cols - 1) * (rows - 1);
    const index = new Uint32Array(cells * 6);
    let k = 0;
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = j * cols + i;
        index[k++] = a;
        index[k++] = a + 1;
        index[k++] = a + cols;
        index[k++] = a + 1;
        index[k++] = a + cols + 1;
        index[k++] = a + cols;
      }
    }
    gl.bindVertexArray(this.#mesh);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.#indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.#meshKey = key;
    this.#meshCount = index.length;
  }

  #surface(l: Locations<typeof SURFACE_UNIFORMS>, f: WaterFrame, unit: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.#state ? this.#state[this.#cur]!.tex : null);
    gl.uniform1i(l.uSim, unit);
    gl.uniform2f(l.uSimSize, Math.max(1, this.#simSize[0]), Math.max(1, this.#simSize[1]));
    gl.uniform1f(l.uSimTexel, this.#simTexel);
    gl.uniform1f(l.uSimOn, this.#state ? 1 : 0);
    gl.uniform4fv(l.uWave, f.waves);
  }

  render(f: WaterFrame): void {
    const gl = this.gl;
    gl.disable(gl.BLEND);

    // 1. Ripples.
    if (this.#state && f.steps > 0) {
      const [sw, sh] = this.#simSize;
      const k = 1 / this.#simTexel;
      const imp = new Float32Array(MAX_IMPULSES * 4);
      const impS = new Float32Array(MAX_IMPULSES * 2);
      gl.useProgram(this.#sim);
      gl.bindVertexArray(this.#vao);
      gl.viewport(0, 0, sw, sh);
      const l = this.#ls;
      gl.uniform2i(l.uSize, sw, sh);
      gl.uniform1f(l.uDamp, f.damp);
      gl.uniform1f(l.uOpen, f.walls ? 0 : 1);
      gl.uniform1i(l.uState, 0);
      gl.activeTexture(gl.TEXTURE0);
      const chunks = Math.max(1, Math.ceil(f.impulses.length / MAX_IMPULSES));
      const passes = Math.max(f.steps, chunks);
      for (let s = 0; s < passes; s++) {
        const part = f.impulses.slice(s * MAX_IMPULSES, (s + 1) * MAX_IMPULSES);
        part.forEach((p, i) => {
          imp.set([p[0] * k, p[1] * k, p[2] * k, p[3] * k], i * 4);
          impS.set([Math.max(1.5, p[4] * k), p[5]], i * 2);
        });
        gl.uniform4fv(l.uImp, imp);
        gl.uniform2fv(l.uImpS, impS);
        gl.uniform1i(l.uImpCount, part.length);
        const src = this.#state[this.#cur]!;
        const dst = this.#state[1 - this.#cur]!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.#cur = 1 - this.#cur;
      }
    }

    // 2. Caustics: refract a mesh of light onto the floor, adding up how much it converges.
    const { lw, lh, cell, margin } = causticsLayout(f.width, f.height, f.causticScale, f.depth, f.walls);
    this.#ensureLight(lw, lh);
    const texel = f.width / lw;
    const cols = Math.ceil((f.width + margin * 2) / cell) + 1;
    const rows = Math.ceil((f.height + margin * 2) / cell) + 1;
    this.#ensureMesh(cols, rows);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#light!.fb);
    gl.viewport(0, 0, lw, lh);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.#caustics);
    const lc = this.#lc;
    this.#surface(lc, f, 0);
    gl.uniform1i(lc.uCols, cols);
    gl.uniform2f(lc.uOrigin, -margin, -margin);
    gl.uniform2f(lc.uCell, (f.width + margin * 2) / (cols - 1), (f.height + margin * 2) / (rows - 1));
    gl.uniform2f(lc.uSize, f.width, f.height);
    gl.uniform3f(lc.uLight, ...f.light);
    gl.uniform1f(lc.uDepth, f.depth);
    gl.uniform1f(lc.uWalls, f.walls ? 1 : 0);
    // 8-bit light targets store a scaled focus (the composite scales it back).
    gl.uniform1f(lc.uTexel, this.ripples ? texel : texel * Math.sqrt(MAX_FOCUS));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.#mesh);
    gl.drawElements(gl.TRIANGLES, this.#meshCount, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND);

    // 3. Composite.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.#composite);
    const lo = this.#lo;
    this.#surface(lo, f, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.#floor);
    gl.uniform1i(lo.uFloor, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.#light!.tex);
    gl.uniform1i(lo.uCaustics, 2);
    gl.uniform2f(lo.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(lo.uSize, f.width, f.height);
    gl.uniform1f(lo.uDepth, f.depth * VIEW_DEPTH);
    gl.uniform3f(lo.uWater, ...f.water);
    gl.uniform3f(lo.uSun, ...GLINT);
    gl.uniform3f(lo.uSunColor, ...f.sunColor);
    gl.uniform1f(lo.uLight, f.caustics);
    gl.uniform1f(lo.uGlints, f.glints);
    gl.uniform1f(lo.uWalls, f.walls ? 1 : 0);
    gl.uniform1f(lo.uCausticGain, this.ripples ? 1 : MAX_FOCUS);
    gl.uniform2f(lo.uLightTexel, 1 / lw, 1 / lh);
    gl.bindVertexArray(this.#vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    this.#drop(this.#state?.[0] ?? null);
    this.#drop(this.#state?.[1] ?? null);
    this.#drop(this.#light);
    this.#state = null;
    this.#light = null;
    gl.deleteTexture(this.#floor);
    gl.deleteBuffer(this.#indices);
    gl.deleteProgram(this.#sim);
    gl.deleteProgram(this.#caustics);
    gl.deleteProgram(this.#composite);
    gl.deleteVertexArray(this.#vao);
    gl.deleteVertexArray(this.#mesh);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
