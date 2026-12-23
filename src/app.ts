import { animate } from "motion";
import featuredData from "./lenia/featured.json";
import { Camera, worldStats } from "./lenia/camera";
import { GpuLenia, GpuUnsupportedError, type Show } from "./lenia/gpu";
import { GROWTHS, KERNEL_CORES, LIMITS, clamp, formatB } from "./lenia/params";
import { centreIn } from "./lenia/rle";
import { baseParams, scaledPattern } from "./lenia/seed";
import { decodeShare, encodeShare, withOverrides } from "./lenia/share";
import type { Params, Species } from "./lenia/types";
import {
  type Filter,
  GROUPS,
  applyFilter,
  bestMatch,
  drawMap,
  fromMap,
  groupColour,
  groupLabel,
  mapToPointer,
  nearest,
  pointerToMap,
  toMap,
} from "./ui/atlas";
import { Hands } from "./ui/hands";
import { MutationLab, type Mutant } from "./ui/lab";
import { type Rgb, cssRgb, fitCanvas, worldPalette } from "./ui/palette";
import { drawGrowth, drawKernel } from "./ui/plots";
import { isShow, showNote } from "./ui/inside";
import { LivePreview } from "./ui/preview";
import { Specimens } from "./ui/specimens";

const featured = featuredData as Species[];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const state = {
  catalogue: featured.slice(),
  species: featured[0],
  params: baseParams(featured[0]),
  running: !reducedMotion.matches,
  speed: 1,
  follow: true,
  show: "cells" as Show,
  catalogueLoaded: false,
};

const filter: Filter = { hidden: new Set(), query: "" };

let engine: GpuLenia | null = null;
/** World colours, read from the theme in start() and again on theme change. */
let palette: [Rgb, Rgb, Rgb, Rgb];
/** Growth view colours: growing (accent) and shrinking (peach). */
let growthKeys: { up: Rgb; down: Rgb };
const camera = new Camera();

const els = {
  world: $<HTMLCanvasElement>("world"),
  msg: $<HTMLParagraphElement>("world-msg"),
  name: $<HTMLSpanElement>("species-name"),
  code: $<HTMLParagraphElement>("species-code"),
  edited: $<HTMLParagraphElement>("edited"),
  restore: $<HTMLButtonElement>("restore"),
  play: $<HTMLButtonElement>("play"),
  step: $<HTMLButtonElement>("step"),
  reset: $<HTMLButtonElement>("reset"),
  fullscreen: $<HTMLButtonElement>("fullscreen"),
  worldBox: $<HTMLDivElement>("world-box"),
  speed: $<HTMLSelectElement>("speed"),
  view: $<HTMLSelectElement>("view"),
  show: $<HTMLSelectElement>("show"),
  showNote: $<HTMLParagraphElement>("show-note"),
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
  count: $<HTMLParagraphElement>("atlas-count"),
  search: $<HTMLInputElement>("search"),
  names: $<HTMLDataListElement>("species-names"),
  preview: $<HTMLDivElement>("map-preview"),
  previewName: $<HTMLParagraphElement>("preview-name"),
  previewMeta: $<HTMLParagraphElement>("preview-meta"),
};

type NumKey = "R" | "T" | "m" | "s";
const sliders: Record<NumKey, { range: HTMLInputElement; num: HTMLInputElement }> = {
  R: { range: $("R"), num: $("R-num") },
  T: { range: $("T"), num: $("T-num") },
  m: { range: $("m"), num: $("m-num") },
  s: { range: $("s"), num: $("s-num") },
};

const preview = new LivePreview($("preview-world"), () => palette, () => reducedMotion.matches);

const specimens = new Specimens(
  { list: $("specimens"), count: $("specimen-count"), more: $("specimens-more") },
  () => palette,
  (sp) => {
    loadSpecies(sp);
    revealStage();
  },
);

