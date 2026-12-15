import { describe, expect, it } from "vitest";
import featured from "../src/lenia/featured.json";
import { Camera, fitSpan, worldStats, wrapDelta } from "../src/lenia/camera";
import { CpuLenia } from "../src/lenia/cpu";
import { classify, makeRng, mutants, mutateParams, runTrial, trialPlan, trialWorld, type TrialSim } from "../src/lenia/mutate";
import { LIMITS, speciesParams } from "../src/lenia/params";
import { centreIn, decodeRle, zoomGrid } from "../src/lenia/rle";
import { decodeShare, encodeShare, withOverrides } from "../src/lenia/share";
import type { Params, Species } from "../src/lenia/types";

const species = featured as Species[];
const bySpecies = (code: string) => species.find((s) => s.code === code)!;

function blob(n: number, x: number, y: number, r: number): Float32Array {
  const a = new Float32Array(n * n);
  for (let j = -r; j <= r; j++)
    for (let i = -r; i <= r; i++) a[(((y + j) % n) + n) % n * n + ((((x + i) % n) + n) % n)] = 1;
  return a;
}

describe("world stats and camera", () => {
  it("wraps distances the short way round", () => {
    expect(wrapDelta(60, 64)).toBe(-4);
    expect(wrapDelta(-60, 64)).toBe(4);
    expect(wrapDelta(10, 64)).toBe(10);
  });

  it("finds the centre of a blob split across the edge", () => {
    const s = worldStats(blob(64, 0, 32, 2), 64);
    expect(s.mass).toBe(25);
    expect(wrapDelta(s.cx, 64)).toBeCloseTo(0, 6);
    expect(s.cy).toBeCloseTo(32, 6);
    expect(s.rg).toBeCloseTo(2, 6);
    expect(s.occupancy).toBeCloseTo(25 / 4096, 9);
  });

  it("returns a neutral result for an empty world", () => {
    expect(worldStats(new Float32Array(16), 4)).toEqual({ mass: 0, cx: 2, cy: 2, rg: 0, occupancy: 0 });
  });

  it("fits the view to the creature, within the world", () => {
    expect(fitSpan(6, 13, 256)).toBeCloseTo(39);
    expect(fitSpan(0, 2, 256)).toBe(24);
    expect(fitSpan(100, 13, 256)).toBe(256);
  });

  it("follows a moving creature and predicts between reads", () => {
    const cam = new Camera();
    cam.snap(worldStats(blob(64, 10, 10, 2), 64), 64, 13, 0);
    expect([cam.cx, cam.cy]).toEqual([10, 10]);
    cam.observe(worldStats(blob(64, 20, 10, 2), 64), 10, 13);
    cam.advance(20, false);
    // Moved 10 cells in 10 steps, half-weighted into the velocity: 0.5 cells per step for 10 more steps.
    expect(cam.cx).toBeCloseTo(25, 6);
    cam.advance(20, true);
    expect(cam.cx).toBeCloseTo(25, 6);
    // Crossing the edge keeps the camera inside the world.
    cam.observe(worldStats(blob(64, 62, 10, 2), 64), 30, 13);
    for (let i = 0; i < 50; i++) cam.advance(30, true);
    expect(cam.cx).toBeGreaterThanOrEqual(0);
    expect(cam.cx).toBeLessThan(64);
  });
});

