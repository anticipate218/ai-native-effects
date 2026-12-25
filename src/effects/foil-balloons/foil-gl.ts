/**
 * WebGL2 renderer for `<ane-foil-balloons>`. Every balloon is a textured quad: the slopes precomputed
 * from its inflated height field give the normal, which is rolled and turned with the balloon and
 * reflected into a procedural photo studio (softboxes, a bright ceiling, the room colour on the floor)
 * with the foil's tint as its Fresnel reflectance. A blurred copy of each shape casts a soft shadow.
 */

import type { BalloonMap } from './inflate';
import { RIBBON_STRIDE } from './ribbon';

export type Vec3 = [number, number, number];

export interface FoilSprite {
  key: string;
  /** Centre in CSS pixels. */
  cx: number;
  cy: number;
  /** Half size of the glyph cell in CSS pixels. */
  hw: number;
  hh: number;
  roll: number;
  yaw: number;
  pitch: number;
  squashX: number;
  squashY: number;
  /** Height of the inflated body (0 flat, 1 full, slightly above 1 while it overshoots). */
  inflate: number;
  /** Strength of the seam puckers and folds. */
  wrinkle: number;
  /** Strength of the crumpled, empty-bag facets. */
  crumple: number;
  /** A dent: texture u, v, depth and radius (fraction of the cell height). */
  dent: [number, number, number, number];
  /** Linear reflectance of the foil. */
  tint: Vec3;
  /** 0 = plain tint, 1 = holographic. */
  holo: number;
}

export interface FoilFrame {
  width: number;
  height: number;
  sprites: FoilSprite[];
  /** Room rotation from the pointer: azimuth, elevation (radians). */
  light: [number, number];
  /** Linear colour of the room (floor bounce and walls). */
  ambient: Vec3;
  /** Drop shadow offset (CSS px) and strength. */
  shadow: [number, number, number];
  /** Slow drift of holographic colours. */
  phase: number;
  /** Ribbon and knot vertices (see `RIBBON_STRIDE`), drawn as strips behind the balloons. */
  ribbons: { data: Float32Array; strips: [start: number, count: number][] };
}

