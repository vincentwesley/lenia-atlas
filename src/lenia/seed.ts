import { speciesParams } from "./params.ts";
import { decodeRle, zoomGrid } from "./rle.ts";
import type { Grid, Params, Species } from "./types.ts";

/** Species with a larger radius are zoomed down to this, as LeniaND.py does, to keep the GPU cost bounded. */
export const RMAX = 18;

const decoded = new Map<number, Grid>();

/** A species' catalogued pattern, decoded once. */
export function pattern(sp: Species): Grid {
  let g = decoded.get(sp.id);
  if (!g) {
    g = decodeRle(sp.cells);
    decoded.set(sp.id, g);
  }
  return g;
}

/** The pattern zoomed to kernel radius R (the catalogue stores it at its own radius). */
export function scaledPattern(sp: Species, R: number): Grid {
  return zoomGrid(pattern(sp), R / sp.params.R);
}

/** The catalogued rule, with R capped at RMAX. */
export function baseParams(sp: Species): Params {
  const native = speciesParams(sp);
  return native.R > RMAX ? { ...native, R: RMAX } : native;
}
