// Renders docs/demo.gif: four gallery species running in the CPU reference simulation (same rule as the GPU app).
// Usage: node scripts/make-demo-gif.mjs   (Node 24: imports the TypeScript sources directly)
import { readFileSync, writeFileSync } from "node:fs";
import { CpuLenia } from "../src/lenia/cpu.ts";
import { speciesParams } from "../src/lenia/params.ts";
import { centreIn, decodeRle } from "../src/lenia/rle.ts";
import { encodeGif } from "./gif.mjs";

const featured = JSON.parse(readFileSync(new URL("../src/lenia/featured.json", import.meta.url), "utf8"));
const PICK = ["O2u", "OG2g", "K4s", "3GH2n"];
const N = 128;
const FRAMES = 90;
const STEPS_PER_FRAME = 2;

// House dark palette: background, lavender, mint, bright core (same stops as the app's world shader).
const stops = ["#11150e", "#a996e0", "#4fe0a0", "#eaffb0"].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
// Indices 0..254 hold the world gradient; 255 is the divider between panels.
const SCALE = 2;
const GAP = 255;
const palette = Array.from({ length: 256 }, (_, i) => {
  if (i === GAP) return [0x2f, 0x3a, 0x26];
  const v = i / 254;
  const [a, b, t] = v < 0.33 ? [0, 1, v / 0.33] : v < 0.66 ? [1, 2, (v - 0.33) / 0.33] : [2, 3, (v - 0.66) / 0.34];
  return stops[a].map((c, k) => Math.round(c + (stops[b][k] - c) * t));
});

const sims = PICK.map((code) => {
  const sp = featured.find((s) => s.code === code);
  return new CpuLenia(N, speciesParams(sp), centreIn(decodeRle(sp.cells), N));
});

const P = N * SCALE;
const W = P * 2 + 4;
const frames = [];
for (let f = 0; f < FRAMES; f++) {
  const img = new Uint8Array(W * W).fill(GAP);
  sims.forEach((sim, i) => {
    const ox = (i % 2) * (P + 4);
    const oy = Math.floor(i / 2) * (P + 4);
    for (let y = 0; y < P; y++) {
      for (let x = 0; x < P; x++) {
        const v = sim.cells[Math.floor(y / SCALE) * N + Math.floor(x / SCALE)];
        img[(oy + y) * W + ox + x] = Math.round(v * 254);
      }
    }
  });
  frames.push(img);
  for (const sim of sims) for (let s = 0; s < STEPS_PER_FRAME; s++) sim.step();
}

const gif = encodeGif(W, W, palette, frames, 5);
writeFileSync(new URL("../docs/demo.gif", import.meta.url), gif);
console.log(`docs/demo.gif ${W}x${W}, ${FRAMES} frames, ${(gif.length / 1024).toFixed(0)} KB`);
