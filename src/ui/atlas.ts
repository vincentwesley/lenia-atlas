import type { Species } from "../lenia/types";
import { clamp } from "../lenia/params";
import { css, fitCanvas } from "./palette";

/** Map axes: log10 of mu and sigma. Covers every species in the catalogue. */
export const AXES = {
  m: { lo: Math.log10(0.003), hi: Math.log10(1) },
  s: { lo: Math.log10(0.0003), hi: Math.log10(0.5) },
};

export const GROUPS = ["Orbiformes", "Scutiformes", "Echiniformes", "Kroniformes", "Radiiformes", "Other"] as const;
const GROUP_COLOURS = ["--series-1", "--series-2", "--series-3", "--series-4", "--series-5", "--series-6"];

export const groupLabel = (group: string) => (group === "Other" ? "Other orders" : group);

export const groupColour = (group: string) => css(GROUP_COLOURS[Math.max(0, GROUPS.indexOf(group as (typeof GROUPS)[number]))]);

/** Map position (0..1 both ways, y up) of a mu/sigma pair. */
export function toMap(m: number, s: number): [number, number] {
  const x = (Math.log10(m) - AXES.m.lo) / (AXES.m.hi - AXES.m.lo);
  const y = (Math.log10(s) - AXES.s.lo) / (AXES.s.hi - AXES.s.lo);
  return [clamp(x, 0, 1), clamp(y, 0, 1)];
}

export function fromMap(x: number, y: number): { m: number; s: number } {
  return {
    m: 10 ** (AXES.m.lo + x * (AXES.m.hi - AXES.m.lo)),
    s: 10 ** (AXES.s.lo + y * (AXES.s.hi - AXES.s.lo)),
  };
}

/** Nearest species to a map point, within maxDist (in map units). */
export function nearest(list: Species[], x: number, y: number, maxDist = Infinity): Species | null {
  let best: Species | null = null;
  let bd = maxDist;
  for (const sp of list) {
    const [px, py] = toMap(sp.params.m, sp.params.s);
    const d = Math.hypot(px - x, py - y);
    if (d < bd) {
      bd = d;
      best = sp;
    }
  }
  return best;
}

interface MapState {
  species: Species[];
  currentId: number;
  m: number;
  s: number;
}

const PAD = 28;

/** Draws the parameter map: species dots by group, a ring on the loaded species, a cross at the current mu and sigma. */
export function drawMap(c: HTMLCanvasElement, st: MapState): void {
  fitCanvas(c, 1400);
  const dpr = c.width / Math.max(1, c.clientWidth);
  const g = c.getContext("2d")!;
  const w = c.width;
  const h = c.height;
  const pad = PAD * dpr;
  const px = (x: number) => pad + x * (w - 2 * pad);
  const py = (y: number) => h - pad - y * (h - 2 * pad);
  g.clearRect(0, 0, w, h);

  // Grid at decades.
  g.strokeStyle = css("--border-soft");
  g.fillStyle = css("--fg-muted");
  g.lineWidth = 1;
  g.font = `${11 * dpr}px ${css("--font-mono")}`;
  for (const v of [0.01, 0.1, 1]) {
    const [x] = toMap(v, 0.01);
    g.beginPath();
    g.moveTo(px(x), py(0));
    g.lineTo(px(x), py(1));
    g.stroke();
    g.fillText(String(v), px(x) - 8 * dpr, h - 8 * dpr);
  }
  for (const v of [0.001, 0.01, 0.1]) {
    const [, y] = toMap(0.1, v);
    g.beginPath();
    g.moveTo(px(0), py(y));
    g.lineTo(px(1), py(y));
    g.stroke();
    g.fillText(String(v), 2 * dpr, py(y) - 3 * dpr);
  }
  g.fillText("μ", w - pad + 6 * dpr, h - pad + 4 * dpr);
  g.fillText("σ", pad - 4 * dpr, 12 * dpr);

  // Species.
  const r = 3 * dpr;
  const colours = new Map(GROUPS.map((grp) => [grp as string, groupColour(grp)]));
  for (const sp of st.species) {
    const [x, y] = toMap(sp.params.m, sp.params.s);
    g.fillStyle = colours.get(sp.group) ?? colours.get(GROUPS[0])!;
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(px(x), py(y), r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // Current species ring and current parameters cross.
  const cur = st.species.find((s) => s.id === st.currentId);
  if (cur) {
    const [x, y] = toMap(cur.params.m, cur.params.s);
    g.strokeStyle = css("--fg");
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.arc(px(x), py(y), r * 2.4, 0, Math.PI * 2);
    g.stroke();
  }
  const [cx, cy] = toMap(st.m, st.s);
  g.strokeStyle = css("--fx-2");
  g.lineWidth = 2 * dpr;
  const k = 9 * dpr;
  g.beginPath();
  g.moveTo(px(cx) - k, py(cy));
  g.lineTo(px(cx) + k, py(cy));
  g.moveTo(px(cx), py(cy) - k);
  g.lineTo(px(cx), py(cy) + k);
  g.stroke();
}

/** Converts a pointer position on the canvas to map units (0..1, y up). */
export function pointerToMap(c: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const b = c.getBoundingClientRect();
  const x = (clientX - b.left - PAD) / Math.max(1, b.width - 2 * PAD);
  const y = 1 - (clientY - b.top - PAD) / Math.max(1, b.height - 2 * PAD);
  return [clamp(x, 0, 1), clamp(y, 0, 1)];
}
