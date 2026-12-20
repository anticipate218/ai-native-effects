/**
 * WebGL2 renderer for `<ane-wax-seal>`. One full-panel fragment shader shades a heightfield seen from
 * above: a poured wax puddle with an irregular rim, the circular impression of a brass die with its
 * bevelled engraving, a studio softbox reflected in the glossy wax (with Fresnel), light scattering
 * through thin wax, gold rubbed onto the raised relief, a warm contact and cast shadow on the paper,
 * and a three-way fracture whose shards drift apart with bevelled broken edges and their own shadows.
 */

import { DIE_RADIUS, RELIEF_SPAN, type ReliefField } from './wax-relief';

export type RGB = [number, number, number];

export interface WaxFrame {
  width: number;
  height: number;
  /** Linear RGB of the wax body. */
  color: RGB;
  /** Linear RGB of the metallic rubbing on the raised relief. */
  accent: RGB;
  /** 0 = molten dome, 1 = fully stamped (eased). */
  stamp: number;
  /** 0 = crisp engraving, 1 = melted away (the relief is read from blurrier mip levels). */
  melt: number;
  /** 0 = intact, 1 = three separated shards (eased, may overshoot slightly). */
  crack: number;
  /** Pointer press depth (0..1). */
  press: number;
  /** Metallic rubbing on the raised relief (0..1). */
  gold: number;
  /** Surface glossiness (0..1). */
  gloss: number;
  /** Key light direction (unit vector; x right, y down, z towards the viewer). */
  light: [number, number, number];
  /** Four (amplitude, phase) pairs for the organic puddle rim. */
  lobes: [number, number, number, number, number, number, number, number];
  /** Three radial fracture angles (radians). */
  crackAngles: [number, number, number];
  /** Fracture hub offset in seal radii. */
  crackHub: [number, number];
  seed: number;
}

const VERT = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uRelief;
uniform vec2 uRes;
uniform vec2 uSize;
uniform vec3 uColor;
uniform vec3 uAccent;
uniform float uStamp;
uniform float uMelt;
uniform float uCrack;
uniform float uPress;
uniform float uGold;
uniform float uGloss;
uniform vec3 uLight;
uniform vec4 uLobes0;
uniform vec4 uLobes1;
uniform vec3 uCrackAngles;
uniform vec2 uCrackHub;
uniform float uSeed;
uniform float uReliefSize;

out vec4 outColor;

const float TAU = 6.28318530718;
const float SEAL = 0.39;              // seal radius as a fraction of the smaller canvas side
const float DIE = ${DIE_RADIUS.toFixed(3)};
const float SPAN = ${RELIEF_SPAN.toFixed(3)};

float gLod;  // relief mip level (pixel footprint + melt)

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 toSrgb(vec3 c) {
  return pow(max(c, 0.0), vec3(1.0 / 2.2));
}

float puddleRadius(float ang) {
  return 1.0
    + uLobes0.x * cos(2.0 * ang + uLobes0.y)
    + uLobes0.z * cos(3.0 * ang + uLobes0.w)
    + uLobes1.x * cos(4.0 * ang + uLobes1.y)
    + uLobes1.z * cos(5.0 * ang + uLobes1.w);
}

float edgeRadius(vec2 q, float spread) {
  return (puddleRadius(atan(q.y, q.x)) + (vnoise(q * 3.1 + uSeed) - 0.5) * 0.03) * spread;
}

float puddleSdf(vec2 q, float spread) {
  return length(q) - edgeRadius(q, spread);
}

// Sideways offset (seal radii) of crack ray i at distance r from the hub: straight runs joined by
// sharp kinks, like a brittle fracture (piecewise linear, two scales).
float kink(float r, float i) {
  float x = r * 6.5 + i * 13.7 + uSeed;
  float f = floor(x);
  float big = mix(hash12(vec2(f, i)), hash12(vec2(f + 1.0, i)), fract(x)) - 0.5;
  float y = r * 23.0 + i * 5.3 - uSeed;
  float g = floor(y);
  float small = mix(hash12(vec2(g, i + 7.0)), hash12(vec2(g + 1.0, i + 7.0)), fract(y)) - 0.5;
  return (big * 0.1 + small * 0.022) * smoothstep(0.0, 0.2, r);
}