const VERT = /* glsl */ `#version 300 es
uniform vec2 uRes;
uniform float uPx;
uniform vec2 uCenter;
uniform vec2 uHalf;
uniform vec2 uSquash;
uniform float uRoll;
uniform float uYaw;
out vec2 vUv;
void main() {
  vec2 c = vec2((gl_VertexID & 1) == 1 ? 1.0 : -1.0, gl_VertexID < 2 ? -1.0 : 1.0);
  vUv = c * 0.5 + 0.5;
  vec2 p = c * uHalf * uSquash;
  p.x *= cos(uYaw);
  float s = sin(uRoll), k = cos(uRoll);
  p = vec2(k * p.x - s * p.y, s * p.x + k * p.y);
  vec2 px = (uCenter + p) * uPx;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uSlopes;
uniform sampler2D uSurface;
uniform sampler2D uShadowMap;
uniform vec2 uTex;
uniform float uInflate;
uniform float uWrinkle;
uniform float uCrumple;
uniform vec4 uDent;
uniform float uRoll;
uniform float uYaw;
uniform float uPitch;
uniform vec3 uTint;
uniform float uHolo;
uniform float uPhase;
uniform vec2 uLight;
uniform vec3 uAmbient;
uniform float uShadow;

in vec2 vUv;
out vec4 outColor;

float panel(float daz, float del, vec2 size, float soft) {
  vec2 d = abs(vec2(mod(daz + 3.14159265, 6.2831853) - 3.14159265, del));
  return (1.0 - smoothstep(size.x - soft, size.x + soft, d.x)) * (1.0 - smoothstep(size.y - soft, size.y + soft, d.y));
}

// The room the foil reflects. z points at the viewer, y down. "blur" is the angle one pixel covers, so
// softbox edges widen where the film turns fast (seam, crimps) instead of sparkling into dashes.
vec3 studio(vec3 r, float blur) {
  float az = atan(r.x, r.z) + uLight.x;
  float el = asin(clamp(-r.y, -1.0, 1.0)) + uLight.y;
  vec3 floorCol = uAmbient * 0.45 + vec3(0.07, 0.045, 0.03);
  vec3 wall = uAmbient * 0.3 + vec3(0.55, 0.45, 0.35);
  vec3 col = mix(floorCol, wall, smoothstep(-0.75 - blur, 0.05 + blur, el));
  col = mix(col, vec3(1.05, 0.98, 0.9), smoothstep(0.28 - blur, 1.25 + blur, el));
  col *= 1.0 - 0.55 * exp(-pow((el + 0.3) / (0.11 + blur), 2.0));
  col *= 1.0 - 0.28 * exp(-pow((el - 0.34) / (0.07 + blur), 2.0));
  col *= 0.85 + 0.15 * cos(az * 3.0 + 0.6);
  col += vec3(3.6, 3.4, 3.1) * panel(az + 0.72, el - 0.6, vec2(0.34, 0.2), 0.045 + blur);
  col += vec3(2.0, 2.2, 2.5) * panel(az - 1.12, el - 0.1, vec2(0.075, 0.62), 0.035 + blur);
  col += vec3(1.2, 1.05, 0.95) * panel(az + 1.72, el + 0.02, vec2(0.05, 0.5), 0.05 + blur);
  col += vec3(1.5) * panel(az - 0.25, el - 1.18, vec2(0.85, 0.13), 0.08 + blur);
  col += (uAmbient * 1.6 + 0.35) * panel(az - 0.42, el + 0.62, vec2(0.45, 0.07), 0.08 + blur);
  col += vec3(1.3, 1.2, 1.1) * panel(az - 2.45, el - 0.1, vec2(0.3, 0.75), 0.18 + blur);
  col += vec3(0.9, 0.95, 1.1) * panel(az + 2.6, el - 0.25, vec2(0.25, 0.6), 0.2 + blur);
  return col;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  if (uShadow > 0.0) {
    float a = texture(uShadowMap, vUv).r * uShadow;
    outColor = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  vec4 surf = texture(uSurface, vUv);
  float alpha = surf.a;
  vec4 s = texture(uSlopes, vUv);
  float flange = surf.b;
  vec2 g = uInflate * s.xy + uWrinkle * s.zw + uCrumple * surf.rg;
  if (uDent.z != 0.0) {
    vec2 p = (vUv - uDent.xy) * uTex;
    float rad = max(uDent.w * uTex.y, 1.0);
    float bell = exp(-dot(p, p) / (2.0 * rad * rad));
    g += uDent.z * p / rad * bell * (1.0 - 0.7 * flange);
  }
  vec3 n = normalize(vec3(-g, 1.0));
  float cr = cos(uRoll), sr = sin(uRoll);
  n = vec3(cr * n.x - sr * n.y, sr * n.x + cr * n.y, n.z);
  float cy = cos(uYaw), sy = sin(uYaw);
  n = vec3(cy * n.x + sy * n.z, n.y, -sy * n.x + cy * n.z);
  float cp = cos(uPitch), sp = sin(uPitch);
  n = vec3(n.x, cp * n.y - sp * n.z, sp * n.y + cp * n.z);
  vec3 r = vec3(2.0 * n.z * n.x, 2.0 * n.z * n.y, 2.0 * n.z * n.z - 1.0);
  // Derivatives need all four pixels of the quad, so take them before discarding.
  float blur = min(0.5 * length(fwidth(r)), 0.35);
  if (alpha < 0.004) discard;

  vec3 tint = uTint;
  if (uHolo > 0.0) {
    float t = n.x * 1.3 + n.y * 0.8 + (vUv.x + vUv.y) * 0.45 + uPhase;
    vec3 rainbow = 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + t));
    tint = mix(uTint, rainbow * 0.9 + 0.08, uHolo);
  }
  float facing = clamp(n.z, 0.0, 1.0);
  vec3 fresnel = tint + (1.0 - tint) * pow(1.0 - facing, 5.0);
  vec3 col = studio(r, blur) * fresnel;
  // Film scatters a little: a faint matte term keeps dark reflections from going black.
  col += tint * 0.035 * (0.6 + 0.4 * max(0.0, dot(n, normalize(vec3(-0.5, -0.7, 0.5)))));
  float junction = exp(-pow((flange - 0.5) / 0.3, 2.0));
  col *= (1.0 - 0.24 * junction * min(1.0, uInflate * 1.5)) * mix(1.0, 0.82, flange);
  col = pow(aces(col), vec3(1.0 / 2.2));
  outColor = vec4(col * alpha, alpha);
}`;

