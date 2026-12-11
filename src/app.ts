import { animate } from "motion";
import featuredData from "./lenia/featured.json";
import { GpuLenia, GpuUnsupportedError } from "./lenia/gpu";
import { GROWTHS, KERNEL_CORES, LIMITS, formatB, sanitize, speciesParams } from "./lenia/params";
import { centreIn, decodeRle, zoomGrid } from "./lenia/rle";
import { decodeShare, encodeShare, withOverrides } from "./lenia/share";
import type { Params, Species } from "./lenia/types";
import { GROUPS, drawMap, fromMap, groupColour, nearest, pointerToMap, toMap } from "./ui/atlas";
import { fitCanvas, worldPalette } from "./ui/palette";
import { drawGrowth, drawKernel } from "./ui/plots";

/** Species with a larger radius are zoomed down to this, as LeniaND.py does, to keep the GPU cost bounded. */
const RMAX = 18;
const featured = featuredData as Species[];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const state = {
  catalogue: featured.slice(),
  species: featured[0],
  /** The species' parameters after any zoom: what Reset returns to and what the link compares against. */
  base: speciesParams(featured[0]),
  params: speciesParams(featured[0]),
  running: !matchMedia("(prefers-reduced-motion: reduce)").matches,
  speed: 1,
  catalogueLoaded: false,
};

let engine: GpuLenia | null = null;

const els = {
  world: $<HTMLCanvasElement>("world"),
  msg: $<HTMLParagraphElement>("world-msg"),
  name: $<HTMLSpanElement>("species-name"),
  code: $<HTMLParagraphElement>("species-code"),
  play: $<HTMLButtonElement>("play"),
  step: $<HTMLButtonElement>("step"),
  reset: $<HTMLButtonElement>("reset"),
  speed: $<HTMLSelectElement>("speed"),
  time: $<HTMLOutputElement>("stat-time"),
  mass: $<HTMLOutputElement>("stat-mass"),
  size: $<HTMLOutputElement>("stat-world"),
  share: $<HTMLButtonElement>("share"),
  shareMsg: $<HTMLParagraphElement>("share-msg"),
  select: $<HTMLSelectElement>("species"),
  scaleNote: $<HTMLParagraphElement>("scale-note"),
  kn: $<HTMLSelectElement>("kn"),
  gn: $<HTMLSelectElement>("gn"),
  peaks: $<HTMLDivElement>("peaks"),
  peakAdd: $<HTMLButtonElement>("peak-add"),
  peakRemove: $<HTMLButtonElement>("peak-remove"),
  kernelPlot: $<HTMLCanvasElement>("kernel-plot"),
  growthPlot: $<HTMLCanvasElement>("growth-plot"),
  map: $<HTMLCanvasElement>("map"),
  mapReadout: $<HTMLParagraphElement>("map-readout"),
  legend: $<HTMLUListElement>("map-legend"),
};

type NumKey = "R" | "T" | "m" | "s";
const sliders: Record<NumKey, { range: HTMLInputElement; num: HTMLInputElement }> = {
  R: { range: $("R"), num: $("R-num") },
  T: { range: $("T"), num: $("T-num") },
  m: { range: $("m"), num: $("m-num") },
  s: { range: $("s"), num: $("s-num") },
};

// ---------- world ----------

function worldSize(maxDim: number): number {
  return maxDim > 160 ? 512 : 256;
}

/** Seeds the world with the current species, zoomed to the current radius. */
function seed(): void {
  const native = speciesParams(state.species);
  const f = state.params.R / native.R;
  const g = zoomGrid(decodeRle(state.species.cells), f);
  const n = worldSize(Math.max(g.w, g.h));
  if (engine) {
    engine.load(centreIn(g, n), n);
    engine.setParams(state.params);
    engine.draw(worldPalette());
  }
  els.size.value = `${n}×${n}`;
  massCheck = 0;
  updateStats();
}