const lab = new MutationLab(
  {
    button: $("mutate"),
    strength: $("strength"),
    progress: $("mutate-progress"),
    msg: $("mutate-msg"),
    list: $("mutants"),
  },
  {
    palette: () => palette,
    parent: () => ({ species: state.species, params: state.params }),
    load: (m: Mutant) => {
      loadSpecies(m.species, m.params, true);
      els.shareMsg.textContent = `Loaded mutant ${m.index}. Copy the share link to keep it.`;
      revealStage();
    },
    copyLink: (m: Mutant) => copyText(linkTo(m.species.id, m.params)),
    changed: () => renderMap(),
  },
);

const hands = new Hands(
  {
    root: $("hands"),
    brush: $("brush"),
    soup: $("soup"),
    clear: $("clear"),
    dropOne: $("drop-one"),
    record: $("record"),
    msg: $("hands-msg"),
  },
  {
    world: els.world,
    engine: () => engine,
    view: () => (state.follow ? camera : { cx: (engine?.n ?? 0) / 2, cy: (engine?.n ?? 0) / 2, span: engine?.n ?? 1 }),
    radius: () => state.params.R,
    pattern: () => scaledPattern(state.species, state.params.R),
    name: () => state.species.name,
    wholeWorld: () => {
      if (!state.follow) return;
      els.view.value = "world";
      state.follow = false;
      draw();
    },
    changed: (read) => {
      if (read) readWorld();
      draw();
    },
  },
);

// ---------- world ----------

function worldSize(maxDim: number): number {
  return maxDim > 160 ? 512 : 256;
}

/** Seeds the world with the current species, zoomed to the current radius, and points the camera at it. */
function seed(): void {
  const g = scaledPattern(state.species, state.params.R);
  const n = worldSize(Math.max(g.w, g.h));
  const cells = centreIn(g, n);
  camera.snap(worldStats(cells, n), n, state.params.R, 0);
  if (engine) {
    engine.load(cells, n);
    engine.setParams(state.params);
    draw();
  }
  els.size.value = `${n}×${n}`;
  frameCount = 0;
  updateStats();
}

/** Loads a species; `keepMutants` keeps the Mutate strip (loading one of its survivors). */
function loadSpecies(sp: Species, overrides?: Partial<Params>, keepMutants = false): void {
  if (!keepMutants && sp.id !== state.species.id) lab.clear();
  state.species = sp;
  state.params = withOverrides(baseParams(sp), overrides ?? {});
  els.name.textContent = sp.name;
  els.code.textContent = sp.code;
  els.select.value = String(sp.id);
  specimens.mark(sp.id);
  syncControls();
  seed();
  scheduleHash();
}

/** Brings the world into view after picking a creature further down the page. */
function revealStage(): void {
  const b = els.world.getBoundingClientRect();
  if (b.top >= 0 && b.bottom <= innerHeight) return;
  els.world.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "center" });
}

function view() {
  return state.follow ? camera : undefined;
}

function draw(): void {
  if (!engine) return;
  engine.draw(palette, view(), state.show === "cells" ? undefined : { show: state.show, ...growthKeys });
  els.world.dataset.span = String(Math.round(state.follow ? camera.span : engine.n));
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
  // The inside views depend on the rule as well as the cells, so they change even while paused.
  if (state.show !== "cells") draw();
}

function setShow(show: Show): void {
  state.show = show;
  els.show.value = show;
  renderShowNote();
  draw();
}

