import { describe, expect, it } from "vitest";
import { brushWeight, pointerToCell, ringDelta, rng, rotate, soup, stamp, total } from "../src/lenia/sandbox";

describe("sandbox", () => {
  it("maps a canvas point to the world cell the draw shader shows there, wrapped", () => {
    const whole = { cx: 64, cy: 64, span: 128 };
    expect(pointerToCell(0, 0, 400, 400, whole, 128)).toEqual([0, 0]);
    expect(pointerToCell(200, 100, 400, 400, whole, 128)).toEqual([64, 32]);
    // a follow window near the edge wraps round the torus
    const [x, y] = pointerToCell(0, 0, 400, 400, { cx: 5, cy: 5, span: 40 }, 128);
    expect(x).toBeCloseTo(113); expect(y).toBeCloseTo(113);
    // a wide canvas: the shorter side spans the window
    expect(pointerToCell(400, 100, 800, 200, whole, 128)[0]).toBeCloseTo(64);
  });
  it("ring distance and the soft brush", () => {
    expect(ringDelta(1, 127, 128)).toBe(2);
    expect(brushWeight(0, 10)).toBe(1);
    expect(brushWeight(5, 10)).toBe(1);
    expect(brushWeight(7.5, 10)).toBeCloseTo(0.5);
    expect(brushWeight(10, 10)).toBe(0);
  });
  it("rotates a pattern by quarter turns", () => {
    const g = { w: 2, h: 1, data: new Float32Array([1, 2]) };
    expect(Array.from(rotate(g, 1).data)).toEqual([1, 2]);
    expect(rotate(g, 1)).toMatchObject({ w: 1, h: 2 });
    expect(Array.from(rotate(g, 2).data)).toEqual([2, 1]);
    expect(Array.from(rotate(g, 3).data)).toEqual([2, 1]);
    expect(rotate(g, 4)).toBe(g);
  });
  it("stamps across the edge without erasing what is there", () => {
    const n = 8;
    const world = new Float32Array(n * n);
    world[0] = 0.9;
    const g = { w: 2, h: 2, data: new Float32Array([0.5, 0.5, 0.5, 0.5]) };
    const out = stamp(world, n, g, 0, 0);
    expect(out[0]).toBeCloseTo(0.9);
    expect(out[n * n - 1]).toBe(0.5);
    expect(out[7]).toBe(0.5);
    expect(world[7]).toBe(0);
    expect(total(out)).toBeCloseTo(0.9 + 1.5);
  });
  it("soups are seeded and stay in [0, 1]", () => {
    const a = soup(64, 8, 42), b = soup(64, 8, 42), c = soup(64, 8, 43);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(Math.max(...a)).toBeLessThanOrEqual(1);
    expect(total(a)).toBeGreaterThan(0);
    expect(rng(1)()).toBeLessThan(1);
  });
});