const RIBBON_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aEdge;
layout(location = 2) in vec3 aColor;
uniform vec2 uRes;
uniform float uPx;
out vec2 vEdge;
out vec3 vColor;
void main() {
  vEdge = aEdge;
  vColor = aColor;
  vec2 px = aPos * uPx;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const RIBBON_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform float uPx;
in vec2 vEdge;
in vec3 vColor;
out vec4 outColor;
void main() {
  // Offset from the centre line against the half width: a one-pixel soft edge without MSAA.
  float a = clamp((vEdge.y - abs(vEdge.x)) * uPx + 0.5, 0.0, 1.0);
  outColor = vec4(vColor * a, a);
}`;

const UNIFORMS = [
  'uRes',
  'uPx',
  'uCenter',
  'uHalf',
  'uSquash',
  'uRoll',
  'uYaw',
  'uPitch',
  'uSlopes',
  'uSurface',
  'uShadowMap',
  'uTex',
  'uInflate',
  'uWrinkle',
  'uCrumple',
  'uDent',
  'uTint',
  'uHolo',
  'uPhase',
  'uLight',
  'uAmbient',
  'uShadow',
] as const;

type Locations = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

interface GlyphTextures {
  slopes: WebGLTexture;
  surface: WebGLTexture;
  shadow: WebGLTexture;
  width: number;
  height: number;
  shadowScale: [number, number];
  shadowShift: [number, number];
}

function compile(gl: WebGL2RenderingContext, vert: string, frag: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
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

export class FoilRenderer {
  readonly gl: WebGL2RenderingContext;
  readonly software: boolean;
  #program: WebGLProgram;
  #loc: Locations;
  #vao: WebGLVertexArrayObject;
  #glyphs = new Map<string, GlyphTextures>();
  #ribbon: WebGLProgram;
  #ribbonRes: WebGLUniformLocation | null;
  #ribbonPx: WebGLUniformLocation | null;
  #ribbonVao: WebGLVertexArrayObject;
  #ribbonBuffer: WebGLBuffer;

  static create(canvas: HTMLCanvasElement): FoilRenderer | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    } catch {
      return null;
    }
    if (!gl) return null;
    try {
      return new FoilRenderer(gl);
    } catch (error) {
      console.warn('[ai-native-effects] foil-balloons: WebGL setup failed, using the fallback.', error);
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

    this.#ribbon = compile(gl, RIBBON_VERT, RIBBON_FRAG);
    this.#ribbonRes = gl.getUniformLocation(this.#ribbon, 'uRes');
    this.#ribbonPx = gl.getUniformLocation(this.#ribbon, 'uPx');
    this.#ribbonVao = gl.createVertexArray();
    this.#ribbonBuffer = gl.createBuffer();
    gl.bindVertexArray(this.#ribbonVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#ribbonBuffer);
    const stride = RIBBON_STRIDE * 4;
    [2, 2, 3].reduce((offset, size, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
      return offset + size;
    }, 0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  has(key: string): boolean {
    return this.#glyphs.has(key);
  }

  /** Uploads one glyph's surface; replaces an earlier one with the same key. */
  setGlyph(key: string, map: BalloonMap): void {
    const gl = this.gl;
    this.#delete(key);
    const make = (internal: number, format: number, type: number, w: number, h: number, data: ArrayBufferView): WebGLTexture => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    };
    this.#glyphs.set(key, {
      slopes: make(gl.RGBA16F, gl.RGBA, gl.FLOAT, map.width, map.height, map.slopes),
      surface: make(gl.RGBA16F, gl.RGBA, gl.FLOAT, map.width, map.height, map.surface),
      shadow: make(gl.R8, gl.RED, gl.UNSIGNED_BYTE, map.shadow.width, map.shadow.height, map.shadow.data),
      width: map.width,
      height: map.height,
      shadowScale: map.shadow.scale,
      shadowShift: map.shadow.shift,
    });
  }

  /** Frees glyphs that are no longer on screen. */
  keep(keys: Set<string>): void {
    for (const key of [...this.#glyphs.keys()]) if (!keys.has(key)) this.#delete(key);
  }

  #delete(key: string): void {
    const t = this.#glyphs.get(key);
    if (!t) return;
    this.gl.deleteTexture(t.slopes);
    this.gl.deleteTexture(t.surface);
    this.gl.deleteTexture(t.shadow);
    this.#glyphs.delete(key);
  }

  render(frame: FoilFrame): void {
    const gl = this.gl;
    const l = this.#loc;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!frame.width || !frame.height) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const px = gl.drawingBufferWidth / frame.width;
    const strength = frame.shadow[2];
    gl.useProgram(this.#program);
    gl.bindVertexArray(this.#vao);
    gl.uniform2f(l.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(l.uPx, px);
    gl.uniform1i(l.uSlopes, 0);
    gl.uniform1i(l.uSurface, 1);
    gl.uniform1i(l.uShadowMap, 2);
    gl.uniform2fv(l.uLight, frame.light);
    gl.uniform3fv(l.uAmbient, frame.ambient);
    gl.uniform1f(l.uPhase, frame.phase);
    if (strength > 0) this.#drawSprites(frame, true);
    this.#drawRibbons(frame, px);
    gl.useProgram(this.#program);
    gl.bindVertexArray(this.#vao);
    this.#drawSprites(frame, false);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  #drawRibbons(frame: FoilFrame, px: number): void {
    const gl = this.gl;
    const { data, strips } = frame.ribbons;
    if (!strips.length) return;
    const used = Math.max(...strips.map(([start, count]) => start + count)) * RIBBON_STRIDE;
    gl.useProgram(this.#ribbon);
    gl.bindVertexArray(this.#ribbonVao);
    gl.uniform2f(this.#ribbonRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(this.#ribbonPx, px);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#ribbonBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, used), gl.STREAM_DRAW);
    for (const [start, count] of strips) gl.drawArrays(gl.TRIANGLE_STRIP, start, count);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  #drawSprites(frame: FoilFrame, shadowPass: boolean): void {
    const gl = this.gl;
    const l = this.#loc;
    const [sx, sy, strength] = frame.shadow;
    for (const sprite of frame.sprites) {
      const t = this.#glyphs.get(sprite.key);
      if (!t) continue;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t.slopes);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, t.surface);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, t.shadow);
      if (shadowPass) {
        const [gx, gy] = t.shadowScale;
        const [ox, oy] = t.shadowShift;
        gl.uniform2f(l.uCenter, sprite.cx + sx + ox * 2 * sprite.hw, sprite.cy + sy + oy * 2 * sprite.hh);
        gl.uniform2f(l.uHalf, sprite.hw * gx, sprite.hh * gy);
      } else {
        gl.uniform2f(l.uCenter, sprite.cx, sprite.cy);
        gl.uniform2f(l.uHalf, sprite.hw, sprite.hh);
      }
      gl.uniform2f(l.uSquash, sprite.squashX, sprite.squashY);
      gl.uniform1f(l.uRoll, sprite.roll);
      gl.uniform1f(l.uYaw, sprite.yaw);
      gl.uniform1f(l.uPitch, sprite.pitch);
      gl.uniform2f(l.uTex, t.width, t.height);
      gl.uniform1f(l.uInflate, sprite.inflate);
      gl.uniform1f(l.uWrinkle, sprite.wrinkle);
      gl.uniform1f(l.uCrumple, sprite.crumple);
      gl.uniform4fv(l.uDent, sprite.dent);
      gl.uniform3fv(l.uTint, sprite.tint);
      gl.uniform1f(l.uHolo, sprite.holo);
      gl.uniform1f(l.uShadow, shadowPass ? strength : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  dispose(): void {
    const gl = this.gl;
    for (const key of [...this.#glyphs.keys()]) this.#delete(key);
    gl.deleteProgram(this.#program);
    gl.deleteProgram(this.#ribbon);
    gl.deleteVertexArray(this.#vao);
    gl.deleteVertexArray(this.#ribbonVao);
    gl.deleteBuffer(this.#ribbonBuffer);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