function renderShowNote(): void {
  const note = showNote(state.show, state.params.m);
  els.showNote.hidden = !note;
  if (!note) return els.showNote.replaceChildren();
  const parts: (string | HTMLElement)[] = [note.text];
  if (note.keys) {
    const key = (colour: string, label: string) => {
      const sw = document.createElement("span");
      sw.className = "show-note__key";
      sw.style.background = `var(${colour})`;
      sw.setAttribute("aria-hidden", "true");
      return [" ", sw, label] as const;
    };
    parts.push(...key("--accent", note.keys.up), " ·", ...key("--fx-2", note.keys.down));
  }
  els.showNote.replaceChildren(...parts);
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
  const edited = encodeShare({ id: 0, params: p }) !== encodeShare({ id: 0, params: baseParams(state.species) });
  els.edited.hidden = !edited;
  els.restore.hidden = !edited;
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
  if (state.show === "potential") renderShowNote();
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


// ---------- full screen ----------

/** Shows the world alone on the whole screen where the browser allows it (not on iPhone). Space plays and pauses there. */
function setupFullscreen(): void {
  if (!document.fullscreenEnabled) return;
  els.fullscreen.hidden = false;
  els.fullscreen.addEventListener("click", () => {
    els.worldBox.requestFullscreen().catch(() => (els.shareMsg.textContent = "This browser did not allow full screen."));
  });
  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement === els.worldBox) {
      els.worldBox.tabIndex = 0;
      els.worldBox.focus();
    } else if (els.worldBox.hasAttribute("tabindex")) {
      els.worldBox.removeAttribute("tabindex");
      els.fullscreen.focus();
    }
  });
  els.worldBox.addEventListener("keydown", (e) => {
    if (document.fullscreenElement !== els.worldBox || e.key !== " ") return;
    e.preventDefault();
    setRunning(!state.running);
  });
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

/** Full address of a creature and rule. */
const linkTo = (id: number, params: Params) => location.origin + location.pathname + encodeShare({ id, params });

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function copyLink(): Promise<void> {
  hashDirty = true;
  flushHash(true);
  if (await copyText(location.href)) {
    els.shareMsg.textContent = "Link copied.";
    // Springy confirmation via Motion; skipped when the user prefers reduced motion.
    if (!reducedMotion.matches) {
      animate(els.share, { scale: [1.08, 1] }, { type: "spring", stiffness: 500, damping: 15 });
    }
  } else {
    els.shareMsg.textContent = `Copy this link: ${location.href}`;
  }
}


// ---------- catalogue, filter and map ----------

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
      els.names.replaceChildren(...list.map((sp) => new Option(sp.code, sp.name)));
      applyFilters();
    })
    .catch(() => {
      els.mapReadout.textContent = "The full catalogue did not load. The gallery species are still shown.";
    });
  return cataloguePromise;
}

let shown: Species[] = featured.slice();
let shownIds = new Set(shown.map((s) => s.id));

/** Re-runs the filter for the map, the legend, the count and the specimen plates. */
function applyFilters(): void {
  shown = applyFilter(state.catalogue, filter);
  shownIds = new Set(shown.map((s) => s.id));
  const total = state.catalogue.length;
  els.count.textContent = shown.length === total ? `${total} species` : `${shown.length} of ${total} species`;
  specimens.set(shown, total);
  renderLegend();
  renderMap();
}

function renderLegend(): void {
  els.legend.replaceChildren(
    ...GROUPS.map((g) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "legend__btn";
      btn.setAttribute("aria-pressed", String(!filter.hidden.has(g)));
      const dot = document.createElement("span");
      dot.className = "legend__dot";
      dot.style.background = groupColour(g);
      const count = state.catalogue.filter((s) => s.group === g).length;
      btn.append(dot, `${groupLabel(g)} (${count})`);
      btn.addEventListener("click", () => {
        if (filter.hidden.has(g)) filter.hidden.delete(g);
        else filter.hidden.add(g);
        applyFilters();
        els.legend.querySelectorAll<HTMLButtonElement>("button")[GROUPS.indexOf(g)]?.focus();
      });
      li.append(btn);
      return li;
    }),
  );
}

let mapCursor: [number, number] | null = null;
let hoverId: number | null = null;

function renderMap(): void {
  drawMap(els.map, {
    species: state.catalogue,
    shown: shownIds,
    currentId: state.species.id,
    hoverId,
    m: state.params.m,
    s: state.params.s,
    cursor: mapCursor,
    mutants: lab.survivors.map((m) => m.params),
  });
}

