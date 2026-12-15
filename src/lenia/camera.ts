/** Mass-weighted summary of a torus world, used to aim the camera and to judge mutants. */
export interface WorldStats {
  mass: number;
  /** Centre of mass in cells (circular mean, so a creature split across the edge stays whole). */
  cx: number;
  cy: number;
  /** Radius of gyration in cells: how spread out the mass is around its centre. */
  rg: number;
  /** Share of cells above 0.1. */
  occupancy: number;
}

/** Shortest signed distance from a to b on a ring of length n. */
export function wrapDelta(d: number, n: number): number {
  return d - n * Math.round(d / n);
}

/** Row-major n by n world (row 0 at the top) to its WorldStats. */
export function worldStats(a: Float32Array, n: number): WorldStats {
  // Circular means need sin/cos per column and row, not per cell.
  const sinT = new Float64Array(n);
  const cosT = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    sinT[i] = Math.sin(t);
    cosT[i] = Math.cos(t);
  }
  const colSum = new Float64Array(n);
  const rowSum = new Float64Array(n);
  let mass = 0;
  let occ = 0;
  for (let y = 0; y < n; y++) {
    let r = 0;
    for (let x = 0; x < n; x++) {
      const v = a[y * n + x];
      if (v <= 0) continue;
      r += v;
      colSum[x] += v;
      if (v > 0.1) occ++;
    }
    rowSum[y] = r;
    mass += r;
  }
  if (mass <= 0) return { mass: 0, cx: n / 2, cy: n / 2, rg: 0, occupancy: 0 };
  const angle = (sum: Float64Array) => {
    let s = 0;
    let c = 0;
    for (let i = 0; i < n; i++) {
      s += sum[i] * sinT[i];
      c += sum[i] * cosT[i];
    }
    return ((Math.atan2(s, c) / (2 * Math.PI)) * n + n) % n;
  };
  const cx = angle(colSum);
  const cy = angle(rowSum);
  let second = 0;
  for (let i = 0; i < n; i++) {
    const dx = wrapDelta(i - cx, n);
    const dy = wrapDelta(i - cy, n);
    second += colSum[i] * dx * dx + rowSum[i] * dy * dy;
  }
  return { mass, cx, cy, rg: Math.sqrt(second / mass), occupancy: occ / (n * n) };
}

/** Cells across the view so a creature of this spread fills about half of it. */
export function fitSpan(rg: number, R: number, n: number): number {
  return Math.min(n, Math.max(24, rg * 6.5, R * 2.5));
}

/** Smooth follow camera on an n by n torus. Positions are in cells; span is cells across the view. */
export class Camera {
  cx = 0;
  cy = 0;
  span = 1;
  private n = 1;
  private ox = 0;
  private oy = 0;
  private oSteps = 0;
  private vx = 0;
  private vy = 0;
  private tspan = 1;

  /** Jumps straight to the creature (after a reseed). */
  snap(s: WorldStats, n: number, R: number, steps: number): void {
    this.n = n;
    this.vx = this.vy = 0;
    this.ox = this.cx = s.cx;
    this.oy = this.cy = s.cy;
    this.oSteps = steps;
    this.tspan = this.span = fitSpan(s.rg, R, n);
  }

  /** Records where the creature is now (a slow GPU read, so this comes every few frames). */
  observe(s: WorldStats, steps: number, R: number): void {
    if (s.mass <= 1e-3) return;
    const dt = steps - this.oSteps;
    if (dt < 0) return this.snap(s, this.n, R, steps);
    if (dt > 0) {
      // Average the new velocity with the old, so one jittery read doesn't swing the camera.
      this.vx = 0.5 * this.vx + (0.5 * wrapDelta(s.cx - this.ox, this.n)) / dt;
      this.vy = 0.5 * this.vy + (0.5 * wrapDelta(s.cy - this.oy, this.n)) / dt;
    }
    this.ox = s.cx;
    this.oy = s.cy;
    this.oSteps = steps;
    this.tspan = fitSpan(s.rg, R, this.n);
  }

  /** Moves toward where the creature should be by now. `smooth` false jumps there (reduced motion). */
  advance(steps: number, smooth: boolean): void {
    const ahead = Math.min(120, Math.max(0, steps - this.oSteps));
    const tx = this.ox + this.vx * ahead;
    const ty = this.oy + this.vy * ahead;
    const k = smooth ? 0.18 : 1;
    const n = this.n;
    this.cx = (((this.cx + wrapDelta(tx - this.cx, n) * k) % n) + n) % n;
    this.cy = (((this.cy + wrapDelta(ty - this.cy, n) * k) % n) + n) % n;
    this.span += (this.tspan - this.span) * (smooth ? 0.08 : 1);
  }
}
