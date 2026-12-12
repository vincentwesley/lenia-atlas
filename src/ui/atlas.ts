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

/** Which species the map and the specimen plates show: orders switched off, and a search over name, code and family. */
export interface Filter {
  hidden: Set<string>;
  query: string;
}

function matchesQuery(sp: Species, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return sp.name.toLowerCase().includes(q) || sp.code.toLowerCase() === q || sp.family.toLowerCase().includes(q);
}

/** Species that pass the filter, in catalogue order. */
export function applyFilter(list: Species[], f: Filter): Species[] {
  return list.filter((sp) => !f.hidden.has(sp.group) && matchesQuery(sp, f.query));
}

/** Best search hit: an exact code or name first, then the first species whose name starts with the query, then any match. */
export function bestMatch(list: Species[], query: string): Species | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    list.find((sp) => sp.code.toLowerCase() === q || sp.name.toLowerCase() === q) ??
    list.find((sp) => sp.name.toLowerCase().startsWith(q)) ??
    list.find((sp) => matchesQuery(sp, q)) ??
    null
  );
}

interface MapState {
  species: Species[];
  /** Species that pass the filter; the rest are drawn faint. */
  shown: Set<number>;
  currentId: number;
  hoverId: number | null;
  m: number;
  s: number;
  /** Keyboard cursor in map units, while the map has focus. */
  cursor: [number, number] | null;
  /** Survivors of the last Mutate run. */
  mutants: { m: number; s: number }[];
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

  // Species: faint ones first so the shown ones sit on top.
  const r = 3 * dpr;
  const colours = new Map(GROUPS.map((grp) => [grp as string, groupColour(grp)]));
  for (const pass of [false, true]) {
    g.globalAlpha = pass ? 0.9 : 0.14;
    for (const sp of st.species) {
      if (st.shown.has(sp.id) !== pass) continue;
      const [x, y] = toMap(sp.params.m, sp.params.s);
      g.fillStyle = colours.get(sp.group) ?? colours.get(GROUPS[0])!;
      g.beginPath();
      g.arc(px(x), py(y), pass ? r : r * 0.8, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;

  // Mutate survivors: small diamonds.
  g.fillStyle = css("--fx-2");
  g.strokeStyle = css("--bg");
  g.lineWidth = dpr;
  for (const mu of st.mutants) {
    const [x, y] = toMap(mu.m, mu.s);
    const d = r * 1.6;
    g.beginPath();
    g.moveTo(px(x), py(y) - d);
    g.lineTo(px(x) + d, py(y));
    g.lineTo(px(x), py(y) + d);
    g.lineTo(px(x) - d, py(y));
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Rings: the loaded species (solid) and the one under the pointer or cursor (dashed).
  const ring = (id: number | null, dashed: boolean) => {
    const sp = id === null ? undefined : st.species.find((s) => s.id === id);
    if (!sp) return;
    const [x, y] = toMap(sp.params.m, sp.params.s);
    g.strokeStyle = css(dashed ? "--accent" : "--fg");
    g.lineWidth = 2 * dpr;
    g.setLineDash(dashed ? [3 * dpr, 2 * dpr] : []);
    g.beginPath();
    g.arc(px(x), py(y), r * (dashed ? 3.2 : 2.4), 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  };
  ring(st.currentId, false);
  if (st.hoverId !== st.currentId) ring(st.hoverId, true);

  // Keyboard cursor: a small square.
  if (st.cursor) {
    const [kx, ky] = st.cursor;
    const q = 6 * dpr;
    g.strokeStyle = css("--focus");
    g.lineWidth = 2 * dpr;
    g.strokeRect(px(kx) - q, py(ky) - q, 2 * q, 2 * q);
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

/** Map units (0..1, y up) to CSS pixels inside the canvas box. */
export function mapToPointer(c: HTMLCanvasElement, x: number, y: number): [number, number] {
  const b = c.getBoundingClientRect();
  return [PAD + x * Math.max(1, b.width - 2 * PAD), PAD + (1 - y) * Math.max(1, b.height - 2 * PAD)];
}

/** Converts a pointer position on the canvas to map units (0..1, y up). */
export function pointerToMap(c: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const b = c.getBoundingClientRect();
  const x = (clientX - b.left - PAD) / Math.max(1, b.width - 2 * PAD);
  const y = 1 - (clientY - b.top - PAD) / Math.max(1, b.height - 2 * PAD);
  return [clamp(x, 0, 1), clamp(y, 0, 1)];
}