function describe(x: number, y: number, near: Species | null): string {
  const { m, s } = fromMap(x, y);
  return `μ ${m.toFixed(3)}, σ ${s.toFixed(4)}${near ? ` · ${near.name}` : ""}`;
}

/** Shows the live preview for a species next to a point (CSS pixels inside the map), or hides it. */
function showPreview(sp: Species | null, at?: [number, number]): void {
  if (hoverId !== (sp?.id ?? null)) {
    hoverId = sp?.id ?? null;
    renderMap();
  }
  if (!sp || !at) {
    els.preview.hidden = true;
    preview.hide();
    return;
  }
  els.previewName.textContent = sp.name;
  els.previewMeta.textContent = `${sp.code} · ${sp.family}`;
  els.preview.hidden = false;
  // Beside the point, flipped to stay inside the map.
  const box = els.map.getBoundingClientRect();
  const w = els.preview.offsetWidth;
  const h = els.preview.offsetHeight;
  const gap = 16;
  const left = at[0] + gap + w > box.width ? at[0] - gap - w : at[0] + gap;
  const top = clamp(at[1] - h / 2, 0, Math.max(0, box.height - h));
  els.preview.style.left = `${Math.max(0, left)}px`;
  els.preview.style.top = `${top}px`;
  preview.show(sp);
}

function pickSpecies(sp: Species): void {
  loadSpecies(sp);
  els.mapReadout.textContent = `Loaded ${sp.name}.`;
  // On a phone the world sits below the map (and pauses off screen): bring it into view.
  revealStage();
}

/** Sets μ and σ from a map point, rounded to the precision a share link keeps. */
function setFromMap(x: number, y: number): void {
  const { m, s } = fromMap(x, y);
  setParams({ m: Math.round(m * 1000) / 1000, s: Math.round(s * 10000) / 10000 });
  els.mapReadout.textContent = `Trying μ ${state.params.m}, σ ${state.params.s} on ${state.species.name}.`;
}

function mapPick(x: number, y: number): void {
  const near = nearest(shown, x, y, 0.02);
  if (near) return pickSpecies(near);
  setFromMap(x, y);
}

function setupMap(): void {
  els.map.addEventListener("pointermove", (e) => {
    const [x, y] = pointerToMap(els.map, e.clientX, e.clientY);
    const near = nearest(shown, x, y, 0.02);
    els.map.title = describe(x, y, near);
    // Touch has no hover: a tap loads straight away.
    if (e.pointerType === "touch") return;
    const b = els.map.getBoundingClientRect();
    showPreview(near, [e.clientX - b.left, e.clientY - b.top]);
  });
  els.map.addEventListener("pointerleave", () => {
    if (!mapCursor) showPreview(null);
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
    const near = nearest(shown, x, y);
    if (moves[e.key]) {
      e.preventDefault();
      mapCursor = [clamp(x + moves[e.key][0], 0, 1), clamp(y + moves[e.key][1], 0, 1)];
      const hit = nearest(shown, ...mapCursor);
      els.mapReadout.textContent = describe(...mapCursor, hit);
      showPreview(hit, hit ? mapToPointer(els.map, ...toMap(hit.params.m, hit.params.s)) : undefined);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (near) pickSpecies(near);
    } else if (e.key === "t" || e.key === "T") {
      e.preventDefault();
      setFromMap(x, y);
    } else if (e.key === "Escape") {
      showPreview(null);
    }
  });
  els.map.addEventListener("blur", () => {
    mapCursor = null;
    showPreview(null);
  });
}

function setupSearch(): void {
  els.search.addEventListener("input", () => {
    filter.query = els.search.value;
    applyFilters();
  });
  els.search.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const sp = bestMatch(shown, els.search.value) ?? bestMatch(state.catalogue, els.search.value);
    if (sp) {
      pickSpecies(sp);
    } else {
      els.mapReadout.textContent = `No species matches “${els.search.value}”.`;
    }
  });
}

