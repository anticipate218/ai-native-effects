/**
 * WebGL2 renderer for `<ane-wax-seal>`: one full-panel fragment shader renders a 3D poured
 * sealing-wax puddle with an embossed brass-die relief, subsurface scattering, interactive
 * studio lighting, and a 3-way brittle fracture animation.
 */

export type RGB = [number, number, number];

export interface WaxFrame {
  width: number;
  height: number;
  /** Linear RGB of the wax body. */
  color: RGB;
  /** Linear RGB of the metallic highlight rubbed on raised relief. */
  accent: RGB;
  /** 0 = molten dome, 1 = fully stamped with raised rim and relief. */
  stamp: number;
  /** 0 = intact, 1 = fractured into 3 separated shards. */
  crack: number;
  /** Interactive press/tilt depth (0..1). */
  press: number;
  /** Metallic rubbing intensity on raised relief (0..1). */
  gold: number;
  /** Surface glossiness (0..1). */
  gloss: number;
  /** Light direction (normalised 3D vector, y points down). */
  light: [number, number, number];
  /** 4 (amplitude, phase) pairs for the organic puddle rim. */
  lobes: [number, number, number, number, number, number, number, number];
  /** 3 radial fracture angles (radians). */
  crackAngles: [number, number, number];
  /** Fracture hub offset in normalised seal radius. */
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

out vec4 outColor;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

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
  float r = 1.0
    + uLobes0.x * cos(2.0 * ang + uLobes0.y)
    + uLobes0.z * cos(3.0 * ang + uLobes0.w)
    + uLobes1.x * cos(4.0 * ang + uLobes1.y)
    + uLobes1.z * cos(5.0 * ang + uLobes1.w);
  return r;
}

// Normalised signed distance to the wax puddle edge (< 0 inside, > 0 outside).
float puddleSdf(vec2 q, float spread) {
  float ang = atan(q.y, q.x);
  float edge = puddleRadius(ang) * spread;
  float wobble = (vnoise(q * 3.4 + uSeed) - 0.5) * 0.028;
  return length(q) - (edge + wobble);
}

// Which of the 3 fracture sectors (0, 1, 2) a point lies in, with jagged crack lines.
int crackSector(vec2 q) {
  vec2 rel = q - uCrackHub;
  float r = length(rel);
  float ang = atan(rel.y, rel.x);
  // Subtle deterministic jaggedness along the radial crack
  float jag = (vnoise(rel * 11.0 + uSeed * 1.7) - 0.5) * 0.14 * smoothstep(0.02, 0.35, r);
  float a = mod(ang + jag - uCrackAngles.x + TAU * 2.0, TAU);
  float b1 = mod(uCrackAngles.y - uCrackAngles.x + TAU * 2.0, TAU);
  float b2 = mod(uCrackAngles.z - uCrackAngles.x + TAU * 2.0, TAU);
  if (a < b1) return 0;
  if (a < b2) return 1;
  return 2;
}

vec2 sectorBisector(int s) {
  float a0 = uCrackAngles.x;
  float a1 = uCrackAngles.y;
  float a2 = uCrackAngles.z;
  float b1 = mod(a1 - a0 + TAU * 2.0, TAU);
  float b2 = mod(a2 - a0 + TAU * 2.0, TAU);
  float mid = 0.0;
  if (s == 0) mid = a0 + b1 * 0.5;
  else if (s == 1) mid = a0 + (b1 + b2) * 0.5;
  else mid = a0 + (b2 + TAU) * 0.5;
  return vec2(cos(mid), sin(mid));
}

float reliefAt(vec2 q) {
  vec2 uv = q * 0.64 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture(uRelief, uv).r;
}

// Surface height in seal-radius units.
float waxHeight(vec2 q, float spread) {
  float ang = atan(q.y, q.x);
  float edge = puddleRadius(ang) * spread + (vnoise(q * 3.4 + uSeed) - 0.5) * 0.028;
  float d = length(q) / max(0.001, edge);

  // Molten dome
  float dome = sqrt(max(0.0, 1.0 - min(1.0, d * d))) * 0.48;

  // Stamped wax: thick squished outer lip + depressed inner well + embossed die relief
  float outerSlope = smoothstep(1.02, 0.84, d);
  float lipRidge = exp(-pow((d - 0.82) / 0.13, 2.0)) * 0.28;
  float wellDrop = smoothstep(0.76, 0.66, d) * 0.16;
  float rel = reliefAt(q) * smoothstep(0.74, 0.64, d) * 0.15;
  float stamped = outerSlope * 0.44 + lipRidge - wellDrop + rel;

  // Subtle poured-wax micro-undulation
  float micro = (vnoise(q * 9.5 + uSeed * 2.3) - 0.5) * 0.014;
  float h = mix(dome, stamped, uStamp) + micro;
  // Slight interactive press compression
  h *= 1.0 - uPress * 0.08;
  return max(0.0, h);
}

