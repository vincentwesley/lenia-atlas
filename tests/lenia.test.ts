import { describe, expect, it } from "vitest";
import featured from "../src/lenia/featured.json";
import { CpuLenia } from "../src/lenia/cpu";
import { buildKernel, formatB, growth, kernelShell, parseB, sanitize, speciesParams } from "../src/lenia/params";
import { decodeShare, encodeShare, withOverrides } from "../src/lenia/share";
import { centreIn, decodeRle, tokenValue, zoomGrid } from "../src/lenia/rle";
import type { Species } from "../src/lenia/types";

const species = featured as Species[];
const orbium = species.find((s) => s.code === "O2u")!;

describe("RLE", () => {
  it("decodes token values like LeniaND.py ch2val", () => {
    expect(tokenValue(".")).toBe(0);
    expect(tokenValue("A")).toBe(1);
    expect(tokenValue("X")).toBe(24);
    expect(tokenValue("pA")).toBe(25);
    expect(tokenValue("yO")).toBe(255);
  });

  it("handles repeats, row ends and empty rows", () => {
    const g = decodeRle("2A.B$2$yO!");
    expect([g.w, g.h]).toEqual([4, 4]);
    expect(Array.from(g.data.slice(0, 4)).map((v) => Math.round(v * 255))).toEqual([1, 1, 0, 2]);
    expect(Array.from(g.data.slice(4, 12))).toEqual(new Array(8).fill(0));
    expect(g.data[12]).toBe(1);
  });

  it("decodes Orbium into a 20 by 20 pattern with a solid core", () => {
    const g = decodeRle(orbium.cells);
    expect(g.w).toBeGreaterThanOrEqual(18);
    expect(g.h).toBeGreaterThanOrEqual(18);
    expect(Math.max(...g.data)).toBeCloseTo(1, 2);
  });

  it("zooms and centres", () => {
    const g = decodeRle("o$o!");
    expect(zoomGrid(g, 2)).toMatchObject({ w: 2, h: 4 });
    const w = centreIn({ w: 1, h: 1, data: new Float32Array([1]) }, 4);
    expect(w[1 * 4 + 1]).toBe(1);
  });
});

describe("parameters", () => {
  it("parses and formats kernel peaks", () => {
    expect(parseB("1/2,1,2/3")).toEqual([0.5, 1, 2 / 3]);
    expect(formatB([0.5, 1, 2 / 3])).toBe("1/2,1,2/3");
    expect(formatB([1 / 12, 0])).toBe("1/12,0");
    expect(parseB("junk")).toEqual([0]);
    expect(parseB("")).toEqual([1]);
  });

  it("builds a normalised, radially symmetric kernel", () => {
    const k = buildKernel({ R: 13, b: [1], kn: 1 });
    let sum = 0;
    for (let i = 0; i < k.count; i++) sum += k.taps[i * 3 + 2];
    expect(sum).toBeCloseTo(1, 5);
    expect(kernelShell(0, [1], 1)).toBe(0);
    expect(kernelShell(0.5, [1], 1)).toBeCloseTo(1);
    expect(kernelShell(0.75, [0.5, 1], 1)).toBeCloseTo(1);
    expect(kernelShell(0.25, [0.5, 1], 1)).toBeCloseTo(0.5);
  });

  it("growth peaks at mu and bottoms out at -1", () => {
    for (const gn of [1, 2, 3]) {
      expect(growth(0.15, { m: 0.15, s: 0.015, gn })).toBeCloseTo(1);
      expect(growth(0.9, { m: 0.15, s: 0.015, gn })).toBeCloseTo(-1);
    }
  });

  it("sanitizes out-of-range values", () => {
    const p = sanitize({ R: 99.4, T: 0, b: [2, -1], m: 5, s: 0, kn: 9, gn: 0 });
    expect(p).toEqual({ R: 36, T: 1, b: [1, 0], m: 1, s: 0.0001, kn: 4, gn: 1 });
  });
});

/** Runs a species for `time` units of simulated time and returns mass ratio and centroid travel. */
function run(sp: Species, n: number, time: number) {
  const p = speciesParams(sp);
  const sim = new CpuLenia(n, p, centreIn(decodeRle(sp.cells), n));
  const m0 = sim.mass();
  const c0 = centroid(sim.cells, n);
  for (let i = 0; i < time * p.T; i++) sim.step();
  const c1 = centroid(sim.cells, n);
  return { ratio: sim.mass() / m0, travel: Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) };
}

function centroid(a: Float32Array, n: number): [number, number] {
  let m = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < a.length; i++) {
    m += a[i];
    x += a[i] * (i % n);
    y += a[i] * Math.floor(i / n);
  }
  return [x / m, y / m];
}

describe("catalogued species survive in the reference simulation", () => {
  it("Orbium unicaudatus keeps its mass and glides", () => {
    const r = run(orbium, 64, 10);
    expect(r.ratio).toBeGreaterThan(0.8);
    expect(r.ratio).toBeLessThan(1.25);
    expect(r.travel).toBeGreaterThan(1);
  });

  for (const sp of species.filter((s) => s.code !== "O2u")) {
    it(`${sp.name} stays alive`, () => {
      const r = run(sp, 128, 10);
      expect(r.ratio).toBeGreaterThan(0.5);
      expect(r.ratio).toBeLessThan(2);
    });
  }
});

describe("share links", () => {
  it("round-trips a species and edited rule", () => {
    const base = speciesParams(orbium);
    const edited = { ...base, m: 0.1234, b: [0.5, 1] };
    const hash = encodeShare({ id: orbium.id, params: edited });
    expect(hash).toBe("#id=0&R=13&T=10&b=1%2F2%2C1&m=0.1234&s=0.015&kn=1&gn=1");
    const d = decodeShare(hash)!;
    expect(d.id).toBe(0);
    expect(withOverrides(base, d.overrides)).toEqual(edited);
  });

  it("ignores bad input and clamps values", () => {
    expect(decodeShare("")).toBeNull();
    expect(decodeShare("#id=-1")).toBeNull();
    expect(decodeShare("#id=x")).toBeNull();
    const d = decodeShare("#id=3&m=9&R=&s=abc")!;
    expect(d.overrides).toEqual({ m: 9 });
    expect(withOverrides(speciesParams(orbium), d.overrides).m).toBe(1);
  });
});
