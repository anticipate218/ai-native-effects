import { compileProgram, SCENE_FRAG } from '../scan-reveal/scan-gl';

/**
 * WebGL2 renderer for `<ane-halftone-reveal>`. No dependencies.
 *
 * One full-canvas triangle. The picture is cover-fitted to the canvas and split into a rotated
 * grid; every cell samples the average colour under it (a mip level sized to the cell) and draws
 * one dot, line or square whose area follows the tone. The reveal value `m` (global progress, or
 * a soft spot under the pointer) is evaluated at each cell centre so a whole dot changes at once:
 * dots swell until they merge, their ink turns into the cell's own colour (a coarse mosaic), and
 * the mosaic finally resolves into the full-resolution picture. The `cmyk` ink overprints four
 * screens at classic angles on paper; when revealed each screen melts into continuous tone.
 */

const FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec2 uRes;        // buffer px
uniform vec2 uImg;        // image texels
uniform float uCell;      // grid pitch, buffer px
uniform float uAngle;     // radians
uniform int uShape;       // 0 dot, 1 line, 2 square
uniform int uInk;         // 0 mono, 1 duotone, 2 color, 3 cmyk
uniform float uSoft;      // 0..1
uniform vec3 uBg;
uniform vec3 uInk1;
uniform vec3 uInk2;
uniform float uProgress;  // 0..1
uniform vec4 uFocus;      // x, y (buffer px, top-left), radius (buffer px), strength 0..1
uniform float uMaxLod;
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec2 coverUv(vec2 frag) {
  vec2 uv = frag / uRes;
  float ar = uRes.x / uRes.y;
  float ir = uImg.x / uImg.y;
  if (ar > ir) uv.y = (uv.y - 0.5) * ir / ar + 0.5;
  else uv.x = (uv.x - 0.5) * ar / ir + 0.5;
  return uv;
}

float cellLod() {
  float s = max(uRes.x / uImg.x, uRes.y / uImg.y); // buffer px per texel
  return clamp(log2(max(uCell / s, 1.0)), 0.0, uMaxLod);
}

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

float reveal(vec2 p) {
  float local = uFocus.w * (1.0 - smoothstep(uFocus.z * 0.35, uFocus.z, length(p - uFocus.xy)));
  return clamp(max(uProgress, local), 0.0, 1.0);
}

struct Cell { vec2 local; vec2 center; };

Cell cellAt(vec2 p, float a) {
  mat2 r = rot(a);
  vec2 q = r * p / uCell;
  vec2 i = floor(q);
  Cell c;
  c.local = q - i - 0.5;                       // -0.5..0.5, cell units
  c.center = transpose(r) * ((i + 0.5) * uCell); // back to buffer px
  return c;
}

float shapeDist(vec2 l) {
  if (uShape == 1) return abs(l.y);
  if (uShape == 2) return max(abs(l.x), abs(l.y));
  return length(l);
}

// Radius (cell units) for coverage c; slightly oversized at c = 1 so full cells close up.
float shapeRadius(float c) {
  if (uShape == 1) return c * 0.52;
  if (uShape == 2) return sqrt(c) * 0.52;
  return sqrt(c / 3.14159) * mix(1.0, 1.3, c * c);
}

float ink(vec2 local, float c, float w) {
  if (c <= 0.002) return 0.0;
  float r = shapeRadius(clamp(c, 0.0, 1.0));
  return 1.0 - smoothstep(r - w, r + w, shapeDist(local));
}

