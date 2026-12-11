import { animate } from "motion";
import featuredData from "./lenia/featured.json";
import { GpuLenia, GpuUnsupportedError } from "./lenia/gpu";
import { GROWTHS, KERNEL_CORES, LIMITS, clamp, formatB, speciesParams } from "./lenia/params";
import { centreIn, decodeRle, zoomGrid } from "./lenia/rle";
import { decodeShare, encodeShare, withOverrides } from "./lenia/share";
import type { Params, Species } from "./lenia/types";
import { GROUPS, drawMap, fromMap, groupColour, groupLabel, nearest, pointerToMap, toMap } from "./ui/atlas";
import { type Rgb, fitCanvas, worldPalette } from "./ui/palette";
import { drawGrowth, drawKernel } from "./ui/plots";

/** Species with a larger radius are zoomed down to this, as LeniaND.py does, to keep the GPU cost bounded. */
const RMAX = 18;
const featured = featuredData as Species[];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const state = {
  catalogue: featured.slice(),
  species: featured[0],
  params: speciesParams(featured[0]),
  running: !reducedMotion.matches,
  speed: 1,
  catalogueLoaded: false,
};

let engine: GpuLenia | null = null;
/** World colours, read from the theme in start() and again on theme change. */
let palette: [Rgb, Rgb, Rgb, Rgb];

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
  const g = zoomGrid(decodeRle(state.species.cells), state.params.R / state.species.params.R);
  const n = worldSize(Math.max(g.w, g.h));
  if (engine) {
    engine.load(centreIn(g, n), n);
    engine.setParams(state.params);
    engine.draw(palette);
  }
  els.size.value = `${n}×${n}`;
  massCheck = 0;
  updateStats();
}

function loadSpecies(sp: Species, overrides?: Partial<Params>): void {
  state.species = sp;
  const native = speciesParams(sp);
  const base = native.R > RMAX ? { ...native, R: RMAX } : native;
  state.params = withOverrides(base, overrides ?? {});
  els.name.textContent = sp.name;
  els.code.textContent = sp.code;
  els.select.value = String(sp.id);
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
    el.max = String(lim.max);
    el.step = String(lim.step);
  }
  const apply = (v: number) => {
    if (!Number.isFinite(v)) return;
    setParams({ [key]: v }, true);
  };
  for (const el of [range, num]) el.addEventListener("input", () => apply(Number(el.value)));
  num.addEventListener("change", () => (num.value = String(state.params[key])));
}

/** `drag` marks a stream of slider input, which updates the link at most every 100 ms. */
function setParams(patch: Partial<Params>, drag = false): void {
  state.params = withOverrides(state.params, patch);
  engine?.setParams(state.params);
  syncControls();
  scheduleHash(drag);
}

function syncControls(): void {
  const p = state.params;
  for (const key of Object.keys(sliders) as NumKey[]) {
    const { range, num } = sliders[key];
    if (document.activeElement !== num) num.value = String(p[key]);
    range.value = String(p[key]);
  }
  const nativeR = state.species.params.R;
  els.scaleNote.hidden = p.R === nativeR;
  els.scaleNote.textContent = `Catalogued radius is ${nativeR}. Reset reseeds the creature scaled to radius ${p.R}.`;
  els.kn.value = String(p.kn);
  els.gn.value = String(p.gn);
  if (els.peaks.children.length !== p.b.length) renderPeaks();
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
        setParams({ b }, true);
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
    og.label = groupLabel(g);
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

// The link is written at once, except while a slider drags: then at most every 100 ms (browsers
// throttle history updates), with the last value flushed from the frame loop.
let hashDirty = false;
let lastHashWrite = -Infinity;
function scheduleHash(drag = false): void {
  hashDirty = true;
  flushHash(!drag);
}

function flushHash(force = false): void {
  if (!hashDirty || (!force && performance.now() - lastHashWrite < 100)) return;
  hashDirty = false;
  lastHashWrite = performance.now();
  const hash = encodeShare({ id: state.species.id, params: state.params });
  if (location.hash !== hash) history.replaceState(null, "", hash);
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
  loadSpecies(sp, d.overrides);
  return true;
}

async function copyLink(): Promise<void> {
  hashDirty = true;
  flushHash(true);
  try {
    await navigator.clipboard.writeText(location.href);
    els.shareMsg.textContent = "Link copied.";
    // Springy confirmation via Motion; skipped when the user prefers reduced motion.
    if (!reducedMotion.matches) {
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
      li.append(dot, `${groupLabel(g)} (${count})`);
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

function pickSpecies(sp: Species): void {
  loadSpecies(sp);
  els.mapReadout.textContent = `Loaded ${sp.name}.`;
}

/** Sets μ and σ from a map point, rounded to the precision a share link keeps. */
function setFromMap(x: number, y: number): void {
  const { m, s } = fromMap(x, y);
  setParams({ m: Math.round(m * 1000) / 1000, s: Math.round(s * 10000) / 10000 });
}

function mapPick(x: number, y: number): void {
  const near = nearest(state.catalogue, x, y, 0.02);
  if (near) return pickSpecies(near);
  setFromMap(x, y);
  els.mapReadout.textContent = `Trying μ ${state.params.m}, σ ${state.params.s} on ${state.species.name}.`;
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
      mapCursor = [clamp(x + moves[e.key][0], 0, 1), clamp(y + moves[e.key][1], 0, 1)];
      setFromMap(...mapCursor);
      els.mapReadout.textContent = describe(...mapCursor);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const near = nearest(state.catalogue, x, y);
      if (near) pickSpecies(near);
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

/** The simulation runs only while the world is on screen, so scrolling away frees the GPU for the rest of the page. */
let worldVisible = true;

function frame(): void {
  flushHash();
  if (engine && worldVisible) {
    if (fitCanvas(els.world)) engine.draw(palette);
    if (state.running) {
      // Keep each frame under about 300M texture reads so big kernels on big worlds don't stall the GPU.
      engine.step(Math.max(1, Math.min(state.speed, Math.floor(3e8 / Math.max(1, engine.cost)))));
      engine.draw(palette);
      updateStats();
      if (++massCheck % 20 === 1) readMass();
    }
  }
  requestAnimationFrame(frame);
}

function setRunning(on: boolean): void {
  state.running = on;
  els.play.textContent = on ? "Pause" : "Play";
}

// ---------- boot ----------

export function redrawForTheme(): void {
  palette = worldPalette();
  engine?.draw(palette);
  syncControls();
  renderLegend();
}

export async function start(): Promise<void> {
  palette = worldPalette();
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
    engine?.draw(palette);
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

  new IntersectionObserver(([e]) => (worldVisible = e.isIntersecting)).observe(els.world);
  setRunning(state.running);
  if (!(await applyHash())) loadSpecies(featured[0]);
  readMass();
  requestAnimationFrame(frame);
  void loadCatalogue();
}
