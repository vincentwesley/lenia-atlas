import { fitSpan } from "../lenia/camera";
import { GpuLenia } from "../lenia/gpu";
import { OUTCOME_LABELS, type Outcome, type Strength, type TrialResult, mutants, runTrial, trialPlan, trialWorld } from "../lenia/mutate";
import { centreIn } from "../lenia/rle";
import { RMAX, scaledPattern } from "../lenia/seed";
import type { Grid, Params, Species } from "../lenia/types";
import type { Rgb } from "./palette";
import { cropTorus, paintGrid } from "./thumbs";

/** Candidates per run. */
const CANDIDATES = 8;
/** Texture reads per frame for trials (the main world gets its own budget). */
const BUDGET = 2.5e8;
/** Wall-clock cap per frame, so a slow GPU keeps the page responsive. */
const FRAME_MS = 10;

export interface Mutant {
  index: number;
  species: Species;
  params: Params;
  outcome: Outcome;
  speed: number;
  thumb: Grid;
}

interface Els {
  button: HTMLButtonElement;
  strength: HTMLSelectElement;
  progress: HTMLProgressElement;
  msg: HTMLElement;
  list: HTMLOListElement;
}

interface Hooks {
  palette(): [Rgb, Rgb, Rgb, Rgb];
  /** The creature and rule to mutate. */
  parent(): { species: Species; params: Params };
  load(m: Mutant): void;
  copyLink(m: Mutant): Promise<boolean>;
  /** Called whenever the survivor list changes (the map plots them). */
  changed(list: Mutant[]): void;
}

const ORDER: Outcome[] = ["glides", "circles", "stays"];

/** Runs Mutate: trials on a hidden GPU engine, a few per animation frame, then a strip of survivors. */
export class MutationLab {
  private engine: GpuLenia | null = null;
  private job: {
    species: Species;
    parent: Params;
    queue: Params[];
    index: number;
    trial: Generator<number, TrialResult, void> | null;
    progress: number;
    results: Mutant[];
    tally: Record<Outcome, number>;
  } | null = null;
  survivors: Mutant[] = [];

  constructor(
    private els: Els,
    private hooks: Hooks,
  ) {
    els.button.addEventListener("click", () => (this.job ? this.stop("Stopped.") : this.start()));
  }

  private ensure(): GpuLenia | null {
    if (this.engine) return this.engine;
    try {
      this.engine = new GpuLenia(document.createElement("canvas"));
    } catch {
      // No WebGL2: start() says so.
    }
    return this.engine;
  }

  start(): void {
    if (!this.ensure()) {
      this.els.msg.textContent = "Mutate needs WebGL2, which this browser does not offer.";
      return;
    }
    const { species, params } = this.hooks.parent();
    const strength = this.els.strength.value as Strength;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.job = {
      species,
      parent: params,
      queue: mutants(params, CANDIDATES, seed, strength, RMAX),
      index: 0,
      trial: null,
      progress: 0,
      results: [],
      tally: { glides: 0, circles: 0, stays: 0, died: 0, spread: 0 },
    };
    this.els.button.textContent = "Stop";
    this.els.progress.hidden = false;
    this.els.progress.value = 0;
    this.els.msg.textContent = `Trying ${this.job.queue.length} nudges of ${species.name}…`;
  }

  private stop(msg: string): void {
    this.job = null;
    this.els.button.textContent = "Mutate";
    this.els.progress.hidden = true;
    this.els.msg.textContent = msg;
  }

  /** Does this frame's share of the work. */
  tick(): void {
    const job = this.job;
    const engine = this.engine;
    if (!job || !engine) return;
    const t0 = performance.now();
    let spent = 0;
    while (spent < BUDGET && performance.now() - t0 < FRAME_MS) {
      if (!job.trial) {
        const p = job.queue[job.index];
        if (!p) return this.finish();
        const g = scaledPattern(job.species, p.R);
        const n = trialWorld(Math.max(g.w, g.h), p.R);
        engine.load(centreIn(g, n), n);
        engine.setParams(p);
        job.progress = 0;
        job.trial = runTrial(engine, p, Math.max(1, Math.floor(BUDGET / Math.max(1, engine.cost))));
      }
      const before = job.progress;
      const r = job.trial.next();
      if (r.done) {
        this.record(r.value);
        job.trial = null;
        job.index++;
      } else {
        job.progress = r.value;
        spent += (r.value - before) * engine.cost * trialPlan(job.queue[job.index].T).steps;
      }
      this.els.progress.value = (job.index + (job.trial ? job.progress : 0)) / job.queue.length;
    }
  }

