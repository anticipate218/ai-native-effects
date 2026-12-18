/**
 * WebGL2 renderer for `<ane-knit>`: one full-panel fragment shader draws stockinette fabric.
 *
 * Every stitch is a V of two slanted legs of yarn. A leg starts at the bottom of its cell, where it
 * comes out of the stitch below, and climbs past the top of its cell into the row above, where it
 * dives under that row's stitch. Each pixel looks at a 2 × 2 block of candidate stitches (8 legs),
 * keeps the two frontmost and shades them like round, twisted, slightly fuzzy yarn; the holes between
 * legs show the dark back of the fabric.
 *
 * Knitting is a front that moves through the stitches in knitting order: a stitch is pulled up out
 * of the one below (it grows from its bottom tip with a small overshoot), and unravelling plays that
 * backwards. The pointer magnifies and shades a dent (stitches stretch apart, the yarn stays thin)
 * and drags the fabric while pressed.
 */

export type RGB = [number, number, number];

/**
 * Shape of one leg of a stitch, in stitch widths (x) and row heights (y), relative to the bottom
 * centre (a) and the top of the cell (b); half width and the extra length at each end in stitch widths.
 */
export const GEO = { bottomX: 0.05, bottomY: 0.03, topX: 0.37, topY: -0.22, halfWidth: 0.16, extend: 0.06 } as const;

const VERT = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uChart;   // palette index per stitch (r = index / 3)
uniform vec2 uRes;          // canvas px
uniform vec2 uSize;         // CSS px
uniform vec2 uOrigin;       // CSS px of the top left corner of stitch (0, 0)
uniform vec2 uCell;         // stitch width and row height, CSS px
uniform ivec2 uGrid;        // columns, rows
uniform vec3 uPal[3];       // linear yarn colours: main, contrast, accent
uniform float uFrontier;    // knitting front, in stitches (knitting order)
uniform float uFrom;        // stitches before this one in knitting order are never touched
uniform float uWindow;      // stitches the front runs ahead while one stitch is pulled up
uniform vec4 uDent;         // pointer x, y (CSS px), radius (CSS px), press strength
uniform vec2 uPull;         // fabric dragged by the pointer (CSS px)
uniform float uFuzz;
uniform float uSeed;
out vec4 outColor;

const vec3 L = vec3(-0.42, -0.62, 0.66);   // soft light from the top left (y points down)

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 toSrgb(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }

int orderOf(ivec2 s) {
  int course = uGrid.y - 1 - s.y;
  return course * uGrid.x + ((course & 1) == 0 ? s.x : uGrid.x - 1 - s.x);
}
// 0 = not knitted yet (or unravelled), 1 = in place. Stitches just outside the panel follow the
// nearest stitch inside it.
float placed(ivec2 s) {
  s = clamp(s, ivec2(0), uGrid - 1);
  float o = float(orderOf(s));
  if (o < uFrom) return 1.0;
  return clamp((uFrontier - o) / uWindow, 0.0, 1.0);
}
float backOut(float t) {
  float x = t - 1.0;
  return 1.0 + 2.6 * x * x * x + 1.6 * x * x;
}