// Signed distance (seal radii, approximate) to the wedge of shard s: positive inside. The wedge lies
// between crack rays s and s + 1; each ray bends by its own kinks.
float wedgeDist(vec2 q, int s) {
  vec2 rel = q - uCrackHub;
  float r = max(length(rel), 1e-4);
  float b0 = uCrackAngles.x + kink(r, 0.0) / r;
  float b1 = mod(uCrackAngles.y + kink(r, 1.0) / r - b0 + 2.0 * TAU, TAU);
  float b2 = mod(uCrackAngles.z + kink(r, 2.0) / r - b0 + 2.0 * TAU, TAU);
  float a = mod(atan(rel.y, rel.x) - b0 + 2.0 * TAU, TAU);
  float lo = s == 0 ? 0.0 : (s == 1 ? b1 : b2);
  float hi = s == 0 ? b1 : (s == 1 ? b2 : TAU);
  if (a >= lo && a < hi) return min(a - lo, hi - a) * r;
  return -min(mod(lo - a + TAU, TAU), mod(a - hi + TAU, TAU)) * r;
}

// Screen point -> shard-local point: shard s drifts out along its bisector and turns a little.
vec2 shardLocal(vec2 p, int s) {
  float b1 = mod(uCrackAngles.y - uCrackAngles.x + 2.0 * TAU, TAU);
  float b2 = mod(uCrackAngles.z - uCrackAngles.x + 2.0 * TAU, TAU);
  float lo = s == 0 ? 0.0 : (s == 1 ? b1 : b2);
  float hi = s == 0 ? b1 : (s == 1 ? b2 : TAU);
  float mid = uCrackAngles.x + (lo + hi) * 0.5;
  vec2 v = p - vec2(cos(mid), sin(mid)) * (uCrack * 0.085);
  float rot = (float(s) - 1.0) * 0.06 * uCrack;
  float c = cos(rot);
  float sn = sin(rot);
  return vec2(c * v.x + sn * v.y, -sn * v.x + c * v.y);
}

vec2 relief(vec2 q) {
  return textureLod(uRelief, q * SPAN + 0.5, gLod).rg;
}