vec4 toCmyk(vec3 c) {
  float k = 1.0 - max(max(c.r, c.g), c.b);
  float d = max(1.0 - k, 1e-4);
  return vec4((1.0 - c - k) / d, k);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y); // top-left origin, buffer px
  float lod = cellLod();
  vec3 full = texture(uImage, coverUv(p)).rgb;
  float w = (1.0 + uSoft * uCell * 0.35) / uCell; // edge half-width, cell units
  float mp = reveal(p);
  vec3 col;

  if (uInk == 3) {
    float angles[4] = float[4](0.2618, 1.3090, 0.0, 0.7854);
    vec3 inks[4] = vec3[4](vec3(0.0, 0.68, 0.94), vec3(0.93, 0.0, 0.55), vec3(1.0, 0.93, 0.0), vec3(0.11, 0.11, 0.13));
    vec4 tone = toCmyk(textureLod(uImage, coverUv(p), lod * 0.5).rgb);
    vec3 layer = uBg;
    for (int k = 0; k < 4; k++) {
      Cell c = cellAt(p, uAngle + angles[k]);
      float m = reveal(c.center);
      float cov = toCmyk(textureLod(uImage, coverUv(c.center), lod).rgb)[k];
      float dotAmt = ink(c.local, min(1.0, cov * (1.0 + m * 0.6)), w);
      float amount = mix(dotAmt, tone[k], smoothstep(0.15, 0.7, m));
      layer *= mix(vec3(1.0), inks[k], amount);
    }
    col = mix(layer, full, smoothstep(0.55, 1.0, mp));
  } else {
    Cell c = cellAt(p, uAngle);
    float m = reveal(c.center);
    vec3 s = textureLod(uImage, coverUv(c.center), lod).rgb;
    float lum = dot(s, LUMA);
    float cov;
    vec3 paper;
    vec3 dotColor;
    if (uInk == 2) {
      cov = max(max(s.r, s.g), s.b);  // light dots on a dark ground
      paper = uBg;
      dotColor = s;
    } else {
      cov = 1.0 - lum;                // dark dots on paper
      paper = uInk == 1 ? uInk2 : uBg;
      dotColor = uInk1;
    }
    // Dots swell and merge, ink and paper both take the cell colour, then the mosaic resolves.
    float dotAmt = ink(c.local, min(1.0, cov + m * 1.2), w);
    vec3 inkCol = mix(dotColor, s, smoothstep(0.2, 0.65, m));
    vec3 paperCol = mix(paper, s, smoothstep(0.3, 0.75, m));
    col = mix(paperCol, inkCol, dotAmt);
    col = mix(col, full, smoothstep(0.7, 1.0, mp));
  }
  outColor = vec4(col, 1.0);
}
`;

export type HalftoneShape = 'dot' | 'line' | 'square';
export type HalftoneInk = 'mono' | 'duotone' | 'color' | 'cmyk';
export const SHAPES: readonly HalftoneShape[] = ['dot', 'line', 'square'];
export const INKS: readonly HalftoneInk[] = ['mono', 'duotone', 'color', 'cmyk'];

type Rgb = readonly [number, number, number];

export interface HalftoneFrame {
  /** Grid pitch in buffer px. */
  cell: number;
  /** Screen angle in radians. */
  angle: number;
  shape: HalftoneShape;
  ink: HalftoneInk;
  /** Edge softness, 0..1. */
  softness: number;
  background: Rgb;
  ink1: Rgb;
  ink2: Rgb;
  /** Global reveal, 0..1. */
  progress: number;
  /** Pointer spot: x, y (buffer px, top-left), radius (buffer px), strength 0..1. */
  focus: readonly [number, number, number, number];
}

const UNIFORMS = ['uImage', 'uRes', 'uImg', 'uCell', 'uAngle', 'uShape', 'uInk', 'uSoft', 'uBg', 'uInk1', 'uInk2', 'uProgress', 'uFocus', 'uMaxLod'] as const;

export class HalftoneRenderer {
  readonly gl: WebGL2RenderingContext;
  #program: WebGLProgram;
  #vao: WebGLVertexArrayObject;
  #image: WebGLTexture;
  #size: [number, number] = [1, 1];
  #levels = 0;
  #loc = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

  static create(canvas: HTMLCanvasElement): HalftoneRenderer | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    } catch {
      return null;
    }
    if (!gl) return null;
    try {
      return new HalftoneRenderer(gl);
    } catch (error) {
      console.warn('[ai-native-effects] halftone-reveal: WebGL setup failed, using the 2D fallback.', error);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.#vao = gl.createVertexArray();
    this.#image = gl.createTexture();
    this.#program = compileProgram(gl, FRAG);
    for (const name of UNIFORMS) this.#loc[name] = gl.getUniformLocation(this.#program, name);
  }

  /** Image size in texels. */
  get imageSize(): readonly [number, number] {
    return this.#size;
  }

  #finish(width: number, height: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.#size = [Math.max(1, width), Math.max(1, height)];
    this.#levels = Math.floor(Math.log2(Math.max(width, height, 1)));
  }

  /** Paints the procedural scene shared with `<ane-scan-reveal>` (colour mode only). */
  bakeScene(seed: number, width: number, height: number): void {
    const gl = this.gl;
    const program = compileProgram(gl, SCENE_FRAG);
    const framebuffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, this.#image);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#image, 0);
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.uniform1ui(gl.getUniformLocation(program, 'uSeed'), (seed * 2654435761) >>> 0);
    gl.uniform2f(gl.getUniformLocation(program, 'uSize'), width, height);
    gl.uniform1i(gl.getUniformLocation(program, 'uMode'), 0);
    gl.bindVertexArray(this.#vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteProgram(program);
    this.#finish(width, height);
  }

  /** Uploads a decoded image, row 0 = top (throws for cross-origin images without CORS). */
  setImage(source: TexImageSource, width: number, height: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this.#finish(width, height);
  }

  render(frame: HalftoneFrame): void {
    const gl = this.gl;
    const loc = this.#loc;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.#program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#image);
    gl.uniform1i(loc.uImage, 0);
    gl.uniform2f(loc.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(loc.uImg, this.#size[0], this.#size[1]);
    gl.uniform1f(loc.uCell, Math.max(2, frame.cell));
    gl.uniform1f(loc.uAngle, frame.angle);
    gl.uniform1i(loc.uShape, Math.max(0, SHAPES.indexOf(frame.shape)));
    gl.uniform1i(loc.uInk, Math.max(0, INKS.indexOf(frame.ink)));
    gl.uniform1f(loc.uSoft, frame.softness);
    gl.uniform3f(loc.uBg, ...frame.background);
    gl.uniform3f(loc.uInk1, ...frame.ink1);
    gl.uniform3f(loc.uInk2, ...frame.ink2);
    gl.uniform1f(loc.uProgress, frame.progress);
    gl.uniform4f(loc.uFocus, ...frame.focus);
    gl.uniform1f(loc.uMaxLod, Math.max(0, this.#levels));
    gl.bindVertexArray(this.#vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.#image);
    gl.deleteProgram(this.#program);
    gl.deleteVertexArray(this.#vao);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
