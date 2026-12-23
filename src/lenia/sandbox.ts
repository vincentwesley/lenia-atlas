// Sandbox: the world as a petri dish. Pure helpers for dropping creatures, painting and random soups, so they run in Node tests;
// the GPU brush in gpu.ts applies the same soft disc as `brushWeight` here.
import type { Grid } from "./types.ts";

/** A window on the torus, as drawn: centre in cells (row 0 at the top) and cells across the canvas's shorter side. */
export interface ViewWindow {
  cx: number;
  cy: number;
  span: number;
}

/** The world cell under a point of the canvas (CSS pixels from its top left), wrapped onto the n by n torus. Matches the DRAW shader. */
export function pointerToCell(px: number, py: number, w: number, h: number, v: ViewWindow, n: number): [number, number] {
  const m = Math.min(w, h) || 1;
  const x = v.cx + ((px - w / 2) / m) * v.span;
  const y = v.cy + ((py - h / 2) / m) * v.span;
  return [((x % n) + n) % n, ((y % n) + n) % n];
}

/** Shortest distance between two coordinates on a ring of n cells. */
export const ringDelta = (a: number, b: number, n: number): number => {
  const d = Math.abs(a - b) % n;
  return Math.min(d, n - d);
};

/** Soft brush: 1 inside half the radius, easing to 0 at the edge. */
export function brushWeight(dist: number, r: number): number {
  if (dist >= r) return 0;
  const t = Math.max(0, (dist - r / 2) / (r / 2));
  return 1 - t * t * (3 - 2 * t);
}

/** A grid turned by `turns` quarter turns clockwise (0 to 3). */
export function rotate(g: Grid, turns: number): Grid {
  const q = ((turns % 4) + 4) % 4;
  if (!q) return g;
  const w = q % 2 ? g.h : g.w, h = q % 2 ? g.w : g.h;
  const data = new Float32Array(w * h);
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      const [nx, ny] = q === 1 ? [g.h - 1 - y, x] : q === 2 ? [g.w - 1 - x, g.h - 1 - y] : [y, g.w - 1 - x];
      data[ny * w + nx] = g.data[y * g.w + x];
    }
  return { w, h, data };
}

/** Puts a copy of `g` into the world centred on (cx, cy), wrapping round the torus. Each cell keeps the larger of the two values,
 *  so a creature dropped next to another doesn't erase it. Returns a new array. */
export function stamp(world: Float32Array, n: number, g: Grid, cx: number, cy: number): Float32Array {
  const out = world.slice();
  const ox = Math.round(cx - g.w / 2), oy = Math.round(cy - g.h / 2);
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      const v = g.data[y * g.w + x];
      if (v <= 0) continue;
      const i = (((oy + y) % n) + n) % n * n + ((((ox + x) % n) + n) % n);
      if (v > out[i]) out[i] = v;
    }
  return out;
}

/** Small fast seeded random numbers (mulberry32): the same seed gives the same soup. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random soup like Lenia's "random" start: `count` square patches of uniform noise, each about 2R across, anywhere on the torus. */
export function soup(n: number, R: number, seed: number, count = Math.max(4, Math.round((n * n) / (R * R * 20)))): Float32Array {
  const r = rng(seed);
  const world = new Float32Array(n * n);
  const side = Math.max(4, Math.round(R * 2));
  for (let k = 0; k < count; k++) {
    const ox = Math.floor(r() * n), oy = Math.floor(r() * n);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) world[((oy + y) % n) * n + ((ox + x) % n)] = r() * 0.9 + 0.1 * (r() < 0.5 ? 0 : 1);
  }
  return world;
}

/** Total of all cells, a quick check that a change did something. */
export const total = (world: Float32Array): number => world.reduce((s, v) => s + v, 0);