  private record(r: TrialResult): void {
    const job = this.job!;
    const p = job.queue[job.index];
    job.tally[r.outcome]++;
    if (!r.survived) return;
    const n = this.engine!.n;
    job.results.push({
      index: job.index + 1,
      species: job.species,
      params: p,
      outcome: r.outcome,
      speed: r.speed,
      thumb: cropTorus(r.final, n, r.stats.cx, r.stats.cy, fitSpan(r.stats.rg, p.R, n)),
    });
  }

  private finish(): void {
    const job = this.job!;
    const t = job.tally;
    const lived = t.glides + t.circles + t.stays;
    const parts = [`${lived} survived`];
    if (t.died) parts.push(`${t.died} died out`);
    if (t.spread) parts.push(`${t.spread} spread out`);
    this.survivors = job.results.sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome) || b.speed - a.speed);
    this.stop(
      `Tried ${job.queue.length} nudges of ${job.species.name}: ${parts.join(", ")}.` +
        (lived ? "" : " Try a smaller nudge."),
    );
    this.render(job.parent);
    this.hooks.changed(this.survivors);
  }

  /** Clears the strip (when another creature is loaded from the catalogue). */
  clear(): void {
    if (!this.survivors.length) return;
    this.survivors = [];
    this.els.list.replaceChildren();
    this.hooks.changed(this.survivors);
  }

  private render(parent: Params): void {
    this.els.list.replaceChildren(...this.survivors.map((m) => this.card(m, parent)));
  }

  private card(m: Mutant, parent: Params): HTMLLIElement {
    const li = document.createElement("li");
    li.className = "mutant";
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    c.className = "mutant__thumb";
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", `Mutant ${m.index} at the end of its trial`);
    paintGrid(c, m.thumb, this.hooks.palette(), 0.04);
    const title = document.createElement("p");
    title.className = "mutant__title";
    title.textContent = `Mutant ${m.index} · ${OUTCOME_LABELS[m.outcome]}`;
    const rule = document.createElement("p");
    rule.className = "mutant__rule mono";
    rule.textContent = describeChange(parent, m.params);
    const buttons = document.createElement("div");
    buttons.className = "mutant__buttons";
    const load = button("Load", `mutant ${m.index}`);
    load.addEventListener("click", () => this.hooks.load(m));
    const share = button("Copy link", `to mutant ${m.index}`);
    share.addEventListener("click", async () => {
      const ok = await this.hooks.copyLink(m);
      this.els.msg.textContent = ok ? `Link to mutant ${m.index} copied.` : "Copy failed. Load the mutant, then copy the link from the address bar.";
    });
    buttons.append(load, share);
    li.append(c, title, rule, buttons);
    return li;
  }

  /** Repaints thumbnails after a theme change. */
  redraw(): void {
    this.els.list.querySelectorAll("canvas").forEach((c, i) => {
      const m = this.survivors[i];
      if (m) paintGrid(c, m.thumb, this.hooks.palette(), 0.04);
    });
  }
}

function button(text: string, hidden: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "hs-btn hs-btn--quiet";
  const sr = document.createElement("span");
  sr.className = "sr-only";
  sr.textContent = ` ${hidden}`;
  b.append(text, sr);
  return b;
}

const pct = (a: number, b: number) => {
  const d = (b / a - 1) * 100;
  return `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}%`;
};

/** "μ +2.1%, σ −0.8%, R 14": how a mutant differs from its parent. */
function describeChange(parent: Params, p: Params): string {
  const parts: string[] = [];
  if (p.m !== parent.m) parts.push(`μ ${pct(parent.m, p.m)}`);
  if (p.s !== parent.s) parts.push(`σ ${pct(parent.s, p.s)}`);
  if (p.R !== parent.R) parts.push(`R ${p.R}`);
  if (p.b.join() !== parent.b.join()) parts.push("rings changed");
  return parts.join(", ") || "same rule";
}
