import { Camera, worldStats } from "../lenia/camera";
import { GpuLenia } from "../lenia/gpu";
import { trialWorld } from "../lenia/mutate";
import { centreIn } from "../lenia/rle";
import { baseParams, scaledPattern } from "../lenia/seed";
import type { Species } from "../lenia/types";
import type { Rgb } from "./palette";
import { paintGrid } from "./thumbs";

/** Texture reads allowed per frame for the preview, so it never slows the main world much. */
const BUDGET = 1e8;

/**
 * A small live window on one species, shown while a map dot is hovered or focused.
 * Runs on its own WebGL context, created on first use; falls back to a still picture without WebGL2.
 */
export class LivePreview {
  private engine: GpuLenia | null = null;
  private failed = false;
  private cam = new Camera();
  private R = 13;
  private frames = 0;
  current: Species | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private palette: () => [Rgb, Rgb, Rgb, Rgb],
    private still: () => boolean,
  ) {}

  private ensure(): GpuLenia | null {
    if (this.engine || this.failed) return this.engine;
    try {
      this.engine = new GpuLenia(this.canvas);
      this.canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        this.engine = null;
        this.failed = true;
      });
    } catch {
      this.failed = true;
    }
    return this.engine;
  }

  show(sp: Species): void {
    if (this.current?.id === sp.id) return;
    this.current = sp;
    const p = baseParams(sp);
    const g = scaledPattern(sp, p.R);
    const n = trialWorld(Math.max(g.w, g.h), p.R);
    const cells = centreIn(g, n);
    this.R = p.R;
    const engine = this.ensure();
    if (!engine) {
      paintGrid(this.canvas, g, this.palette());
      return;
    }
    engine.load(cells, n);
    engine.setParams(p);
    this.cam.snap(worldStats(cells, n), n, p.R, 0);
    this.frames = 0;
    engine.draw(this.palette(), this.cam);
  }

  hide(): void {
    this.current = null;
  }

  /** One animation frame: step, follow and draw while shown. */
  tick(): void {
    const e = this.engine;
    if (!e || !this.current) return;
    if (!this.still()) {
      e.step(Math.max(1, Math.min(2, Math.floor(BUDGET / Math.max(1, e.cost)))));
      if (++this.frames % 12 === 0) this.cam.observe(worldStats(e.read(), e.n), e.steps, this.R);
      this.cam.advance(e.steps, true);
    }
    e.draw(this.palette(), this.cam);
  }

  /** Repaints after a theme change. */
  redraw(): void {
    const sp = this.current;
    if (!sp) return;
    if (this.engine) this.engine.draw(this.palette(), this.cam);
    else paintGrid(this.canvas, scaledPattern(sp, baseParams(sp).R), this.palette());
  }
}
