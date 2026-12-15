import { compileProgram } from '../scan-reveal/scan-gl';

/**
 * WebGL2 renderer for the fog glass. Two passes per frame:
 *
 * 1. **State**: a low-resolution fog-density texture (1 = fogged, 0 = clear) is updated on the GPU
 *    by ping-pong: fog grows back with a speckled noise, wipe strokes and drip trails clear capsules,
 *    `write()` sweeps a text mask in and `defog()` clears behind a wavy front. Increments are far
 *    below one 8-bit step per frame, so they are stochastically rounded (dithered) to stay exact on
 *    average.
 * 2. **Composite**: the background (mip-mapped) is mixed between its sharp view and a frosted,
 *    light-scattering view by the fog density. Wipe edges carry a wet rim that bends light; beads of
 *    condensation (two hashed cell layers) and running drips are small lenses that show an inverted,
 *    magnified view of the scene with a specular glint.
 */
export const MAX_SEGMENTS = 16;
export const MAX_DRIPS = 12;
/** State texels per CSS pixel (one texel covers 2 × 2 CSS px). */
export const STATE_SCALE = 0.5;
/** Widest state texture; larger hosts use a coarser state. */
export const STATE_MAX = 1024;

const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}`;

const STATE_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uState;
uniform sampler2D uText;
uniform vec2 uSize;        // state texels
uniform float uTexel;      // CSS px per state texel
uniform float uRegrow;     // mean fog added this frame
uniform float uFill;       // mean fog added this frame by fogUp()
uniform vec4 uSeg[${MAX_SEGMENTS}];  // x0, y0, x1, y1 (texels, top-left origin)
uniform vec2 uSegR[${MAX_SEGMENTS}]; // radius (texels), strength
uniform int uSegCount;
uniform vec3 uSweep;       // text sweep x (texels), soft edge (texels), on
uniform float uDefog;      // front 0 (top)..1 (bottom); clears below it; < -1 = off
uniform float uSeed;
uniform float uFrame;
out vec4 outColor;
${NOISE}
float capsule(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  float f = texelFetch(uState, ivec2(gl_FragCoord.xy), 0).r;
  vec2 q = p * uTexel;
  float n = noise(q * 0.045) * 0.7 + noise(q * 0.21) * 0.3;
  f += uRegrow * (0.25 + 1.5 * n) + uFill * (0.55 + 0.9 * n);
  float wobble = noise(q * 0.05 + 7.0) - 0.5;
  for (int i = 0; i < ${MAX_SEGMENTS}; i++) {
    if (i >= uSegCount) break;
    vec4 s = uSeg[i];
    float r = uSegR[i].x * (1.0 + 0.1 * wobble);
    float c = (1.0 - smoothstep(r * 0.55, r, capsule(p, s.xy, s.zw))) * uSegR[i].y;
    f = min(f, 1.0 - c);
  }
  if (uSweep.z > 0.5) {
    float m = texelFetch(uText, ivec2(p), 0).r;
    f = min(f, 1.0 - m * (1.0 - smoothstep(uSweep.x - uSweep.y, uSweep.x, p.x)));
  }
  if (uDefog > -1.0) {
    vec2 uv = p / uSize;
    float front = uDefog + 0.035 * sin(uv.x * 11.0 + uSeed * 30.0) + 0.05 * (noise(q * 0.02) - 0.5);
    f = min(f, 1.0 - smoothstep(front - 0.015, front + 0.035, uv.y));
  }
  // Stochastic rounding: increments are a fraction of one 8-bit step.
  f += (hash(p * 1.37 + fract(uFrame * 0.618) * 97.0) - 0.5) / 255.0;
  outColor = vec4(clamp(f, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

const COPY_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSize;
out vec4 outColor;
void main() { outColor = vec4(texture(uSrc, gl_FragCoord.xy / uSize).r, 0.0, 0.0, 1.0); }`;

const COMPOSITE_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uBg;
uniform sampler2D uState;
uniform vec2 uRes;          // canvas px
uniform float uScale;       // canvas px per CSS px
uniform vec4 uCover;        // image uv = uCover.xy + uv * uCover.zw
uniform vec2 uBgSize;
uniform vec2 uStateSize;
uniform float uFog;
uniform vec3 uTint;
uniform float uBlur;        // CSS px
uniform float uBeads;
uniform float uSeed;
uniform vec4 uDrips[${MAX_DRIPS}]; // x, y, radius (CSS px), alpha
uniform int uDripCount;
out vec4 outColor;
${NOISE}
vec2 gCssToImg;
vec2 gIuv;

vec3 bg(vec2 uv, float lod) { return textureLod(uBg, uv, lod).rgb; }

