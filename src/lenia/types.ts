/** Lenia rule parameters, as in Bert Chan's animals.json (b is a list of shell peak heights). */
export interface Params {
  /** Kernel radius in cells. */
  R: number;
  /** Time resolution: dt = 1 / T. */
  T: number;
  /** Kernel shell peaks, one per ring, each in [0, 1]. */
  b: number[];
  /** Growth centre (mu). */
  m: number;
  /** Growth width (sigma). */
  s: number;
  /** Kernel core: 1 polynomial, 2 exponential, 3 step, 4 staircase. */
  kn: number;
  /** Growth function: 1 polynomial, 2 gaussian, 3 step. */
  gn: number;
}

/** One catalogued species, with parameters as stored upstream (b as a fraction string) and RLE cells. */
export interface Species {
  id: number;
  code: string;
  name: string;
  family: string;
  group: string;
  params: Omit<Params, "b"> & { b: string };
  cells: string;
}

export interface Grid {
  w: number;
  h: number;
  /** Row-major cell values in [0, 1]. */
  data: Float32Array;
}
