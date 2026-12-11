import type { Params, Species } from "./types.ts";

/** Kernel core functions on r in [0, 1], indexed by kn - 1 (LeniaND.py Automaton.kernel_core). */
export const KERNEL_CORES = [
  { label: "Polynomial", f: (r: number) => (4 * r * (1 - r)) ** 4 },
  { label: "Exponential", f: (r: number) => (r <= 0 || r >= 1 ? 0 : Math.exp(4 - 1 / (r * (1 - r)))) },
  { label: "Step", f: (r: number) => (r >= 0.25 && r <= 0.75 ? 1 : 0) },
  { label: "Staircase", f: (r: number) => (r >= 0.25 && r <= 0.75 ? 1 : r < 0.25 ? 0.5 : 0) },
] as const;

/** Growth functions of potential u, indexed by gn - 1 (LeniaND.py Automaton.growth_func). Range [-1, 1]. */
export const GROWTHS = [
  { label: "Polynomial", f: (u: number, m: number, s: number) => Math.max(0, 1 - (u - m) ** 2 / (9 * s * s)) ** 4 * 2 - 1 },
  { label: "Gaussian", f: (u: number, m: number, s: number) => Math.exp(-((u - m) ** 2) / (2 * s * s)) * 2 - 1 },
  { label: "Step", f: (u: number, m: number, s: number) => (Math.abs(u - m) <= s ? 1 : -1) },
] as const;

/** Slider and input limits. Wide enough for every species in the catalogue. */
export const LIMITS = {
  R: { min: 2, max: 36, step: 1 },
  T: { min: 1, max: 1280, step: 1 },
  m: { min: 0.001, max: 1, step: 0.001 },
  s: { min: 0.0001, max: 0.4, step: 0.0001 },
  peak: { min: 0, max: 1, step: 1 / 12 },
  shells: 4,
} as const;

/** "1/2,1,2/3" -> [0.5, 1, 0.667]. Bad parts become 0; values are clamped to [0, 1]. */
export function parseB(st: string): number[] {
  const out = st
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [n, d] = p.split("/").map(Number);
      const v = d === undefined ? n : n / d;
      return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
    });
  return out.length ? out.slice(0, LIMITS.shells) : [1];
}

/** [0.5, 1] -> "1/2,1", using twelfths where exact, else up to 4 decimals. */
export function formatB(b: number[]): string {
  return b
    .map((v) => {
      const t = Math.round(v * 12);
      if (Math.abs(v * 12 - t) > 1e-6) return String(Math.round(v * 1e4) / 1e4);
      if (t === 0) return "0";
      if (t === 12) return "1";
      const g = gcd(t, 12);
      return `${t / g}/${12 / g}`;
    })
    .join(",");
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

export function speciesParams(sp: Species): Params {
  return { ...sp.params, b: parseB(sp.params.b) };
}

/** Kernel value at normalised distance r (0..1): shell profile scaled by that shell's peak. LeniaND.py kernel_shell. */
export function kernelShell(r: number, b: number[], kn: number): number {
  if (r >= 1) return 0;
  const B = b.length;
  const Br = B * r;
  const peak = b[Math.min(Math.floor(Br), B - 1)];
  const core = KERNEL_CORES[kn - 1] ?? KERNEL_CORES[0];
  return core.f(Math.min(Br % 1, 1)) * peak;
}

export interface Kernel {
  /** Taps as (dx, dy, weight) triples; weights sum to 1. */
  taps: Float32Array;
  count: number;
}

/** Nonzero kernel taps within radius R, normalised to sum 1. */
export function buildKernel(p: Pick<Params, "R" | "b" | "kn">): Kernel {
  const R = Math.max(1, Math.round(p.R));
  const list: number[] = [];
  let sum = 0;
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const w = kernelShell(Math.hypot(dx, dy) / R, p.b, p.kn);
      if (w > 1e-9) {
        list.push(dx, dy, w);
        sum += w;
      }
    }
  }
  const taps = new Float32Array(list);
  if (sum > 0) for (let i = 2; i < taps.length; i += 3) taps[i] /= sum;
  return { taps, count: list.length / 3 };
}

export function growth(u: number, p: Pick<Params, "m" | "s" | "gn">): number {
  const g = GROWTHS[p.gn - 1] ?? GROWTHS[0];
  return g.f(u, p.m, p.s);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Clamps every field to LIMITS and rounds the integer ones. */
export function sanitize(p: Params): Params {
  return {
    R: Math.round(clamp(p.R, LIMITS.R.min, LIMITS.R.max)),
    T: Math.round(clamp(p.T, LIMITS.T.min, LIMITS.T.max)),
    b: p.b.length ? p.b.slice(0, LIMITS.shells).map((v) => clamp(v, 0, 1)) : [1],
    m: clamp(p.m, LIMITS.m.min, LIMITS.m.max),
    s: clamp(p.s, LIMITS.s.min, LIMITS.s.max),
    kn: Math.round(clamp(p.kn, 1, KERNEL_CORES.length)),
    gn: Math.round(clamp(p.gn, 1, GROWTHS.length)),
  };
}