function loadSpecies(sp: Species, overrides?: Partial<Params>): void {
  state.species = sp;
  const native = speciesParams(sp);
  state.base = native.R > RMAX ? { ...native, R: RMAX } : native;
  state.params = overrides ? withOverrides(state.base, overrides) : { ...state.base };
  els.name.textContent = sp.name;
  els.code.textContent = sp.code;
  els.select.value = String(sp.id);
  els.scaleNote.hidden = native.R <= RMAX;
  els.scaleNote.textContent = `Shown at radius ${RMAX}; its catalogued radius is ${native.R}.`;
  syncControls();
  seed();
  scheduleHash();
}

// ---------- controls ----------

function setupSlider(key: NumKey): void {
  const lim = LIMITS[key];
  const { range, num } = sliders[key];
  for (const el of [range, num]) {
    el.min = String(lim.min);
    el.max = String(key === "T" ? 100 : lim.max);
    el.step = String(lim.step);
  }
  num.max = String(lim.max);
  const apply = (v: number) => {
    if (!Number.isFinite(v)) return;
    setParams({ [key]: v });
  };
  range.addEventListener("input", () => apply(Number(range.value)));
  num.addEventListener("input", () => apply(Number(num.value)));
  num.addEventListener("change", () => (num.value = String(state.params[key])));
}

function setParams(patch: Partial<Params>): void {
  const before = state.params;
  state.params = sanitize({ ...state.params, ...patch });
  engine?.setParams(state.params);
  syncControls(before);
  scheduleHash();
}

function syncControls(before?: Params): void {
  const p = state.params;
  for (const key of Object.keys(sliders) as NumKey[]) {
    const { range, num } = sliders[key];
    if (document.activeElement !== num) num.value = String(p[key]);
    range.value = String(p[key]);
  }
  els.kn.value = String(p.kn);
  els.gn.value = String(p.gn);
  if (!before || before.b.length !== p.b.length) renderPeaks();
  else
    els.peaks.querySelectorAll<HTMLInputElement>("input").forEach((el, i) => {
      el.value = String(p.b[i]);
      const out = el.nextElementSibling as HTMLOutputElement;
      out.value = formatB([p.b[i]]);
    });
  els.peakAdd.disabled = p.b.length >= LIMITS.shells;
  els.peakRemove.disabled = p.b.length <= 1;
  drawKernel(els.kernelPlot, p);
  drawGrowth(els.growthPlot, p);
  renderMap();
}

function renderPeaks(): void {
  const p = state.params;
  els.peaks.replaceChildren(
    ...p.b.map((v, i) => {
      const row = document.createElement("div");
      row.className = "slider";
      const id = `peak-${i}`;
      const label = document.createElement("label");
      label.htmlFor = id;
      label.textContent = `Ring ${i + 1} peak`;
      const input = document.createElement("input");
      Object.assign(input, { id, type: "range", min: "0", max: "1", step: String(LIMITS.peak.step), value: String(v) });
      const out = document.createElement("output");
      out.className = "mono";
      out.htmlFor.add(id);
      out.value = formatB([v]);
      input.addEventListener("input", () => {
        const b = state.params.b.slice();
        b[i] = Number(input.value);
        setParams({ b });
      });
      row.append(label, input, out);
      return row;
    }),
  );
}

function fillSelect(sel: HTMLSelectElement, items: readonly { label: string }[]): void {
  sel.replaceChildren(...items.map((it, i) => new Option(it.label, String(i + 1))));
}

function renderSpeciesSelect(): void {
  const gallery = document.createElement("optgroup");
  gallery.label = "Gallery";
  gallery.append(...featured.map((sp) => new Option(sp.name, String(sp.id))));
  const groups = GROUPS.map((g) => {
    const og = document.createElement("optgroup");
    og.label = g === "Other" ? "Other orders" : g;
    og.append(
      ...state.catalogue
        .filter((sp) => sp.group === g)
        .map((sp) => new Option(`${sp.code} · ${sp.name}`, String(sp.id))),
    );
    return og;
  });
  els.select.replaceChildren(gallery, ...(state.catalogueLoaded ? groups.filter((g) => g.children.length) : []));
  els.select.value = String(state.species.id);
}

