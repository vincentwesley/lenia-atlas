import { buildKernel } from "./params.ts";
import type { Params } from "./types.ts";

export class GpuUnsupportedError extends Error {}

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Shared by the step and the inside view: the growth function G and the potential U (sum of kernel taps over the torus).
const LENIA_FN = `
uniform sampler2D uState;
uniform sampler2D uTaps;
uniform int uCount;
uniform int uN;
uniform float uDt;
uniform float uM;
uniform float uS;
uniform int uGn;

float growth(float u) {
  float d = u - uM;
  if (uGn == 1) {
    float t = max(0.0, 1.0 - d * d / (9.0 * uS * uS));
    t *= t;
    return t * t * 2.0 - 1.0;
  }
  if (uGn == 2) return exp(-d * d / (2.0 * uS * uS)) * 2.0 - 1.0;
  return abs(d) <= uS ? 1.0 : -1.0;
}

float potential(ivec2 p) {
  int mask = uN - 1;
  float u = 0.0;
  for (int i = 0; i < uCount; i++) {
    vec4 t = texelFetch(uTaps, ivec2(i & 63, i >> 6), 0);
    ivec2 q = (p + ivec2(t.xy) + uN) & mask;
    u += t.z * texelFetch(uState, q, 0).r;
  }
  return u;
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;`;

// One Lenia step: A' = clip(A + dt * G(U)).
const STEP = `${HEAD}${LENIA_FN}
out vec4 outColor;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float a = texelFetch(uState, p, 0).r;
  outColor = vec4(clamp(a + uDt * growth(potential(p)), 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

// The inside view: the potential U in red and the actual change per unit of time, (A' - A) / dt, in green. The change
// is what the step really does: empty cells far from anything have G = -1 but stay at 0, so they show no change.
const FIELD = `${HEAD}${LENIA_FN}
out vec4 outColor;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float a = texelFetch(uState, p, 0).r;
  float u = potential(p);
  float next = clamp(a + uDt * growth(u), 0.0, 1.0);
  outColor = vec4(u, (next - a) / uDt, 0.0, 1.0);
}`;

// Draws the world with a four-stop palette, bilinear-sampled by hand (float textures may lack linear filtering).
// The view is a window on the torus: centre uCenter (cells, row 0 at the top) and uSpan cells across the shorter side.
// uMode 0 draws the cells, 1 the potential U (uM, the growth centre, sits mid-palette), 2 the change: uUp where cells
// grow, uDown where they shrink, over the background.
const DRAW = `${HEAD}
uniform sampler2D uState;
uniform sampler2D uField;
uniform int uN;
uniform int uMode;
uniform float uM;
uniform vec2 uView;
uniform vec2 uCenter;
uniform float uSpan;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uUp;
uniform vec3 uDown;
out vec4 outColor;

vec2 texel(ivec2 q) {
  q &= uN - 1;
  return uMode == 0 ? vec2(texelFetch(uState, q, 0).r, 0.0) : texelFetch(uField, q, 0).rg;
}

vec3 ramp(float v) {
  return v < 0.33 ? mix(uC0, uC1, v / 0.33) : v < 0.66 ? mix(uC1, uC2, (v - 0.33) / 0.33) : mix(uC2, uC3, (v - 0.66) / 0.34);
}

void main() {
  vec2 d = (gl_FragCoord.xy - 0.5 * uView) / min(uView.x, uView.y);
  vec2 f = uCenter + vec2(d.x, -d.y) * uSpan - 0.5;
  f = mod(f, float(uN));
  ivec2 i = ivec2(floor(f));
  vec2 w = fract(f);
  ivec2 o = ivec2(uN);
  vec2 v = mix(mix(texel(i + o), texel(i + o + ivec2(1, 0)), w.x),
               mix(texel(i + o + ivec2(0, 1)), texel(i + o + ivec2(1, 1)), w.x), w.y);
  vec3 c;
  if (uMode == 0) c = ramp(v.x);
  else if (uMode == 1) c = ramp(clamp(0.5 * v.x / uM, 0.0, 1.0));
  else c = mix(uC0, v.y >= 0.0 ? uUp : uDown, smoothstep(0.0, 1.0, abs(v.y)));
  outColor = vec4(c, 1.0);
}`;

// Sandbox brush: paints soft random cells (uMode 1) or wipes them (uMode -1) in a disc on the torus, the same soft edge as
// sandbox.ts brushWeight. Runs as one pass into the other state texture.
const BRUSH = `${HEAD}
uniform sampler2D uState;
uniform int uN;
uniform vec2 uAt;
uniform float uR;
uniform float uMode;
uniform float uSeed;
out vec4 outColor;

