/**
 * WebGL2 renderer: the diorama layers and the flakes are composited into an offscreen image, then a
 * glass pass shows it through a water-filled sphere (magnification, edge darkening, Fresnel and the
 * reflections of a window).
 */
import { FLAKE_STRIDE } from './snow-model';
import type { Layer } from './diorama';

const QUAD_VERT = /* glsl */ `#version 300 es
out vec2 vClip;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vClip = p;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const LAYER_FRAG = /* glsl */ `#version 300 es
precision mediump float;
uniform sampler2D uLayer;
in vec2 vClip;
out vec4 outColor;
void main() {
  outColor = texture(uLayer, vec2(vClip.x * 0.5 + 0.5, 0.5 - vClip.y * 0.5));
}`;

const FLAKE_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in float aSize;
layout(location = 2) in vec4 aColor;
layout(location = 3) in float aKind;
out vec4 vColor;
out float vKind;
void main() {
  vColor = aColor;
  vKind = aKind;
  gl_Position = vec4(aPos, 0.0, 1.0);
  gl_PointSize = aKind > 0.5 ? aSize * 2.0 : aSize + 1.0;
}`;

const FLAKE_FRAG = /* glsl */ `#version 300 es
precision mediump float;
in vec4 vColor;
in float vKind;
out vec4 outColor;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = length(q);
  float a;
  if (vKind > 0.5) {
    float core = 1.0 - smoothstep(0.2, 0.55, abs(q.x) + abs(q.y));
    float rays = max(0.0, 1.0 - abs(q.x) * 9.0 - abs(q.y)) + max(0.0, 1.0 - abs(q.y) * 9.0 - abs(q.x));
    a = min(1.0, core + rays * 0.55);
  } else {
    a = 1.0 - smoothstep(0.45, 1.0, d);
  }
  a *= vColor.a;
  outColor = vec4(vColor.rgb * a, a);
}`;

const GLASS_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform float uPx;
uniform float uMargin;
uniform vec2 uShift;
in vec2 vClip;
out vec4 outColor;

vec3 scene(vec2 q) { return texture(uScene, q * 0.5 + 0.5).rgb; }