// ---------- share links ----------

let hashTimer = 0;
function scheduleHash(): void {
  clearTimeout(hashTimer);
  hashTimer = window.setTimeout(() => {
    const hash = encodeShare({ id: state.species.id, params: state.params });
    if (location.hash !== hash) history.replaceState(null, "", hash);
  }, 250);
}

async function applyHash(): Promise<boolean> {
  const d = decodeShare(location.hash);
  if (!d) return false;
  let sp = state.catalogue.find((s) => s.id === d.id);
  if (!sp) {
    await loadCatalogue();
    sp = state.catalogue.find((s) => s.id === d.id);
  }
  if (!sp) return false;
  // Skip our own replaceState echoes.
  if (sp.id === state.species.id && encodeShare({ id: sp.id, params: state.params }) === location.hash) return true;
  loadSpecies(sp, d.overrides);
  return true;
}

async function copyLink(): Promise<void> {
  clearTimeout(hashTimer);
  const hash = encodeShare({ id: state.species.id, params: state.params });
  history.replaceState(null, "", hash);
  try {
    await navigator.clipboard.writeText(location.href);
    els.shareMsg.textContent = "Link copied.";
    // Springy confirmation via Motion; skipped when the user prefers reduced motion.
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      animate(els.share, { scale: [1.08, 1] }, { type: "spring", stiffness: 500, damping: 15 });
    }
  } catch {
    els.shareMsg.textContent = `Copy this link: ${location.href}`;
  }
}

// ---------- catalogue and map ----------

let cataloguePromise: Promise<void> | null = null;
function loadCatalogue(): Promise<void> {
  cataloguePromise ??= fetch("/lenia/species.json")
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<Species[]>;
    })
    .then((list) => {
      state.catalogue = list;
      state.catalogueLoaded = true;
      renderSpeciesSelect();
      renderLegend();
      renderMap();
    })
    .catch(() => {
      els.mapReadout.textContent = "The full catalogue did not load. The gallery species are still shown.";
    });
  return cataloguePromise;
}

function renderLegend(): void {
  els.legend.replaceChildren(
    ...GROUPS.map((g) => {
      const li = document.createElement("li");
      const dot = document.createElement("span");
      dot.className = "legend__dot";
      dot.style.background = groupColour(g);
      const count = state.catalogue.filter((s) => s.group === g).length;
      li.append(dot, `${g === "Other" ? "Other orders" : g} (${count})`);
      return li;
    }),
  );
}

let mapCursor: [number, number] | null = null;
function renderMap(): void {
  drawMap(els.map, { species: state.catalogue, currentId: state.species.id, m: state.params.m, s: state.params.s });
}

function describe(x: number, y: number): string {
  const { m, s } = fromMap(x, y);
  const near = nearest(state.catalogue, x, y, 0.03);
  return `μ ${m.toFixed(3)}, σ ${s.toFixed(4)}${near ? ` · ${near.name}` : ""}`;
}

function mapPick(x: number, y: number): void {
  const near = nearest(state.catalogue, x, y, 0.02);
  if (near) {
    loadSpecies(near);
    els.mapReadout.textContent = `Loaded ${near.name}.`;
  } else {
    const { m, s } = fromMap(x, y);
    setParams({ m: Math.round(m * 1000) / 1000, s: Math.round(s * 10000) / 10000 });
    els.mapReadout.textContent = `Trying μ ${state.params.m}, σ ${state.params.s} on ${state.species.name}.`;
  }
}

function setupMap(): void {
  els.map.addEventListener("pointermove", (e) => {
    const [x, y] = pointerToMap(els.map, e.clientX, e.clientY);
    els.map.title = describe(x, y);
  });
  els.map.addEventListener("click", (e) => mapPick(...pointerToMap(els.map, e.clientX, e.clientY)));
  els.map.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    mapCursor ??= toMap(state.params.m, state.params.s);
    const [x, y] = mapCursor;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      mapCursor = [Math.min(1, Math.max(0, x + moves[e.key][0])), Math.min(1, Math.max(0, y + moves[e.key][1]))];
      const { m, s } = fromMap(...mapCursor);
      setParams({ m: Math.round(m * 1000) / 1000, s: Math.round(s * 10000) / 10000 });
      els.mapReadout.textContent = describe(...mapCursor);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const near = nearest(state.catalogue, x, y);
      if (near) {
        loadSpecies(near);
        els.mapReadout.textContent = `Loaded ${near.name}.`;
      }
    }
  });
  els.map.addEventListener("blur", () => (mapCursor = null));
}

