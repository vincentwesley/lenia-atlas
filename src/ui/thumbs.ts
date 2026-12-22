import type { Grid } from "../lenia/types";
import type { Rgb } from "./palette";

/** The world shader's four-stop gradient as a 256-entry RGBA lookup table, for 2D thumbnails. */
function gradient(pal: [Rgb, Rgb, Rgb, Rgb]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    const [a, b, t] = v < 0.33 ? [0, 1, v / 0.33] : v < 0.66 ? [1, 2, (v - 0.33) / 0.33] : [2, 3, (v - 0.66) / 0.34];
    for (let k = 0; k < 3; k++) lut[i * 4 + k] = Math.round((pal[a][k] + (pal[b][k] - pal[a][k]) * t) * 255);
    lut[i * 4 + 3] = 255;
  }
  return lut;
}

/** A square window of a torus world around a centre: side cells across, wrapping at the edges. */
export function cropTorus(data: Float32Array, n: number, cx: number, cy: number, side: number): Grid {
  const w = Math.max(1, Math.min(n, Math.round(side)));
  const out = new Float32Array(w * w);
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - w / 2);
  for (let y = 0; y < w; y++) {
    const sy = (((y0 + y) % n) + n) % n;
    for (let x = 0; x < w; x++) out[y * w + x] = data[sy * n + ((((x0 + x) % n) + n) % n)];
  }
  return { w, h: w, data: out };
}

/** Pads a pattern to a centred square, so thumbnails keep its proportions. */
function square(g: Grid): Grid {
  const side = Math.max(g.w, g.h, 1);
  if (g.w === side && g.h === side) return g;
  const data = new Float32Array(side * side);
  const ox = Math.floor((side - g.w) / 2);
  const oy = Math.floor((side - g.h) / 2);
  for (let y = 0; y < g.h; y++) data.set(g.data.subarray(y * g.w, (y + 1) * g.w), (oy + y) * side + ox);
  return { w: side, h: side, data };
}

/** Paints a grid into a canvas with the world palette, smoothed when scaled up, with a margin of empty cells. */
export function paintGrid(c: HTMLCanvasElement, grid: Grid, pal: [Rgb, Rgb, Rgb, Rgb], margin = 0.12): void {
  const g = square(grid);
  const src = document.createElement("canvas");
  src.width = g.w;
  src.height = g.h;
  const sctx = src.getContext("2d");
  const ctx = c.getContext("2d");
  if (!sctx || !ctx) return;
  const lut = gradient(pal);
  const img = sctx.createImageData(g.w, g.h);
  for (let i = 0; i < g.data.length; i++) {
    const j = Math.round(Math.min(1, Math.max(0, g.data[i])) * 255) * 4;
    img.data.set(lut.subarray(j, j + 4), i * 4);
  }
  sctx.putImageData(img, 0, 0);
  ctx.fillStyle = `rgb(${lut[0]} ${lut[1]} ${lut[2]})`;
  ctx.fillRect(0, 0, c.width, c.height);
  const pad = Math.round(Math.min(c.width, c.height) * margin);
  const size = Math.min(c.width, c.height) - 2 * pad;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, (c.width - size) / 2, (c.height - size) / 2, size, size);
}

