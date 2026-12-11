import type { Grid } from "./types.ts";

/** Cell value of one Lenia RLE token: "." 0, "A".."X" 1..24, "pA".."yO" 25..255, "o" 255 (all out of 255). */
export function tokenValue(tok: string): number {
  if (tok === "." || tok === "b") return 0;
  if (tok === "o") return 255;
  if (tok.length === 1) return tok.charCodeAt(0) - 64;
  return (tok.charCodeAt(0) - 112) * 24 + (tok.charCodeAt(1) - 65 + 25);
}

/**
 * Decodes a 2D Lenia RLE string (Bert Chan's format, as in LeniaND.py rle2arr): optional repeat count,
 * then a token; "$" ends a row (a count before it adds empty rows); "!" ends the pattern.
 */
export function decodeRle(rle: string): Grid {
  const rows: number[][] = [];
  let row: number[] = [];
  let count = "";
  let prefix = "";
  for (const ch of rle.replace(/!\s*$/, "") + "$") {
    if (ch >= "0" && ch <= "9") {
      count += ch;
    } else if (ch >= "p" && ch <= "y") {
      prefix = ch;
    } else if (ch === "$") {
      rows.push(row);
      for (let i = 1; i < (count ? Number(count) : 1); i++) rows.push([]);
      row = [];
      count = "";
      prefix = "";
    } else if (ch.trim() !== "") {
      const v = tokenValue(prefix + ch) / 255;
      const n = count ? Number(count) : 1;
      for (let i = 0; i < n; i++) row.push(v);
      count = "";
      prefix = "";
    }
  }
  const w = Math.max(0, ...rows.map((r) => r.length));
  const h = rows.length;
  const data = new Float32Array(w * h);
  rows.forEach((r, y) => data.set(r, y * w));
  return { w, h, data };
}

/** Nearest-neighbour zoom, like scipy.ndimage.zoom(order=0) used by LeniaND.py to rescale a pattern with R. */
export function zoomGrid(g: Grid, f: number): Grid {
  if (f === 1) return g;
  const w = Math.max(1, Math.round(g.w * f));
  const h = Math.max(1, Math.round(g.h * f));
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(g.h - 1, Math.floor(((y + 0.5) * g.h) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(g.w - 1, Math.floor(((x + 0.5) * g.w) / w));
      data[y * w + x] = g.data[sy * g.w + sx];
    }
  }
  return { w, h, data };
}

/** Places a pattern centred in an n by n torus world. */
export function centreIn(g: Grid, n: number): Float32Array {
  const world = new Float32Array(n * n);
  const ox = Math.floor((n - g.w) / 2);
  const oy = Math.floor((n - g.h) / 2);
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const v = g.data[y * g.w + x];
      if (v > 0) world[(((oy + y) % n) + n) % n * n + ((((ox + x) % n) + n) % n)] = v;
    }
  }
  return world;
}