// ---------- loop ----------

let massCheck = 0;
function updateStats(): void {
  if (!engine) return;
  els.time.value = (engine.steps / state.params.T).toFixed(1);
}

function readMass(): void {
  if (!engine) return;
  let m = 0;
  for (const v of engine.read()) m += v;
  els.mass.value = m.toFixed(1);
  els.world.dataset.mass = String(m);
  els.world.dataset.steps = String(engine.steps);
  els.msg.hidden = m > 1e-3;
  if (m <= 1e-3) els.msg.textContent = "It died out. Reset, or pick other values.";
}

function frame(): void {
  if (engine) {
    if (fitCanvas(els.world)) engine.draw(worldPalette());
    if (state.running) {
      // Keep each frame under about 300M texture reads so big kernels on big worlds don't stall the GPU.
      engine.step(Math.max(1, Math.min(state.speed, Math.floor(3e8 / Math.max(1, engine.cost)))));
      engine.draw(worldPalette());
      updateStats();
      if (++massCheck % 20 === 1) readMass();
    }
  }
  requestAnimationFrame(frame);
}

function setRunning(on: boolean): void {
  state.running = on;
  els.play.textContent = on ? "Pause" : "Play";
  els.play.setAttribute("aria-pressed", String(!on));
}

// ---------- boot ----------

export function redrawForTheme(): void {
  engine?.draw(worldPalette());
  syncControls(state.params);
  renderLegend();
}

export async function start(): Promise<void> {
  fillSelect(els.kn, KERNEL_CORES);
  fillSelect(els.gn, GROWTHS);
  (Object.keys(sliders) as NumKey[]).forEach(setupSlider);
  els.kn.addEventListener("change", () => setParams({ kn: Number(els.kn.value) }));
  els.gn.addEventListener("change", () => setParams({ gn: Number(els.gn.value) }));
  els.peakAdd.addEventListener("click", () => setParams({ b: [...state.params.b, 1] }));
  els.peakRemove.addEventListener("click", () => setParams({ b: state.params.b.slice(0, -1) }));
  els.select.addEventListener("change", () => {
    const id = Number(els.select.value);
    const sp = state.catalogue.find((s) => s.id === id);
    if (sp) loadSpecies(sp);
  });
  els.play.addEventListener("click", () => setRunning(!state.running));
  els.step.addEventListener("click", () => {
    setRunning(false);
    engine?.step(1);
    engine?.draw(worldPalette());
    updateStats();
    readMass();
  });
  els.reset.addEventListener("click", () => {
    seed();
    readMass();
  });
  els.speed.addEventListener("change", () => (state.speed = Number(els.speed.value)));
  els.share.addEventListener("click", copyLink);
  window.addEventListener("hashchange", () => void applyHash());
  setupMap();
  renderSpeciesSelect();
  renderLegend();

  try {
    fitCanvas(els.world);
    engine = new GpuLenia(els.world);
    els.world.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      engine = null;
      els.msg.hidden = false;
      els.msg.textContent = "The GPU reset. Reload the page to start again.";
    });
  } catch (err) {
    engine = null;
    els.msg.hidden = false;
    els.msg.textContent =
      err instanceof GpuUnsupportedError ? `${err.message} Lenia Atlas needs WebGL2.` : "The GPU simulation could not start.";
    console.error(err);
  }

  setRunning(state.running);
  if (!(await applyHash())) loadSpecies(featured[0]);
  readMass();
  requestAnimationFrame(frame);
  void loadCatalogue();
}