// ---------- loop ----------

let frameCount = 0;
function updateStats(): void {
  if (!engine) return;
  els.time.value = (engine.steps / state.params.T).toFixed(1);
}

/** Reads the world back (slow): mass for the stats, centre and spread for the camera. */
function readWorld(): void {
  if (!engine) return;
  const s = worldStats(engine.read(), engine.n);
  camera.observe(s, engine.steps, state.params.R);
  els.mass.value = s.mass.toFixed(1);
  els.world.dataset.mass = String(s.mass);
  els.world.dataset.steps = String(engine.steps);
  els.msg.hidden = s.mass > 1e-3;
  if (s.mass <= 1e-3) els.msg.textContent = "It died out. Reset, or pick other values.";
}

/** The simulation runs only while the world is on screen, so scrolling away frees the GPU for the rest of the page. */
let worldVisible = true;

function frame(): void {
  flushHash();
  // A clip keeps recording when the world scrolls out of view.
  if (engine && (worldVisible || hands.recording)) {
    let dirty = fitCanvas(els.world);
    if (state.running) {
      // Keep each frame under about 300M texture reads so big kernels on big worlds don't stall the GPU.
      engine.step(Math.max(1, Math.min(state.speed, Math.floor(3e8 / Math.max(1, engine.cost)))));
      updateStats();
      // Read often enough for the camera to keep up; big worlds read less (the read is the slow part).
      if (++frameCount % (engine.n > 256 ? 20 : 10) === 1) readWorld();
      dirty = true;
    }
    if (state.follow && state.running) camera.advance(engine.steps, !reducedMotion.matches);
    if (dirty || hands.recording) draw();
  }
  preview.tick();
  lab.tick();
  requestAnimationFrame(frame);
}

function setRunning(on: boolean): void {
  state.running = on;
  els.play.textContent = on ? "Pause" : "Play";
}

// ---------- boot ----------

function readColours(): void {
  palette = worldPalette();
  growthKeys = { up: cssRgb("--accent"), down: cssRgb("--fx-2") };
}

export function redrawForTheme(): void {
  readColours();
  draw();
  syncControls();
  renderLegend();
  specimens.redraw();
  preview.redraw();
  lab.redraw();
}

export async function start(): Promise<void> {
  readColours();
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
  els.restore.addEventListener("click", () => loadSpecies(state.species, undefined, true));
  els.play.addEventListener("click", () => setRunning(!state.running));
  els.step.addEventListener("click", () => {
    setRunning(false);
    engine?.step(1);
    updateStats();
    readWorld();
    if (state.follow) camera.advance(engine?.steps ?? 0, false);
    draw();
  });
  els.reset.addEventListener("click", () => {
    seed();
    readWorld();
  });
  els.speed.addEventListener("change", () => (state.speed = Number(els.speed.value)));
  els.view.addEventListener("change", () => {
    state.follow = els.view.value === "follow";
    if (state.follow && engine) {
      camera.snap(worldStats(engine.read(), engine.n), engine.n, state.params.R, engine.steps);
    }
    draw();
  });
  els.show.addEventListener("change", () => {
    if (isShow(els.show.value)) setShow(els.show.value);
  });
  document.querySelectorAll<HTMLButtonElement>(".how__show").forEach((b) =>
    b.addEventListener("click", () => {
      const show = b.dataset.show ?? "";
      if (!isShow(show)) return;
      setShow(show);
      revealStage();
    }),
  );
  setupFullscreen();
  els.share.addEventListener("click", copyLink);
  window.addEventListener("hashchange", () => void applyHash());
  setupMap();
  setupSearch();
  renderSpeciesSelect();
  applyFilters();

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
  readWorld();
  requestAnimationFrame(frame);
  void loadCatalogue();
}