float hash(vec2 p) { return fract(sin(dot(p + uSeed, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float a = texelFetch(uState, p, 0).r;
  vec2 d = abs(vec2(p) + 0.5 - uAt);
  d = min(d, float(uN) - d);
  float t = clamp((length(d) - uR * 0.5) / (uR * 0.5), 0.0, 1.0);
  float w = length(d) >= uR ? 0.0 : 1.0 - t * t * (3.0 - 2.0 * t);
  float v = uMode > 0.0 ? max(a, w * hash(vec2(p))) : a * (1.0 - w);
  outColor = vec4(v, 0.0, 0.0, 1.0);
}`;

const TAP_COLS = 64;

type Rgb = [number, number, number];

/** What the world canvas shows: the cells, the potential U, or the change each cell is going through. */
export type Show = "cells" | "potential" | "growth";
const SHOW_MODE: Record<Show, number> = { cells: 0, potential: 1, growth: 2 };

/** An inside view to draw in place of the cells, with the growth view's colours for growing and shrinking cells. */
export interface Inside {
  show: Show;
  up: Rgb;
  down: Rgb;
}

/** A window on the world: centre in cells (row 0 at the top) and cells across the canvas's shorter side. */
export interface View {
  cx: number;
  cy: number;
  span: number;
}

/** Lenia on the GPU with WebGL2: ping-pong R32F state textures and a tap-list kernel texture. */
export class GpuLenia {
  readonly gl: WebGL2RenderingContext;
  n = 0;
  steps = 0;
  private stepProg: WebGLProgram;
  private drawProg: WebGLProgram;
  private brushProg: WebGLProgram;
  private fieldProg: WebGLProgram;
  private fieldTex: WebGLTexture | null = null;
  private fieldFbo: WebGLFramebuffer | null = null;
  /** The field texture no longer matches the cells or the rule. */
  private fieldStale = true;
  private vao: WebGLVertexArrayObject;
  private tex: WebGLTexture[] = [];
  private fbo: WebGLFramebuffer[] = [];
  private cur = 0;
  private taps: WebGLTexture;
  private tapCount = 0;
  private kernelKey = "";
  private p: Params | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, depth: false, preserveDrawingBuffer: true });
    if (!gl) throw new GpuUnsupportedError("WebGL2 is not available in this browser.");
    if (!gl.getExtension("EXT_color_buffer_float")) {
      throw new GpuUnsupportedError("This GPU cannot render to float textures (EXT_color_buffer_float).");
    }
    this.gl = gl;
    this.stepProg = this.program(STEP);
    this.drawProg = this.program(DRAW);
    this.brushProg = this.program(BRUSH);
    this.fieldProg = this.program(FIELD);
    this.vao = gl.createVertexArray()!;
    this.taps = gl.createTexture()!;
    const rule = ["uState", "uTaps", "uCount", "uN", "uDt", "uM", "uS", "uGn"];
    for (const [tag, prog, names] of [
      ["s.", this.stepProg, rule],
      ["f.", this.fieldProg, rule],
      ["d.", this.drawProg, ["uState", "uField", "uN", "uMode", "uM", "uView", "uCenter", "uSpan", "uC0", "uC1", "uC2", "uC3", "uUp", "uDown"]],
      ["b.", this.brushProg, ["uState", "uN", "uAt", "uR", "uMode", "uSeed"]],
    ] as const) {
      for (const name of names) this.u[tag + name] = gl.getUniformLocation(prog, name);
    }
  }

  private program(frag: string): WebGLProgram {
    const gl = this.gl;
    const prog = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? "shader error");
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link error");
    return prog;
  }

  private floatTexture(w: number, h: number, format: number, internal: number, data: Float32Array | null): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.FLOAT, data);
    return t;
  }

  /** Loads an n by n world (n a power of two), row 0 at the top. */
  load(cells: Float32Array, n: number): void {
    const gl = this.gl;
    if (n !== this.n) {
      for (const t of this.tex) gl.deleteTexture(t);
      for (const f of this.fbo) gl.deleteFramebuffer(f);
      gl.deleteTexture(this.fieldTex);
      gl.deleteFramebuffer(this.fieldFbo);
      this.fieldTex = this.fieldFbo = null;
      this.tex = [0, 1].map(() => this.floatTexture(n, n, gl.RED, gl.R32F, null));
      this.fbo = this.tex.map((t) => {
        const f = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new GpuUnsupportedError("This GPU cannot render to float textures.");
        }
        return f;
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.n = n;
    }
    this.cur = 0;
    this.steps = 0;
    this.fieldStale = true;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.FLOAT, cells);
  }

  /** Replaces the cells without restarting the clock (dropping a creature into a running world). */
  write(cells: Float32Array): void {
    const gl = this.gl;
    if (!this.n || cells.length !== this.n * this.n) return;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.n, this.n, gl.RED, gl.FLOAT, cells);
    this.fieldStale = true;
  }

  /** Paints (mode 1: soft random cells) or wipes (mode -1) a disc of radius r cells centred on (x, y), row 0 at the top. */
  brush(x: number, y: number, r: number, mode: 1 | -1): void {
    const gl = this.gl;
    if (!this.n) return;
    gl.useProgram(this.brushProg);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, this.n, this.n);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]);
    gl.uniform1i(this.u["b.uState"], 0);
    gl.uniform1i(this.u["b.uN"], this.n);
    // the state texture's row 0 is the world's top row, and gl_FragCoord counts texels from that row
    gl.uniform2f(this.u["b.uAt"], x, y);
    gl.uniform1f(this.u["b.uR"], r);
    gl.uniform1f(this.u["b.uMode"], mode);
    gl.uniform1f(this.u["b.uSeed"], Math.random() * 100);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[1 - this.cur]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.cur = 1 - this.cur;
    this.fieldStale = true;
  }

  setParams(p: Params): void {
    this.p = p;
    this.fieldStale = true;
    const key = `${p.R}|${p.b.join(",")}|${p.kn}`;
    if (key === this.kernelKey) return;
    this.kernelKey = key;
    const k = buildKernel(p);
    const rows = Math.max(1, Math.ceil(k.count / TAP_COLS));
    const data = new Float32Array(TAP_COLS * rows * 4);
    for (let i = 0; i < k.count; i++) data.set([k.taps[i * 3], k.taps[i * 3 + 1], k.taps[i * 3 + 2], 0], i * 4);
    const gl = this.gl;
    gl.deleteTexture(this.taps);
    this.taps = this.floatTexture(TAP_COLS, rows, gl.RGBA, gl.RGBA32F, data);
    this.tapCount = k.count;
  }

  /** Texture reads per step: a rough GPU cost, used to keep frames short on slow GPUs. */
  get cost(): number {
    return this.tapCount * this.n * this.n;
  }

  step(count = 1): void {
    const gl = this.gl;
    const p = this.p;
    if (!p || !this.n) return;
    this.useRule(this.stepProg, "s.", p);
    for (let i = 0; i < count; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[1 - this.cur]);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.cur = 1 - this.cur;
      this.steps++;
    }
    this.fieldStale = true;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Binds a program that runs the rule (step or inside view) and sets its uniforms; texture unit 0 is left active. */
  private useRule(prog: WebGLProgram, tag: string, p: Params): void {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, this.n, this.n);
    gl.uniform1i(this.u[tag + "uState"], 0);
    gl.uniform1i(this.u[tag + "uTaps"], 1);
    gl.uniform1i(this.u[tag + "uCount"], this.tapCount);
    gl.uniform1i(this.u[tag + "uN"], this.n);
    gl.uniform1f(this.u[tag + "uDt"], 1 / p.T);
    gl.uniform1f(this.u[tag + "uM"], p.m);
    gl.uniform1f(this.u[tag + "uS"], p.s);
    gl.uniform1i(this.u[tag + "uGn"], p.gn);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.taps);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Computes the inside view (potential and change) of the current cells into the field texture, when stale. Costs one step. */
  private computeField(): void {
    const gl = this.gl;
    if (!this.p || !this.fieldStale) return;
    this.fieldStale = false;
    if (!this.fieldTex) {
      this.fieldTex = this.floatTexture(this.n, this.n, gl.RG, gl.RG32F, null);
      this.fieldFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fieldFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fieldTex, 0);
    }
    this.useRule(this.fieldProg, "f.", this.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fieldFbo);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Draws the world (the cells, or with `show` an inside view); without a view, the whole torus. */
  draw(palette: [Rgb, Rgb, Rgb, Rgb], view?: View, inside?: Inside): void {
    const gl = this.gl;
    if (!this.n) return;
    const mode = this.p && inside ? SHOW_MODE[inside.show] : 0;
    if (mode) this.computeField();
    const v = view ?? { cx: this.n / 2, cy: this.n / 2, span: this.n };
    const { width, height } = this.canvas;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.drawProg);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, mode ? this.fieldTex : this.tex[this.cur]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]);
    gl.uniform1i(this.u["d.uState"], 0);
    gl.uniform1i(this.u["d.uField"], 1);
    gl.uniform1i(this.u["d.uN"], this.n);
    gl.uniform1i(this.u["d.uMode"], mode);
    gl.uniform1f(this.u["d.uM"], this.p?.m ?? 0.15);
    gl.uniform2f(this.u["d.uView"], width, height);
    gl.uniform2f(this.u["d.uCenter"], v.cx, v.cy);
    gl.uniform1f(this.u["d.uSpan"], v.span);
    palette.forEach((c, i) => gl.uniform3fv(this.u[`d.uC${i}`], c));
    gl.uniform3fv(this.u["d.uUp"], inside?.up ?? palette[2]);
    gl.uniform3fv(this.u["d.uDown"], inside?.down ?? palette[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Reads the world back (row 0 at the top). Slow: call occasionally. */
  read(): Float32Array {
    const gl = this.gl;
    const n = this.n;
    const rgba = new Float32Array(n * n * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[this.cur]);
    gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, rgba);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) out[i] = rgba[i * 4];
    return out;
  }
}