void main() {
  // CSS pixel coordinates (y points down)
  vec2 fragCss = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uSize / uRes);
  float minDim = min(uSize.x, uSize.y);
  float sealR = max(1.0, minDim * 0.40);
  vec2 p = (fragCss - uSize * 0.5) / sealR;

  float spread = mix(0.84, 1.0, uStamp) * (1.0 + uPress * 0.025);
  float px = 1.6 / sealR;

  // Resolve shard inverse transform when cracked
  vec2 q = p;
  float alpha = 0.0;
  float sdf = 1.0;

  if (uCrack <= 0.001) {
    sdf = puddleSdf(p, spread);
    alpha = 1.0 - smoothstep(-px, px, sdf);
  } else {
    float sep = uCrack * 0.12;
    for (int s = 0; s < 3; s++) {
      vec2 dir = sectorBisector(s);
      float rot = (float(s) - 1.0) * 0.045 * uCrack;
      float cr = cos(-rot);
      float sr = sin(-rot);
      vec2 shifted = p - dir * sep;
      vec2 inv = vec2(cr * shifted.x - sr * shifted.y, sr * shifted.x + cr * shifted.y);
      if (crackSector(inv) == s) {
        float d = puddleSdf(inv, spread);
        if (d < px) {
          q = inv;
          sdf = d;
          alpha = 1.0 - smoothstep(-px, px, d);
          break;
        }
      }
    }
  }

  // Soft contact drop shadow underneath the seal
  vec3 L = normalize(uLight);
  vec2 shadowP = p + L.xy * 0.095;
  float shadowSdf = puddleSdf(shadowP, spread);
  float shadowMask = (1.0 - smoothstep(-0.08, 0.22, shadowSdf)) * (1.0 - uCrack * 0.35);
  vec4 bgShadow = vec4(0.0, 0.0, 0.0, shadowMask * 0.38);

  if (alpha <= 0.001) {
    outColor = bgShadow;
    return;
  }

  // Finite-difference normal from the wax heightfield
  float eps = max(0.004, 1.2 / sealR);
  float hC = waxHeight(q, spread);
  float hx = waxHeight(q + vec2(eps, 0.0), spread) - waxHeight(q - vec2(eps, 0.0), spread);
  float hy = waxHeight(q + vec2(0.0, eps), spread) - waxHeight(q - vec2(0.0, eps), spread);
  vec3 N = normalize(vec3(-hx / (2.0 * eps), -hy / (2.0 * eps), 1.0));

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);
  float ndl = dot(N, L);
  float wrapDiff = max(0.0, (ndl + 0.32) / 1.32);
  float ndh = max(0.0, dot(N, H));
  float fresnel = pow(1.0 - max(0.0, dot(N, V)), 3.0);

  // Subsurface scattering: warm translucent glow in mid-shadows and thin edges
  float edgeThin = smoothstep(-0.18, 0.0, sdf);
  float sss = pow(max(0.0, 1.0 - abs(ndl)), 2.2) * 0.24 + edgeThin * 0.16;
  vec3 sssTint = uColor * vec3(1.45, 0.85, 0.65);

  // Metallic gold rubbing on raised relief peaks
  float relVal = reliefAt(q);
  float goldMask = smoothstep(0.38, 0.82, relVal) * uGold * uStamp;
  vec3 baseCol = mix(uColor, uAccent, goldMask * 0.82);

  // Ambient occlusion inside the recessed well rim
  float ang = atan(q.y, q.x);
  float dNorm = length(q) / max(0.001, puddleRadius(ang) * spread);
  float grooveAo = 1.0 - 0.24 * exp(-pow((dNorm - 0.70) / 0.045, 2.0)) * uStamp;
  float reliefAo = 1.0 - 0.14 * (1.0 - relVal) * smoothstep(0.72, 0.62, dNorm) * uStamp;

  // Glossy wax specular (molten wax is slightly shinier)
  float gloss = mix(min(1.0, uGloss + 0.16), uGloss, uStamp);
  float specBroad = pow(ndh, mix(18.0, 38.0, gloss)) * (0.08 + 0.09 * gloss);
  float specSharp = pow(ndh, mix(56.0, 160.0, gloss)) * (0.24 + 0.36 * gloss);
  vec3 specColor = mix(vec3(1.0, 0.96, 0.93), uAccent * 1.35, goldMask);

  // Subtle cool-warm studio rim light
  vec3 rimLight = vec3(0.10, 0.10, 0.12) * fresnel * (0.4 + 0.6 * gloss);

  vec3 col = baseCol * (0.20 + 0.88 * wrapDiff) * grooveAo * reliefAo
           + sssTint * sss * (1.0 - goldMask * 0.7)
           + specColor * (specBroad + specSharp) * (1.0 + goldMask * 0.85)
           + rimLight;

  // Subtle darker bevel along the very outer rim
  col *= 1.0 - 0.18 * smoothstep(-0.06, 0.0, sdf);

  // Soft highlight roll-off
  col = col / (1.0 + max(vec3(0.0), col - 0.85) * 0.45);
  vec3 srgb = toSrgb(col);

  // Premultiplied alpha composite over the contact shadow
  vec4 wax = vec4(srgb * alpha, alpha);
  outColor = wax + bgShadow * (1.0 - alpha);
}
`;

const UNIFORMS = [
  'uRelief',
  'uRes',
  'uSize',
  'uColor',
  'uAccent',
  'uStamp',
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
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  }

  setRelief(data: Uint8Array, size: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#relief);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, data);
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
    gl.uniform2f(l.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(l.uSize, f.width, f.height);
    gl.uniform3fv(l.uColor, f.color);
    gl.uniform3fv(l.uAccent, f.accent);
    gl.uniform1f(l.uStamp, f.stamp);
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