// One bead per cell, kept inside its cell, so each layer costs a single lookup.
vec4 bead(vec2 q, float cell, float rmin, float rmax, float prob, float salt) {
  vec2 id = floor(q / cell);
  float h1 = hash(id + salt);
  if (hash(id + salt + 5.3) > prob) return vec4(0.0);
  float r = mix(rmin, rmax, h1 * h1);
  vec2 c = id * cell + r + vec2(hash(id + salt + 11.1), hash(id + salt + 17.9)) * (cell - 2.0 * r);
  vec2 d = (q - c) / r;
  float dd = dot(d, d);
  if (dd >= 1.0) return vec4(0.0);
  return vec4(d, sqrt(1.0 - dd), r);
}

// A water lens: an inverted, magnified view of the scene, a darker meniscus and a glint.
vec3 lens(vec3 n, float r) {
  vec3 c = bg(gIuv - n.xy * (r * 2.4 + 5.0) * gCssToImg, 1.2) * 1.05 + uTint * 0.035;
  float edge = 1.0 - n.z;
  c *= 1.0 - edge * 0.42;
  c += pow(max(dot(n, normalize(vec3(-0.45, -0.6, 0.66))), 0.0), 22.0) * 0.95;
  c += pow(edge, 3.0) * 0.12 * (uTint + 0.2);
  return c;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = p / uRes;
  vec2 q = p / uScale;
  vec2 st = vec2(uv.x, 1.0 - uv.y);
  vec2 ts = 1.0 / uStateSize;
  float f = texture(uState, st).r;
  vec2 g = 0.5 * vec2(
    texture(uState, st + vec2(ts.x, 0.0)).r - texture(uState, st - vec2(ts.x, 0.0)).r,
    texture(uState, st - vec2(0.0, ts.y)).r - texture(uState, st + vec2(0.0, ts.y)).r);

  gIuv = uCover.xy + uv * uCover.zw;
  gCssToImg = uCover.zw * uScale / uRes;
  float tpc = uCover.z * uBgSize.x * uScale / uRes.x; // background texels per CSS px
  float rTex = max(uBlur * tpc, 1.0);
  float lod = log2(max(rTex * 0.7, 1.0));

  // Wet rim along wipe edges: bends the view and catches light from the top left.
  float gl = length(g);
  float rim = smoothstep(0.012, 0.08, gl) * (1.0 - smoothstep(0.8, 1.0, f));
  vec2 gd = gl > 1e-5 ? g / gl : vec2(0.0);
  vec3 sharp = bg(gIuv - gd * rim * 3.5 * gCssToImg, 0.0);

  // Frosted view: a jittered ring of taps at a coarse mip, plus a wide halo for bright lights.
  float a0 = hash(floor(q)) * 6.2832;
  vec3 frost = bg(gIuv, lod) * 0.12;
  for (int i = 0; i < 8; i++) {
    float a = a0 + float(i) * 0.7854;
    vec2 dir = vec2(cos(a), sin(a)) * rTex / uBgSize;
    frost += bg(gIuv + dir * 0.8, lod) * 0.07 + bg(gIuv + dir.yx * vec2(-0.38, 0.38), lod) * 0.04;
  }
  vec3 halo = bg(gIuv, lod + 2.0);
  float lum = dot(halo, vec3(0.299, 0.587, 0.114));
  // Under fog only the scattered, blurred light comes through; uFog sets how milky the veil is.
  float dens = uFog * (0.84 + 0.16 * noise(q * 0.006 + 2.0));
  vec3 veil = frost * 0.78 + halo * 0.5 + uTint * (0.1 + 0.22 * lum);
  vec3 fogCol = mix(frost, veil, dens);
  fogCol = mix(fogCol, vec3(dot(fogCol, vec3(0.299, 0.587, 0.114))), 0.16 * dens);
  fogCol *= 1.0 + (hash(floor(q * 0.9) + 3.1) - 0.5) * 0.08;
  vec3 col = mix(sharp * 1.04, fogCol, smoothstep(0.0, 1.0, f) * smoothstep(0.0, 0.12, uFog));
  col += rim * (0.04 + 0.3 * max(dot(gd, vec2(-0.6, -0.8)), 0.0)) * (uTint * 0.35 + halo * 0.8) * uFog;

  // Beads of condensation live in the fog (wiping takes them away).
  float beadAmt = uBeads * uFog * smoothstep(0.35, 0.9, f);
  if (beadAmt > 0.001) {
    vec4 b = bead(q, 23.0, 1.5, 3.8, 0.42, 9.0);
    if (b.w <= 0.0) b = bead(q, 7.0, 0.55, 1.7, 0.5, 1.0);
    if (b.w > 0.0) col = mix(col, lens(b.xyz, b.w), beadAmt * smoothstep(0.0, 0.3, b.z));
  }

  // Running drips: teardrop lenses (rounder at the bottom).
  for (int i = 0; i < ${MAX_DRIPS}; i++) {
    if (i >= uDripCount) break;
    vec4 d = uDrips[i];
    vec2 o = q - d.xy;
    if (abs(o.x) > d.z * 1.6 || abs(o.y) > d.z * 1.6) continue;
    vec2 e = o / vec2(d.z, d.z * 1.22);
    e.x *= 1.0 + 0.35 * clamp(-e.y, 0.0, 1.0);
    float dd = dot(e, e);
    if (dd < 1.0) {
      vec3 n = vec3(e, sqrt(1.0 - dd));
      col = mix(col, lens(n, d.z), d.w * smoothstep(0.0, 0.25, n.z));
    }
  }

  col *= 1.0 - 0.2 * pow(length(uv - 0.5) * 1.25, 2.2);
  outColor = vec4(col, 1.0);
}`;

const STATE_UNIFORMS = ['uState', 'uText', 'uSize', 'uTexel', 'uRegrow', 'uFill', 'uSeg', 'uSegR', 'uSegCount', 'uSweep', 'uDefog', 'uSeed', 'uFrame'] as const;
const COMPOSITE_UNIFORMS = ['uBg', 'uState', 'uRes', 'uScale', 'uCover', 'uBgSize', 'uStateSize', 'uFog', 'uTint', 'uBlur', 'uBeads', 'uSeed', 'uDrips', 'uDripCount'] as const;

export type RGB = [number, number, number];
/** A wipe capsule in CSS px: x0, y0, x1, y1, radius, strength (0..1). */
export type Segment = [number, number, number, number, number, number];
/** A drip lens in CSS px: x, y, radius, alpha. */
export type DripLens = [number, number, number, number];

export interface FogFrame {
  /** Image uv = cover[0..1] + screen uv × cover[2..3]. */
  cover: [number, number, number, number];
  /** Canvas pixels per CSS pixel. */
  scale: number;
  fog: number;
  tint: RGB;
  blur: number;
  beads: number;
  seed: number;
  /** Mean fog added this frame by regrowth and by `fogUp()`. */
  regrow: number;
  fill: number;
  segments: Segment[];
  /** Text sweep position and soft edge (CSS px), or null when no text is being written. */
  text: [number, number] | null;
  /** Defog front, 0 (top) .. 1 (bottom), or null. */
  defog: number | null;
  drips: DripLens[];
  frame: number;
}

type Target = { tex: WebGLTexture; fb: WebGLFramebuffer };

export class FogRenderer {
  readonly gl: WebGL2RenderingContext;
  readonly software: boolean;
  #state: WebGLProgram;
  #copy: WebGLProgram;
  #composite: WebGLProgram;
  #vao: WebGLVertexArrayObject;
  #bg: WebGLTexture;
  #text: WebGLTexture;
  #targets: [Target, Target] | null = null;
  #cur = 0;
  #stateSize: [number, number] = [0, 0];
  #bgSize: [number, number] = [1, 1];
  #ls = {} as Record<(typeof STATE_UNIFORMS)[number], WebGLUniformLocation | null>;
  #lc = {} as Record<(typeof COMPOSITE_UNIFORMS)[number], WebGLUniformLocation | null>;
  #copySrc: WebGLUniformLocation | null;
  #copySize: WebGLUniformLocation | null;

  static create(canvas: HTMLCanvasElement): FogRenderer | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    } catch {
      return null;
    }
    if (!gl) return null;
    try {
      return new FogRenderer(gl);
    } catch (error) {
      console.warn('[ai-native-effects] fog-glass: WebGL setup failed, using the fallback.', error);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
    this.#vao = gl.createVertexArray();
    this.#state = compileProgram(gl, STATE_FRAG);
    this.#copy = compileProgram(gl, COPY_FRAG);
    this.#composite = compileProgram(gl, COMPOSITE_FRAG);
    for (const name of STATE_UNIFORMS) this.#ls[name] = gl.getUniformLocation(this.#state, name);
    for (const name of COMPOSITE_UNIFORMS) this.#lc[name] = gl.getUniformLocation(this.#composite, name);
    this.#copySrc = gl.getUniformLocation(this.#copy, 'uSrc');
    this.#copySize = gl.getUniformLocation(this.#copy, 'uSize');
    this.#bg = this.#texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([10, 14, 28, 255]));
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#text = this.#texture(gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  }

  #texture(minFilter: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, minFilter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Uploads the scene behind the glass (throws for cross-origin images without CORS). */
  setBackground(source: TexImageSource, width: number, height: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#bg);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#bgSize = [Math.max(1, width), Math.max(1, height)];
  }

  /** Text mask for `write()` (red channel, state resolution), or null to clear it. */
  setTextMask(source: TexImageSource | null): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#text);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  }

  get stateSize(): [number, number] {
    return this.#stateSize;
  }

  /** (Re)allocates the fog state; existing fog is stretched into the new size, a new state starts fully fogged. */
  resizeState(width: number, height: number): void {
    const gl = this.gl;
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    if (this.#targets && width === this.#stateSize[0] && height === this.#stateSize[1]) return;
    const make = (): Target => {
      const tex = this.#texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, width, height);
      gl.clearColor(1, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fb };
    };
    const next: [Target, Target] = [make(), make()];
    const old = this.#targets;
    if (old) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, next[0].fb);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.#copy);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, old[this.#cur]!.tex);
      gl.uniform1i(this.#copySrc, 0);
      gl.uniform2f(this.#copySize, width, height);
      gl.bindVertexArray(this.#vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const t of old) {
        gl.deleteFramebuffer(t.fb);
        gl.deleteTexture(t.tex);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.#targets = next;
    this.#cur = 0;
    this.#stateSize = [width, height];
  }

  render(f: FogFrame, texelCss: number): void {
    const gl = this.gl;
    const targets = this.#targets;
    if (!targets) return;
    const [sw, sh] = this.#stateSize;
    const k = 1 / texelCss; // state texels per CSS px
    gl.bindVertexArray(this.#vao);

    // 1. State passes (extra passes only when more strokes arrived than fit in one).
    const chunks = Math.max(1, Math.ceil(f.segments.length / MAX_SEGMENTS));
    for (let c = 0; c < chunks; c++) {
      const src = targets[this.#cur]!;
      const dst = targets[1 - this.#cur]!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.viewport(0, 0, sw, sh);
      gl.useProgram(this.#state);
      const l = this.#ls;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(l.uState, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.#text);
      gl.uniform1i(l.uText, 1);
      gl.uniform2f(l.uSize, sw, sh);
      gl.uniform1f(l.uTexel, texelCss);
      const first = c === 0;
      gl.uniform1f(l.uRegrow, first ? f.regrow : 0);
      gl.uniform1f(l.uFill, first ? f.fill : 0);
      const seg = new Float32Array(MAX_SEGMENTS * 4);
      const segR = new Float32Array(MAX_SEGMENTS * 2);
      const part = f.segments.slice(c * MAX_SEGMENTS, (c + 1) * MAX_SEGMENTS);
      part.forEach((s, i) => {
        seg.set([s[0] * k, s[1] * k, s[2] * k, s[3] * k], i * 4);
        segR.set([Math.max(0.5, s[4] * k), s[5]], i * 2);
      });
      gl.uniform4fv(l.uSeg, seg);
      gl.uniform2fv(l.uSegR, segR);
      gl.uniform1i(l.uSegCount, part.length);
      if (first && f.text) gl.uniform3f(l.uSweep, f.text[0] * k, Math.max(1, f.text[1] * k), 1);
      else gl.uniform3f(l.uSweep, 0, 1, 0);
      gl.uniform1f(l.uDefog, first && f.defog != null ? f.defog : -2);
      gl.uniform1f(l.uSeed, f.seed);
      gl.uniform1f(l.uFrame, f.frame + c * 0.37);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.#cur = 1 - this.#cur;
    }

    // 2. Composite to the canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.#composite);
    const l = this.#lc;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#bg);
    gl.uniform1i(l.uBg, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, targets[this.#cur]!.tex);
    gl.uniform1i(l.uState, 1);
    gl.uniform2f(l.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(l.uScale, f.scale);
    gl.uniform4f(l.uCover, ...f.cover);
    gl.uniform2f(l.uBgSize, ...this.#bgSize);
    gl.uniform2f(l.uStateSize, sw, sh);
    gl.uniform1f(l.uFog, f.fog);
    gl.uniform3f(l.uTint, ...f.tint);
    gl.uniform1f(l.uBlur, f.blur);
    gl.uniform1f(l.uBeads, f.beads);
    gl.uniform1f(l.uSeed, f.seed);
    const drips = new Float32Array(MAX_DRIPS * 4);
    const live = f.drips.slice(0, MAX_DRIPS);
    live.forEach((d, i) => drips.set(d, i * 4));
    gl.uniform4fv(l.uDrips, drips);
    gl.uniform1i(l.uDripCount, live.length);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    const gl = this.gl;
    for (const t of this.#targets ?? []) {
      gl.deleteFramebuffer(t.fb);
      gl.deleteTexture(t.tex);
    }
    this.#targets = null;
    gl.deleteTexture(this.#bg);
    gl.deleteTexture(this.#text);
    gl.deleteProgram(this.#state);
    gl.deleteProgram(this.#copy);
    gl.deleteProgram(this.#composite);
    gl.deleteVertexArray(this.#vao);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