// Wax surface height in seal radii at a shard-local point (shard -1 = intact seal).
float heightAt(vec2 q, float spread, int shard) {
  float r = length(q);
  float t = r / edgeRadius(q, spread);
  if (t >= 1.0) return 0.0;
  // Molten: a glossy lens with a rounded meniscus and a slow, liquid unevenness.
  float dome = 0.25 * pow(1.0 - t * t, 0.42) + (vnoise(q * 2.2 + uSeed * 0.7) - 0.5) * 0.012;
  // Stamped: wax squeezed out of the die rises into a rounded lip with faint flow ripples...
  float menisc = sqrt(clamp((1.0 - t) / 0.17, 0.0, 1.0));
  float crest = exp(-pow((r - DIE - 0.07) / 0.09, 2.0));
  float ripple = sin(r * 82.0 + (vnoise(q * 4.0 + uSeed) - 0.5) * 10.0) * 0.0018;
  float lip = menisc * (0.15 + 0.065 * crest + ripple);
  // ...around the flat field of the circular die impression, with the engraving standing proud.
  float inDie = 1.0 - smoothstep(DIE - 0.012, DIE + 0.012, r);
  float field = 0.085 + 0.075 * relief(q).r;
  float h = mix(dome, mix(lip, field, inDie), uStamp);
  if (shard >= 0) {
    float w = wedgeDist(q, shard);
    h *= mix(1.0, 0.3 + 0.7 * smoothstep(0.0, 0.022, w), min(1.0, uCrack * 4.0));
  }
  return h * (1.0 - uPress * 0.06);
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uSize / uRes);
  float sealR = max(1.0, min(uSize.x, uSize.y) * SEAL);
  vec2 p = (css - uSize * 0.5) / sealR;
  if (dot(p, p) > 2.2) {
    outColor = vec4(0.0);
    return;
  }
  float pxu = uSize.x / (uRes.x * sealR);  // one device pixel in seal radii
  float aa = pxu * 0.8;

  gLod = max(0.0, log2(pxu * SPAN * uReliefSize)) + uMelt * 5.0;

  float spread = mix(0.84, 1.0, uStamp) * (1.0 + uPress * 0.02);
  vec3 L = normalize(uLight);
  vec2 toLight = L.xy / max(0.35, L.z) * 0.1;

  // Coverage, the shard under this pixel, and the shadows the wax throws on the paper.
  int shard = -1;
  vec2 q = p;
  float alpha = 0.0;
  float castShadow = 0.0;
  float contact = 0.0;
  if (uCrack <= 0.0005) {
    float sdf = puddleSdf(p, spread);
    alpha = 1.0 - smoothstep(-aa, aa, sdf);
    contact = 1.0 - smoothstep(0.0, 0.035, sdf);
    castShadow = 1.0 - smoothstep(-0.05, 0.16, puddleSdf(p + toLight, spread));
  } else {
    for (int s = 0; s < 3; s++) {
      vec2 x = shardLocal(p, s);
      float d = puddleSdf(x, spread);
      float w = wedgeDist(x, s);
      float cov = (1.0 - smoothstep(-aa, aa, d)) * smoothstep(-aa, aa, w);
      if (cov > alpha) {
        alpha = cov;
        shard = s;
        q = x;
      }
      contact += 1.0 - smoothstep(0.0, 0.045, max(d, -w));
      vec2 xs = shardLocal(p + toLight, s);
      castShadow = max(castShadow, 1.0 - smoothstep(-0.05, 0.16, max(puddleSdf(xs, spread), -wedgeDist(xs, s))));
    }
  }

  float shade = 1.0 - (1.0 - 0.5 * min(contact, 1.0)) * (1.0 - 0.34 * castShadow);
  float gap = clamp(contact - 1.0, 0.0, 1.0);
  shade = mix(shade, 0.8, gap * 0.85);
  vec2 edge = abs(css / uSize - 0.5) * 2.0;
  shade *= 1.0 - smoothstep(0.86, 1.0, max(edge.x, edge.y));
  vec3 shadowCol = mix(vec3(0.12, 0.055, 0.04), toSrgb(uColor) * 0.45, gap * 0.6);
  vec4 paper = vec4(shadowCol * shade, shade);

  if (alpha <= 0.0) {
    outColor = paper;
    return;
  }

  // Normal from central differences of the heightfield (one device pixel apart).
  float e = max(pxu, 0.0025);
  float hl = heightAt(q - vec2(e, 0.0), spread, shard);
  float hr = heightAt(q + vec2(e, 0.0), spread, shard);
  float hu = heightAt(q - vec2(0.0, e), spread, shard);
  float hd = heightAt(q + vec2(0.0, e), spread, shard);
  float h = (hl + hr + hu + hd) * 0.25;
  vec3 N = normalize(vec3((hl - hr) / (2.0 * e), (hu - hd) / (2.0 * e), 1.0));

  vec2 rel = relief(q);
  float r = length(q);
  float inDie = (1.0 - smoothstep(DIE - 0.012, DIE + 0.012, r)) * uStamp;
  // Occlusion in the cavities beside the raised engraving and at the foot of the die wall.
  float cavity = clamp((rel.g - rel.r) * 2.2, 0.0, 1.0) * inDie;
  float wall = exp(-max(0.0, DIE - r) / 0.03) * inDie;
  float ao = (1.0 - 0.5 * cavity) * (1.0 - 0.42 * wall);
  float face = shard >= 0 ? (1.0 - smoothstep(0.0, 0.02, wedgeDist(q, shard))) * min(1.0, uCrack * 4.0) : 0.0;
  float thin = (1.0 - smoothstep(0.0, 0.1, h)) * (1.0 - face);

  vec3 albedo = uColor * (0.93 + 0.14 * vnoise(q * 2.4 + uSeed * 3.1));
  albedo = mix(albedo, albedo * 1.3 + 0.006, face * 0.6);

  float ndl = dot(N, L);
  float wrapD = max(0.0, (ndl + 0.4) / 1.4);
  float hemi = 0.5 + 0.5 * N.z;
  // Diffuse plus light scattered through the thin rim and into the shadowed slopes.
  vec3 wax = albedo * (0.26 * hemi + 0.88 * wrapD) * ao + albedo * (0.9 * thin + 0.25 * (1.0 - wrapD)) * 0.45;

  // Studio reflections: a key softbox (follows the pointer), a dimmer fill opposite and the room.
  vec3 R = vec3(2.0 * N.z * N.xy, 2.0 * N.z * N.z - 1.0);
  float gloss = clamp(uGloss + (1.0 - uStamp) * 0.15 - face * 0.5, 0.0, 1.0);
  float soft = mix(0.34, 0.07, gloss);
  float key = 1.0 - smoothstep(0.24 - soft, 0.24 + soft, acos(clamp(dot(R, L), -1.0, 1.0)));
  vec3 Lf = normalize(vec3(-L.xy, L.z * 1.3));
  float fill = 1.0 - smoothstep(0.4 - soft, 0.4 + soft, acos(clamp(dot(R, Lf), -1.0, 1.0)));
  float sky = smoothstep(-0.2, 1.0, R.z);
  float fres = 0.04 + 0.96 * pow(1.0 - max(N.z, 0.0), 5.0);
  float specOcc = mix(1.0, ao, 0.7);
  wax += vec3(fres * (0.18 + 0.5 * sky + 16.0 * key * mix(0.45, 1.0, gloss) + 1.4 * fill) * specOcc);

  // Gold rubbed onto the tops of the engraving, a little patchy like a hand-applied finish.
  float wear = 0.7 + 0.3 * vnoise(q * 16.0 + uSeed * 5.0);
  float goldMask = smoothstep(0.45, 0.85, rel.r) * uGold * inDie * (1.0 - uMelt) * wear * (1.0 - face);
  vec3 goldCol = uAccent * (0.1 + 0.25 * wrapD * ao) + uAccent * (0.35 * sky + 9.0 * key + 1.6 * fill) * specOcc * 0.5;
  vec3 col = mix(wax, goldCol, goldMask);

  // Soft shoulder: highlights roll off towards white instead of clipping.
  float peak = max(col.r, max(col.g, col.b));
  col += max(0.0, peak - 1.0) * 0.3;
  vec3 over = max(col - 0.85, 0.0);
  col = min(col, vec3(0.85)) + 0.15 * (1.0 - exp(-over / 0.15));

  outColor = vec4(toSrgb(col) * alpha, alpha) + paper * (1.0 - alpha);
}
`;

const UNIFORMS = [
  'uRelief',
  'uRes',
  'uSize',
  'uColor',
  'uAccent',
  'uStamp',
  'uMelt',
  'uCrack',
  'uPress',
  'uGold',
  'uGloss',
  'uLight',
  'uLobes0',
  'uLobes1',
  'uCrackAngles',
  'uCrackHub',
  'uSeed',
  'uReliefSize',
] as const;

type Locations = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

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
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`link: ${gl.getProgramInfoLog(program)}`);
  }
  return program;
}

export class WaxRenderer {
  readonly gl: WebGL2RenderingContext;
  readonly software: boolean;
  #program: WebGLProgram;
  #loc: Locations;
  #vao: WebGLVertexArrayObject;
  #relief: WebGLTexture;
  #reliefSize = 1;

  static create(canvas: HTMLCanvasElement): WaxRenderer | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
      });
    } catch {
      return null;
    }
    if (!gl) return null;
    try {
      return new WaxRenderer(gl);
    } catch (error) {
      console.warn('[ai-native-effects] wax-seal: WebGL setup failed, using the fallback.', error);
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
    this.#relief = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#relief);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, 1, 1, 0, gl.RG, gl.FLOAT, new Float32Array(2));
  }

  /** Uploads the relief mip chain (float pairs, stored as RG16F, which WebGL2 can filter). */
  setRelief(field: ReliefField): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#relief);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    let side = field.size;
    field.levels.forEach((data, level) => {
      gl.texImage2D(gl.TEXTURE_2D, level, gl.RG16F, side, side, 0, gl.RG, gl.FLOAT, data);
      side = Math.max(1, side >> 1);
    });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, field.levels.length - 1);
    this.#reliefSize = field.size;
  }

  render(f: WaxFrame): void {
    const gl = this.gl;
    const l = this.#loc;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    gl.useProgram(this.#program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#relief);
    gl.uniform1i(l.uRelief, 0);
    gl.uniform1f(l.uReliefSize, this.#reliefSize);
    gl.uniform2f(l.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(l.uSize, f.width, f.height);
    gl.uniform3fv(l.uColor, f.color);
    gl.uniform3fv(l.uAccent, f.accent);
    gl.uniform1f(l.uStamp, f.stamp);
    gl.uniform1f(l.uMelt, f.melt);
    gl.uniform1f(l.uCrack, f.crack);
    gl.uniform1f(l.uPress, f.press);
    gl.uniform1f(l.uGold, f.gold);
    gl.uniform1f(l.uGloss, f.gloss);
    gl.uniform3fv(l.uLight, f.light);
    gl.uniform4f(l.uLobes0, f.lobes[0], f.lobes[1], f.lobes[2], f.lobes[3]);
    gl.uniform4f(l.uLobes1, f.lobes[4], f.lobes[5], f.lobes[6], f.lobes[7]);
    gl.uniform3fv(l.uCrackAngles, f.crackAngles);
    gl.uniform2fv(l.uCrackHub, f.crackHub);
    gl.uniform1f(l.uSeed, f.seed % 97);
    gl.bindVertexArray(this.#vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.#relief);
    gl.deleteProgram(this.#program);
    gl.deleteVertexArray(this.#vao);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
