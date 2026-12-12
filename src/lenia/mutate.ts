import { type WorldStats, worldStats, wrapDelta } from "./camera.ts";
import { encodeShare } from "./share.ts";
import { LIMITS, sanitize } from "./params.ts";
import type { Params } from "./types.ts";

/**
 * Mutate: nudge a rule a little, run each variant on its own for a while, and keep the ones that live.
 * Pure logic only; the app runs trials on a hidden GPU engine and the unit tests on the CPU reference.
 */

export type Strength = "small" | "medium" | "large";

/** How far a nudge goes: sigma = spread of the log-normal change to mu and sigma; ring/radius = chance to move a ring peak or R. */
const STRENGTHS: Record<Strength, { label: string; sigma: number; ring: number; radius: number }> = {
  small: { label: "Small", sigma: 0.03, ring: 0, radius: 0 },
  medium: { label: "Medium", sigma: 0.08, ring: 0.15, radius: 0.2 },
  large: { label: "Large", sigma: 0.18, ring: 0.35, radius: 0.4 },
};

/** Seeded random numbers in [0, 1) (mulberry32), so a test or a seed gives the same mutants every time. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Rounded to what a share link keeps, so a copied link replays the same mutant exactly. */
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** One nudged copy of a rule. Kernel core, growth function and T stay as they are. */
export function mutateParams(p: Params, rand: () => number, strength: Strength, maxR: number = LIMITS.R.max): Params {
  const st = STRENGTHS[strength];
  let b = p.b.map((v) => {
    if (rand() >= st.ring) return v;
    return Math.round(v * 12 + (rand() < 0.5 ? -1 : 1)) / 12;
  });
  if (!b.some((v) => v > 0)) b = p.b.slice();
  let R = p.R;
  if (rand() < st.radius) R += rand() < 0.5 ? -1 : 1;
  const out = sanitize({
    ...p,
    R: Math.min(R, Math.max(maxR, LIMITS.R.min)),
    b,
    m: round(p.m * Math.exp(gauss(rand) * st.sigma), 4),
    s: round(p.s * Math.exp(gauss(rand) * st.sigma), 5),
  });
  return { ...out, m: round(out.m, 4), s: round(out.s, 5) };
}

const keyOf = (p: Params) => encodeShare({ id: 0, params: p });

/** `count` distinct mutants of a rule, none equal to it. */
export function mutants(parent: Params, count: number, seed: number, strength: Strength, maxR?: number): Params[] {
  const rand = makeRng(seed);
  const seen = new Set([keyOf(parent)]);
  const out: Params[] = [];
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const p = mutateParams(parent, rand, strength, maxR);
    const k = keyOf(p);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

/** What a trial needs from a simulation: the GPU engine and an adapter around the CPU reference both fit. */
export interface TrialSim {
  readonly n: number;
  step(count: number): void;
  read(): Float32Array;
}

export type Outcome = "glides" | "circles" | "stays" | "died" | "spread";

export const OUTCOME_LABELS: Record<Outcome, string> = {
  glides: "Glides",
  circles: "Circles",
  stays: "Stays put",
  died: "Died out",
  spread: "Spread out",
};

export interface TrialResult {
  outcome: Outcome;
  survived: boolean;
  /** Final mass over starting mass. */
  massRatio: number;
  /** Straight-line travel of the centre of mass, in cells per unit of simulated time. */
  speed: number;
  /** World at the end of the trial (row 0 at the top). */
  final: Float32Array;
  stats: WorldStats;
}

/** Simulated time a trial covers, in units of 1/dt. */
const TRIAL_UNITS = 20;
/** Upper bound on steps, for the few rules with a very fine time step. */
const MAX_TRIAL_STEPS = 800;

/** Steps to run and how often to check, about twice per unit of time so fast creatures can't jump half the world unseen. */
export function trialPlan(T: number): { steps: number; every: number } {
  const steps = Math.max(1, Math.min(MAX_TRIAL_STEPS, Math.round(TRIAL_UNITS * T)));
  return { steps, every: Math.max(1, Math.min(steps, Math.round(T / 2))) };
}

export interface TrialTrack {
  m0: number;
  /** Mass at the last check before three quarters of the run. */
  mLate: number;
  final: WorldStats;
  maxOccupancy: number;
  /** Net displacement and total path of the centre of mass, in cells. */
  net: number;
  path: number;
  units: number;
  R: number;
  n: number;
}

/** Sorts a finished (or stopped early) trial into an outcome. */
export function classify(t: TrialTrack): Outcome {
  const f = t.final;
  if (f.mass < Math.max(1e-3, 0.1 * t.m0)) return "died";
  const stillGrowing = t.mLate > 0 && f.mass > 1.3 * t.mLate;
  if (t.maxOccupancy > 0.3 || f.mass > 3 * t.m0 || f.rg > 0.3 * t.n || stillGrowing) return "spread";
  const moves = 0.05 * t.R * t.units;
  if (t.net > moves) return "glides";
  if (t.path > 2 * moves) return "circles";
  return "stays";
}

/**
 * Runs one trial on `sim` (already seeded with the creature and set to rule `p`), yielding progress in [0, 1].
 * `maxChunk` caps the steps run between yields, so a caller can spread the work over animation frames.
 */
export function* runTrial(sim: TrialSim, p: Params, maxChunk = Infinity): Generator<number, TrialResult, void> {
  const n = sim.n;
  const { steps, every } = trialPlan(p.T);
  const start = worldStats(sim.read(), n);
  let prev = start;
  let mLate = 0;
  let maxOcc = start.occupancy;
  let netX = 0;
  let netY = 0;
  let path = 0;
  let done = 0;
  let last: Float32Array | null = null;
  while (done < steps && start.mass > 0) {
    const target = Math.min(steps, (Math.floor(done / every) + 1) * every);
    const chunk = Math.max(1, Math.min(target - done, maxChunk));
    sim.step(chunk);
    done += chunk;
    if (done === target) {
      last = sim.read();
      const s = worldStats(last, n);
      if (s.mass > 1e-3) {
        const dx = wrapDelta(s.cx - prev.cx, n);
        const dy = wrapDelta(s.cy - prev.cy, n);
        netX += dx;
        netY += dy;
        path += Math.hypot(dx, dy);
      }
      if (done <= steps * 0.75) mLate = s.mass;
      maxOcc = Math.max(maxOcc, s.occupancy);
      prev = s;
      // Stop early once the outcome can't change.
      if (s.mass < 1e-3 || maxOcc > 0.3) break;
    }
    yield done / steps;
  }
  const final = last ?? sim.read();
  const units = done / p.T;
  const outcome = classify({
    m0: start.mass,
    mLate,
    final: prev,
    maxOccupancy: maxOcc,
    net: Math.hypot(netX, netY),
    path,
    units: Math.max(units, 1e-9),
    R: p.R,
    n,
  });
  return {
    outcome,
    survived: outcome === "glides" || outcome === "circles" || outcome === "stays",
    massRatio: start.mass > 0 ? prev.mass / start.mass : 0,
    speed: units > 0 ? Math.hypot(netX, netY) / units : 0,
    final,
    stats: prev,
  };
}

/** Smallest power-of-two world (64 to 256) with room for a pattern of this size and its kernel. */
export function trialWorld(patternDim: number, R: number): number {
  const need = Math.max(2.5 * patternDim, patternDim + 3 * R);
  let n = 64;
  while (n < need && n < 256) n *= 2;
  return n;
}