float box(vec2 p, vec2 c, vec2 hs, float r) {
  vec2 d = abs(p - c) - hs + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

void main() {
  vec2 p = vClip * uMargin;
  float r = length(p);
  float aa = 1.1 / uPx;
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  if (inside <= 0.0) { outColor = vec4(0.0); return; }
  float r2 = min(r * r, 1.0);
  float z = sqrt(1.0 - r2);

  // A ball of water magnifies the middle and squeezes the edge; the colours part a little out there.
  float k = 0.87 + 0.06 * r2 + 0.1 * r2 * r2 * r2 * r2;
  float ca = 0.007 * r2 * r2;
  vec3 col;
  col.r = scene(p * (k + ca)).r;
  col.g = scene(p * k).g;
  col.b = scene(p * (k - ca)).b;

  col *= 1.0 - 0.34 * smoothstep(0.74, 1.0, r);
  col = mix(col, col * vec3(0.8, 0.93, 1.1), smoothstep(0.66, 1.0, r));

  float fresnel = 0.04 + 0.96 * pow(1.0 - z, 4.0);
  vec3 refl = vec3(2.0 * z * p.x, 2.0 * z * p.y, 2.0 * z * z - 1.0);
  float az = atan(refl.x, refl.z) + uShift.x;
  float el = asin(clamp(refl.y, -1.0, 1.0)) + uShift.y;
  vec3 room = mix(vec3(0.34, 0.24, 0.18), vec3(0.5, 0.64, 0.9), smoothstep(-0.35, 0.55, refl.y));
  col = mix(col, room, fresnel * 0.62);

  // A tall window with a cross frame, upper left.
  float d = box(vec2(az, el), vec2(-0.98, 0.66), vec2(0.33, 0.29), 0.09);
  float window = 1.0 - smoothstep(-0.045, 0.02, d);
  window *= smoothstep(0.016, 0.036, min(abs(az + 0.98), abs(el - 0.69)));
  window *= 0.35 + 0.65 * smoothstep(0.36, 0.96, el);
  col += vec3(1.0, 0.97, 0.93) * window * 0.5;
  // A second, warmer light low on the right.
  float d2 = box(vec2(az, el), vec2(1.32, -0.22), vec2(0.075, 0.3), 0.07);
  col += vec3(1.0, 0.82, 0.6) * (1.0 - smoothstep(-0.07, 0.07, d2)) * 0.3;

  // Light gathered by the water lands along the bottom.
  float low = smoothstep(0.3, 0.95, -p.y / max(r, 1e-3));
  col += vec3(0.72, 0.85, 1.0) * smoothstep(0.06, 0.0, abs(r - 0.915)) * low * 0.34;

  // The thickness of the glass: a bright hairline, then a darker outer edge.
  col += vec3(0.72, 0.84, 1.0) * smoothstep(0.022, 0.0, abs(r - 0.976)) * (0.22 + 0.38 * smoothstep(-0.3, 1.0, p.y));
  col *= 1.0 - 0.42 * smoothstep(0.984, 1.0, r);

  float spot = length(p - vec2(-0.5, 0.6) - uShift * 0.18);
  col += vec3(1.0) * smoothstep(0.05, 0.008, spot) * 0.85 + vec3(0.86, 0.92, 1.0) * smoothstep(0.2, 0.0, spot) * 0.16;

  outColor = vec4(min(col, 1.0) * inside, inside);
}`;

/** Extra room around the sphere in the canvas, for anti-aliasing. */
export const GLASS_MARGIN = 1.02;

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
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

export class GlobeRenderer {
  readonly gl: WebGL2RenderingContext;
  readonly software: boolean;
  #layerProgram: WebGLProgram;
  #flakeProgram: WebGLProgram;
  #glassProgram: WebGLProgram;
  #glassLoc: { px: WebGLUniformLocation | null; margin: WebGLUniformLocation | null; shift: WebGLUniformLocation | null };
  #quad: WebGLVertexArrayObject;
  #flakes: WebGLVertexArrayObject;
  #buffer: WebGLBuffer;
  #layers: WebGLTexture[] = [];
  #target: WebGLTexture;
  #fbo: WebGLFramebuffer;
  #size = 0;

  static create(canvas: HTMLCanvasElement): GlobeRenderer | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    } catch {
      return null;
    }
    if (!gl) return null;
    try {
      return new GlobeRenderer(gl);
    } catch (error) {
      console.warn('[ai-native-effects] snow-globe: WebGL setup failed, using the fallback.', error);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
    this.#layerProgram = compile(gl, QUAD_VERT, LAYER_FRAG);
    this.#flakeProgram = compile(gl, FLAKE_VERT, FLAKE_FRAG);
    this.#glassProgram = compile(gl, QUAD_VERT, GLASS_FRAG);
    this.#glassLoc = {
      px: gl.getUniformLocation(this.#glassProgram, 'uPx'),
      margin: gl.getUniformLocation(this.#glassProgram, 'uMargin'),
      shift: gl.getUniformLocation(this.#glassProgram, 'uShift'),
    };
    this.#quad = gl.createVertexArray();
    this.#flakes = gl.createVertexArray();
    this.#buffer = gl.createBuffer();
    gl.bindVertexArray(this.#flakes);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    const stride = FLAKE_STRIDE * 4;
    [2, 1, 4, 1].reduce((offset, size, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
      return offset + size;
    }, 0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.#target = gl.createTexture();
    this.#fbo = gl.createFramebuffer();
  }

  setLayers(layers: readonly Layer[]): void {
    const gl = this.gl;
    for (const texture of this.#layers) gl.deleteTexture(texture);
    this.#layers = layers.map(({ canvas }) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    });
  }

  #fit(size: number): void {
    if (size === this.#size) return;
    const gl = this.gl;
    this.#size = size;
    gl.bindTexture(gl.TEXTURE_2D, this.#target);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#target, 0);
  }

  /**
   * `counts` holds how many flakes belong behind the back trees, behind the middle, behind the front and in
   * front, in the order they appear in `flakes`.
   */
  render(flakes: Float32Array, counts: readonly number[], shift: readonly [number, number]): void {
    const gl = this.gl;
    const size = gl.canvas.width;
    this.#fit(size);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbo);
    gl.viewport(0, 0, size, size);
    gl.clearColor(0.06, 0.1, 0.2, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, flakes, gl.DYNAMIC_DRAW);

    let first = 0;
    let slice = 0;
    this.#layers.forEach((texture, i) => {
      gl.useProgram(this.#layerProgram);
      gl.bindVertexArray(this.#quad);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Sky first, then the ground; every layer from the ground up is followed by the flakes just in front of it.
      if (i === 0) return;
      const count = counts[slice++] ?? 0;
      if (count > 0) {
        gl.useProgram(this.#flakeProgram);
        gl.bindVertexArray(this.#flakes);
        gl.drawArrays(gl.POINTS, first, count);
      }
      first += count;
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, size, size);
    gl.disable(gl.BLEND);
    gl.useProgram(this.#glassProgram);
    gl.bindVertexArray(this.#quad);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#target);
    gl.uniform1f(this.#glassLoc.px, size / 2 / GLASS_MARGIN);
    gl.uniform1f(this.#glassLoc.margin, GLASS_MARGIN);
    gl.uniform2f(this.#glassLoc.shift, shift[0], shift[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    for (const texture of this.#layers) gl.deleteTexture(texture);
    this.#layers = [];
    gl.deleteTexture(this.#target);
    gl.deleteFramebuffer(this.#fbo);
    gl.deleteBuffer(this.#buffer);
    gl.deleteVertexArray(this.#quad);
    gl.deleteVertexArray(this.#flakes);
    gl.deleteProgram(this.#layerProgram);
    gl.deleteProgram(this.#flakeProgram);
    gl.deleteProgram(this.#glassProgram);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