// The two frontmost legs at this pixel.
struct Leg { float z; float cov; float u; float v; vec2 t; float len; float rnd; int pal; };

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uSize / uRes);
  float px = uSize.x / uRes.x;

  // Pointer: a press magnifies the fabric around it (stitches pulled apart) and drags it along.
  vec2 dp = p - uDent.xy;
  float r2 = dot(dp, dp) / (uDent.z * uDent.z);
  float g = exp(-r2);
  float gp = exp(-r2 * 0.55);
  vec2 q = p - dp * (0.24 * uDent.w) * g - uPull * gp;
  // How much the fabric is stretched here: the yarn keeps its thickness while the loops open up.
  float stretch = sqrt(length(dFdx(q)) * length(dFdy(q))) / px;
  float thin = clamp(mix(1.0, stretch, 0.85), 0.55, 1.15);

  // Fibres poking out of the yarn: a ragged edge instead of a clean outline.
  float ragged = (noise(q * 1.35 + uSeed) - 0.5) * uFuzz * 1.4;
  vec2 f = (q - uOrigin) / uCell;
  ivec2 c = ivec2(floor(f));
  vec2 fr = fract(f);
  int nbx = fr.x < 0.5 ? -1 : 1;

  Leg front = Leg(-1.0, 0.0, 0.0, 0.0, vec2(0.0), 1.0, 0.0, 0);
  Leg back = front;
  float nearest = 1e3;   // distance to the closest leg edge (CSS px), for the fuzz and the holes
  int nearPal = 0;

  // Legs reach into the rows above and below: this row and its neighbours, this column and the nearer one.
  for (int k = 0; k < 6; k++) {
    ivec2 s = c + ivec2((k & 1) == 1 ? nbx : 0, k / 2 - 1);
    float pl = placed(s);
    if (pl <= 0.0) continue;
    vec2 sc = vec2(s);
    float rnd = hash12(sc + uSeed * 7.31);
    float rnd2 = hash12(sc.yx + 19.7 + uSeed);
    int pal = int(texelFetch(uChart, clamp(s, ivec2(0), uGrid - 1), 0).r * 3.0 + 0.5);
    vec2 tl = uOrigin + sc * uCell;
    float xc = tl.x + uCell.x * (0.5 + (rnd - 0.5) * 0.07);
    float yb = tl.y + uCell.y;
    // A new stitch grows out of the one below, from its bottom tip, with a little overshoot.
    float grow = max(backOut(pl), 0.001);
    vec2 tip = vec2(xc, yb + 0.12 * uCell.y);
    vec2 qs = tip + (q - tip) / grow;
    // Cheap bounds first: legs reach about half a stitch sideways, a third of a stitch above the cell
    // and a little below it (plus room for fuzz). Most pixels only need three or four stitches.
    vec2 rel = qs - vec2(xc, tl.y);
    float pad = (3.0 + 3.0 * uFuzz) / grow;
    if (abs(rel.x) > 0.55 * uCell.x + pad || rel.y < -0.3 * uCell.x - pad || rel.y > 0.88 * uCell.x + pad) continue;
    float hw = uCell.x * (${GEO.halfWidth.toFixed(3)} + (rnd2 - 0.5) * 0.024) * thin;
    for (int side = 0; side < 2; side++) {
      float sg = side == 0 ? -1.0 : 1.0;
      float lean = 1.0 + (rnd2 - 0.5) * 0.12;
      vec2 a = vec2(xc + sg * ${GEO.bottomX.toFixed(3)} * uCell.x, yb + ${GEO.bottomY.toFixed(3)} * uCell.y);
      vec2 b = vec2(xc + sg * ${GEO.topX.toFixed(3)} * uCell.x * lean, tl.y + ${GEO.topY.toFixed(3)} * uCell.y);
      vec2 m = 0.5 * (a + b);
      vec2 t = normalize(b - a);
      float hl = 0.5 * length(b - a) + ${GEO.extend.toFixed(3)} * uCell.x;
      vec2 d = qs - m;
      float u = dot(d, t) / hl;
      float v = dot(d, vec2(-t.y, t.x)) / (hw * (0.9 + 0.1 * u));
      float e = sqrt(u * u + v * v);
      float dist = (e - 1.0) * hw * grow + ragged;  // ~ CSS px outside the leg
      if (dist < nearest) { nearest = dist; nearPal = pal; }
      float cov = clamp(0.5 - dist / (px * 1.1), 0.0, 1.0) * smoothstep(0.0, 0.1, pl);
      if (cov <= 0.0) continue;
      // Lower ends come forward over the stitch below; upper ends dive under the next row.
      // A little per-stitch jitter breaks the tie where neighbouring legs mirror each other.
      float z = 0.55 - 0.45 * u + 0.25 * sqrt(max(1.0 - v * v, 0.0)) + (rnd2 - 0.5) * 0.08 * sg;
      Leg leg = Leg(z, cov, u, v * sg, t, hl, rnd + float(side) * 0.37, pal);
      if (z > front.z) { back = front; front = leg; }
      else if (z > back.z) { back = leg; }
    }
  }

  // Fabric behind the legs: present once the stitch of this cell (and the one above) is in place.
  float own = placed(c);
  float above = placed(c + ivec2(0, -1));
  float fabric = smoothstep(0.0, 0.25, own) * mix(smoothstep(0.0, 0.25, above), 1.0, smoothstep(0.15, 0.55, fr.y));
  vec3 yarnNear = uPal[nearPal];
  float hole = smoothstep(0.0, 2.2, nearest);
  vec3 col = yarnNear * mix(0.28, 0.1, hole) * (0.8 + 0.4 * noise(q * 0.45));
  float alpha = fabric;

  // Fuzz: stray fibres in a soft halo around the legs.
  if (uFuzz > 0.0 && nearest > 0.0) {
    float fib = noise(q * vec2(1.7, 0.6) + uSeed) * noise(q * vec2(0.5, 1.9) - uSeed);
    float halo = uFuzz * (1.0 - smoothstep(0.0, 1.5 + 2.5 * uFuzz, nearest)) * smoothstep(0.08, 0.5, fib);
    col = mix(col, yarnNear * 0.62, halo * 0.8);
    alpha = max(alpha, halo * 0.85 * max(own, 0.0));
  }

  for (int layer = 1; layer >= 0; layer--) {
    Leg lg = back;
    if (layer == 0) lg = front;
    if (lg.cov <= 0.0) continue;
    vec3 yarn = uPal[lg.pal] * (0.95 + 0.1 * lg.rnd);
    // Round yarn: the normal follows the cross-section; the top end dives into the fabric.
    vec2 across = vec2(-lg.t.y, lg.t.x);
    float h = sqrt(max(1.0 - lg.v * lg.v, 0.0));
    vec3 n = normalize(vec3(across * lg.v * 0.95 + lg.t * 0.3 * max(lg.u, 0.0), h + 0.2));
    float diff = max((dot(n, normalize(L)) + 0.3) / 1.3, 0.0);
    float ao = mix(1.0, 0.42, smoothstep(0.1, 1.0, lg.u)) * mix(1.0, 0.72, smoothstep(0.55, 1.0, -lg.u));
    // Plies twisted around each other: slanted grooves along the leg, plus fine fibres.
    float along = lg.u * lg.len;
    float ply = sin(6.2832 * (along / (uCell.x * 0.21) + lg.v * 0.7 + lg.rnd * 3.0));
    float groove = mix(0.78, 1.0, smoothstep(-0.6, 0.5, ply));
    float fibre = mix(0.9, 1.07, noise(vec2(along * 0.9, lg.v * 6.0) + lg.rnd * 40.0));
    float sheen = pow(max(dot(reflect(-normalize(L), n), vec3(0.0, 0.0, 1.0)), 0.0), 10.0) * 0.07;
    vec3 shaded = yarn * (0.3 + 0.86 * diff) * ao * groove * fibre + sheen;
    col = mix(col, shaded, lg.cov);
    alpha = mix(alpha, 1.0, lg.cov);
  }

  // The press: shade the dent like a soft hollow in the wool.
  if (uDent.w > 0.0) {
    vec2 grad = dp * (uDent.w * 10.0 * g * 2.0 / (uDent.z * uDent.z));
    vec3 nd = normalize(vec3(grad, 1.0));
    float lit = dot(nd, normalize(L)) / normalize(L).z;
    col *= clamp(lit, 0.55, 1.35) * (1.0 - 0.3 * uDent.w * g);
  }
  // Large, soft unevenness of the fabric.
  col *= 0.94 + 0.09 * noise(q / 170.0 + uSeed);

  outColor = vec4(toSrgb(col) * alpha, alpha);
}`;

const UNIFORMS = ['uChart', 'uRes', 'uSize', 'uOrigin', 'uCell', 'uGrid', 'uPal', 'uFrontier', 'uFrom', 'uWindow', 'uDent', 'uPull', 'uFuzz', 'uSeed'] as const;

type Locations = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

export interface KnitFrame {
  /** Element size in CSS px. */
  width: number;
  height: number;
  /** CSS px of the top left corner of the first stitch. */
  origin: [number, number];
  /** Stitch width and row height, CSS px. */
  cell: [number, number];
  cols: number;
  rows: number;
  /** Linear yarn colours: main, contrast, accent. */
  palette: [RGB, RGB, RGB];
  frontier: number;
  from: number;
  window: number;
  /** Pointer x, y, radius (CSS px) and press strength (0 = no dent). */
  dent: [number, number, number, number];
  pull: [number, number];
  fuzz: number;
  seed: number;
}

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

export class KnitRenderer {
  readonly gl: WebGL2RenderingContext;
  /** A software rasteriser (SwiftShader, llvmpipe…): start at a lower resolution. */
  readonly software: boolean;
  #program: WebGLProgram;
  #loc: Locations;
  #vao: WebGLVertexArrayObject;
  #chart: WebGLTexture;
  #chartSize: [number, number] = [0, 0];

  static create(canvas: HTMLCanvasElement): KnitRenderer | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    } catch {
      return null;
    }
    if (!gl) return null;
    try {
      return new KnitRenderer(gl);
    } catch (error) {
      console.warn('[ai-native-effects] knit: WebGL setup failed, using the fallback.', error);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
    this.#program = compile(gl, VERT, FRAG);
    this.#loc = {} as Locations;
    for (const name of UNIFORMS) this.#loc[name] = gl.getUniformLocation(this.#program, name);
    this.#vao = gl.createVertexArray();
    this.#chart = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#chart);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  }

  /** Uploads a chart: palette indices (0–2) per stitch, row-major from the top row. */
  setChart(cells: Uint8Array, cols: number, rows: number): void {
    const gl = this.gl;
    const data = new Uint8Array(cells.length);
    for (let k = 0; k < cells.length; k++) data[k] = Math.round((cells[k]! / 3) * 255);
    gl.bindTexture(gl.TEXTURE_2D, this.#chart);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cols, rows, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    this.#chartSize = [cols, rows];
  }

  get chartSize(): [number, number] {
    return this.#chartSize;
  }

  render(f: KnitFrame): void {
    const gl = this.gl;
    const l = this.#loc;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    gl.useProgram(this.#program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#chart);
    gl.uniform1i(l.uChart, 0);
    gl.uniform2f(l.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(l.uSize, f.width, f.height);
    gl.uniform2f(l.uOrigin, ...f.origin);
    gl.uniform2f(l.uCell, ...f.cell);
    gl.uniform2i(l.uGrid, f.cols, f.rows);
    gl.uniform3fv(l.uPal, f.palette.flat());
    gl.uniform1f(l.uFrontier, f.frontier);
    gl.uniform1f(l.uFrom, f.from);
    gl.uniform1f(l.uWindow, Math.max(1, f.window));
    gl.uniform4f(l.uDent, ...f.dent);
    gl.uniform2f(l.uPull, ...f.pull);
    gl.uniform1f(l.uFuzz, f.fuzz);
    gl.uniform1f(l.uSeed, f.seed % 97);
    gl.bindVertexArray(this.#vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.#chart);
    gl.deleteProgram(this.#program);
    gl.deleteVertexArray(this.#vao);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
