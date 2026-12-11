import { fft2 } from "./fft.ts";
import { buildKernel, growth } from "./params.ts";
import type { Params } from "./types.ts";

/**
 * CPU reference Lenia on an n by n torus, using FFT convolution like Bert Chan's LeniaND.py.
 * Used by the unit tests (to check that catalogued species survive) and by the demo GIF script.
 * The app itself runs the same rule on the GPU (gpu.ts).
 */
export class CpuLenia {
  readonly n: number;
  cells: Float32Array;
  private kRe: Float64Array;
  private kIm: Float64Array;
  private p: Params;

  constructor(n: number, p: Params, cells: Float32Array) {
    this.p = p;
    if (n & (n - 1)) throw new Error("n must be a power of two");
    this.n = n;
    this.cells = cells.slice();
    const kernel = buildKernel(p);
    this.kRe = new Float64Array(n * n);
    this.kIm = new Float64Array(n * n);
    for (let i = 0; i < kernel.count; i++) {
      const dx = kernel.taps[i * 3];
      const dy = kernel.taps[i * 3 + 1];
      // Potential(x) = sum K(d) A(x + d), a correlation; storing K at -d turns it into a convolution.
      const x = (((-dx) % n) + n) % n;
      const y = (((-dy) % n) + n) % n;
      this.kRe[y * n + x] += kernel.taps[i * 3 + 2];
    }
    fft2(this.kRe, this.kIm, n, false);
  }

  /** Potential field: kernel-weighted neighbourhood sum. */
  potential(): Float64Array {
    const nn = this.n * this.n;
    const re = Float64Array.from(this.cells);
    const im = new Float64Array(nn);
    fft2(re, im, this.n, false);
    for (let i = 0; i < nn; i++) {
      const r = re[i] * this.kRe[i] - im[i] * this.kIm[i];
      im[i] = re[i] * this.kIm[i] + im[i] * this.kRe[i];
      re[i] = r;
    }
    fft2(re, im, this.n, true);
    return re;
  }

  step(): void {
    const u = this.potential();
    const dt = 1 / this.p.T;
    for (let i = 0; i < u.length; i++) {
      const v = this.cells[i] + dt * growth(u[i], this.p);
      this.cells[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }

  mass(): number {
    let m = 0;
    for (const v of this.cells) m += v;
    return m;
  }
}