describe("mutants", () => {
  const orbium = speciesParams(bySpecies("O2u"));

  it("is repeatable for a seed", () => {
    expect(mutants(orbium, 6, 7, "medium")).toEqual(mutants(orbium, 6, 7, "medium"));
    expect(makeRng(1)()).not.toBe(makeRng(2)());
  });

  it("gives distinct rules that differ from the parent and survive a share link unchanged", () => {
    for (const strength of ["small", "medium", "large"] as const) {
      const list = mutants(orbium, 8, 99, strength, 18);
      expect(list).toHaveLength(8);
      const keys = new Set(list.map((p) => encodeShare({ id: 0, params: p })));
      expect(keys.size).toBe(8);
      expect(keys.has(encodeShare({ id: 0, params: orbium }))).toBe(false);
      for (const p of list) {
        const back = withOverrides(orbium, decodeShare(encodeShare({ id: 0, params: p }))!.overrides);
        expect(back).toEqual(p);
        expect(p.R).toBeLessThanOrEqual(18);
        expect(p.T).toBe(orbium.T);
        expect(p.kn).toBe(orbium.kn);
        expect(p.b.some((v) => v > 0)).toBe(true);
      }
    }
  });

  it("small nudges keep the kernel and stay close", () => {
    const rand = makeRng(3);
    for (let i = 0; i < 50; i++) {
      const p = mutateParams(orbium, rand, "small");
      expect(p.R).toBe(orbium.R);
      expect(p.b).toEqual(orbium.b);
      expect(Math.abs(Math.log(p.m / orbium.m))).toBeLessThan(0.2);
    }
  });

  it("stays inside the slider limits from the edge of the range", () => {
    const edge: Params = { R: LIMITS.R.max, T: 10, b: [1], m: LIMITS.m.max, s: LIMITS.s.min, kn: 1, gn: 1 };
    const rand = makeRng(5);
    for (let i = 0; i < 50; i++) {
      const p = mutateParams(edge, rand, "large");
      expect(p.m).toBeLessThanOrEqual(LIMITS.m.max);
      expect(p.s).toBeGreaterThanOrEqual(LIMITS.s.min);
      expect(p.R).toBeLessThanOrEqual(LIMITS.R.max);
    }
  });
});

describe("trials", () => {
  function cpuTrial(sp: Species, p: Params) {
    const g = zoomGrid(decodeRle(sp.cells), p.R / sp.params.R);
    const n = trialWorld(Math.max(g.w, g.h), p.R);
    const cpu = new CpuLenia(n, p, centreIn(g, n));
    const sim: TrialSim = {
      n,
      step: (c) => {
        for (let i = 0; i < c; i++) cpu.step();
      },
      read: () => cpu.cells,
    };
    const it = runTrial(sim, p, 3);
    let r = it.next();
    let yields = 0;
    while (!r.done) {
      expect(r.value).toBeGreaterThan(0);
      expect(r.value).toBeLessThanOrEqual(1);
      yields++;
      r = it.next();
    }
    return { ...r.value, yields };
  }

  it("plans about twice per unit of time, capped for fine time steps", () => {
    expect(trialPlan(10)).toEqual({ steps: 200, every: 5 });
    expect(trialPlan(1)).toEqual({ steps: 20, every: 1 });
    expect(trialPlan(1280).steps).toBe(800);
  });

  it("sizes the trial world to the pattern", () => {
    expect(trialWorld(20, 13)).toBe(64);
    expect(trialWorld(43, 13)).toBe(128);
    expect(trialWorld(200, 18)).toBe(256);
  });

  it("Orbium glides; Helicium stays; Gyrorbium circles", () => {
    const o = cpuTrial(bySpecies("O2u"), speciesParams(bySpecies("O2u")));
    expect(o.outcome).toBe("glides");
    expect(o.survived).toBe(true);
    expect(o.speed).toBeGreaterThan(2);
    expect(o.yields).toBe(80); // 40 checks, each split into chunks of 3 and 2 steps.
    expect(cpuTrial(bySpecies("H3s"), speciesParams(bySpecies("H3s"))).outcome).toBe("stays");
    expect(cpuTrial(bySpecies("OG2g"), speciesParams(bySpecies("OG2g"))).outcome).toBe("circles");
  });

  it("a rule far from Orbium's dies out", () => {
    const r = cpuTrial(bySpecies("O2u"), { ...speciesParams(bySpecies("O2u")), m: 0.3 });
    expect(r.outcome).toBe("died");
    expect(r.survived).toBe(false);
  });

  it("classifies growth and spread", () => {
    const base = { m0: 100, mLate: 100, maxOccupancy: 0.02, net: 0, path: 0, units: 20, R: 13, n: 64 };
    const stats = { mass: 100, cx: 0, cy: 0, rg: 5, occupancy: 0.02 };
    expect(classify({ ...base, final: stats })).toBe("stays");
    expect(classify({ ...base, final: { ...stats, mass: 5 } })).toBe("died");
    expect(classify({ ...base, final: { ...stats, mass: 140 } })).toBe("spread");
    expect(classify({ ...base, maxOccupancy: 0.5, final: stats })).toBe("spread");
    expect(classify({ ...base, net: 20, path: 20, final: stats })).toBe("glides");
    expect(classify({ ...base, net: 2, path: 40, final: stats })).toBe("circles");
  });
});
