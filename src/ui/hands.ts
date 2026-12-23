// Hands: play with the world directly. Paint soft random cells, wipe them, drop more copies of the creature, start from a random
// soup or a clear dish, and record a short video clip of the world. Painting doesn't change the rule, so share links stay as they are.
import type { GpuLenia } from "../lenia/gpu";
import { pointerToCell, rotate, soup, stamp, type ViewWindow } from "../lenia/sandbox";
import type { Grid } from "../lenia/types";

type Hand = "watch" | "paint" | "erase" | "drop";
const RECORD_MS = 10_000;

export interface HandsEls {
  root: HTMLElement;
  brush: HTMLSelectElement;
  soup: HTMLButtonElement;
  clear: HTMLButtonElement;
  dropOne: HTMLButtonElement;
  record: HTMLButtonElement;
  msg: HTMLElement;
}
export interface HandsDeps {
  world: HTMLCanvasElement;
  engine: () => GpuLenia | null;
  /** The window the world is drawn with (the follow camera's, or the whole torus). */
  view: () => ViewWindow;
  radius: () => number;
  pattern: () => Grid;
  name: () => string;
  /** Switch the stage to the whole world, so a stroke lands where it was drawn. */
  wholeWorld: () => void;
  /** The cells changed: redraw; `read` also reads the world back for the stats (slow, so not on every pointer move). */
  changed: (read: boolean) => void;
}

export class Hands {
  private hand: Hand = "watch";
  private recorder: MediaRecorder | null = null;
  private stopTimer = 0;

  constructor(private els: HandsEls, private d: HandsDeps) {
    for (const r of els.root.querySelectorAll<HTMLInputElement>('input[name="hand"]')) r.addEventListener("change", () => r.checked && this.pick(r.value as Hand));
    els.soup.addEventListener("click", () => this.fill(true));
    els.clear.addEventListener("click", () => this.fill(false));
    els.dropOne.addEventListener("click", () => {
      const e = d.engine();
      if (!e) return;
      this.drop(Math.random() * e.n, Math.random() * e.n);
    });
    const canRecord = typeof MediaRecorder !== "undefined" && typeof d.world.captureStream === "function" && !!this.mime();
    els.record.hidden = !canRecord;
    els.record.addEventListener("click", () => (this.recorder ? this.stopRecording() : this.startRecording()));
    this.wire();
  }

  /** While a clip records, the stage redraws every frame, so a paused world still gives a steady video. */
  get recording(): boolean {
    return this.recorder?.state === "recording";
  }

  private say(text: string): void {
    this.els.msg.textContent = text;
  }

  private pick(h: Hand): void {
    this.hand = h;
    this.d.world.dataset.hand = h;
    if (h !== "watch") this.d.wholeWorld();
    this.say(
      h === "paint" ? "Drag on the world to paint random cells. Some patches grow into creatures."
      : h === "erase" ? "Drag on the world to wipe cells away."
      : h === "drop" ? `Click or tap the world to drop another ${this.d.name()} there.`
      : "",
    );
  }

  private cell(e: PointerEvent): [number, number] | null {
    const eng = this.d.engine();
    if (!eng) return null;
    const b = this.d.world.getBoundingClientRect();
    return pointerToCell(e.clientX - b.left, e.clientY - b.top, b.width, b.height, this.d.view(), eng.n);
  }

  private brushR(): number {
    return Math.max(3, this.d.radius() * Number(this.els.brush.value));
  }

  private wire(): void {
    const w = this.d.world;
    let last: [number, number] | null = null;
    w.addEventListener("pointerdown", (e) => {
      if (this.hand === "watch" || (e.pointerType === "mouse" && e.button !== 0)) return;
      const c = this.cell(e);
      if (!c) return;
      e.preventDefault();
      if (this.hand === "drop") {
        this.drop(...c);
        return;
      }
      w.setPointerCapture(e.pointerId);
      last = c;
      this.paintAt(c);
    });
    w.addEventListener("pointermove", (e) => {
      if (!last || (this.hand !== "paint" && this.hand !== "erase")) return;
      const c = this.cell(e);
      if (!c) return;
      // fill the gap between pointer events so a fast stroke stays a line (on the torus, the short way round)
      const n = this.d.engine()!.n, r = this.brushR();
      let dx = c[0] - last[0], dy = c[1] - last[1];
      if (Math.abs(dx) > n / 2) dx -= Math.sign(dx) * n;
      if (Math.abs(dy) > n / 2) dy -= Math.sign(dy) * n;
      const steps = Math.min(32, Math.ceil(Math.hypot(dx, dy) / (r / 2)));
      for (let k = 1; k <= steps; k++) this.paintAt([last[0] + (dx * k) / steps, last[1] + (dy * k) / steps], false);
      this.d.changed(false);
      last = c;
    });
    const end = () => {
      if (last) this.d.changed(true);
      if (last) this.say(this.hand === "paint" ? "Painted. Press Play if the world is paused." : "Wiped.");
      last = null;
    };
    w.addEventListener("pointerup", end);
    w.addEventListener("pointercancel", end);
  }

  private paintAt(c: [number, number], redraw = true): void {
    const eng = this.d.engine();
    if (!eng) return;
    eng.brush(c[0], c[1], this.brushR(), this.hand === "erase" ? -1 : 1);
    if (redraw) this.d.changed(false);
  }

  /** Drops a copy of the creature, turned a random quarter turn, centred on a cell. */
  drop(x: number, y: number): void {
    const eng = this.d.engine();
    if (!eng) return;
    eng.write(stamp(eng.read(), eng.n, rotate(this.d.pattern(), Math.floor(Math.random() * 4)), x, y));
    this.d.changed(true);
    this.say(`Dropped another ${this.d.name()}.`);
  }

  /** A random soup (true) or an empty dish (false), keeping the rule. */
  private fill(random: boolean): void {
    const eng = this.d.engine();
    if (!eng) return;
    this.d.wholeWorld();
    eng.write(random ? soup(eng.n, this.d.radius(), (Math.random() * 2 ** 32) >>> 0) : new Float32Array(eng.n * eng.n));
    this.d.changed(true);
    this.say(random ? "Random soup. Watch which patches turn into creatures; most fade away." : "Cleared. Paint, drop a creature, or press Reset.");
  }

  private mime(): string {
    for (const m of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"]) if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
    return "";
  }

  private startRecording(): void {
    const mime = this.mime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(this.d.world.captureStream(30), { mimeType: mime, videoBitsPerSecond: 4_000_000 });
    } catch {
      this.say("This browser can't record the world.");
      return;
    }
    const chunks: Blob[] = [];
    rec.addEventListener("dataavailable", (e) => e.data.size && chunks.push(e.data));
    rec.addEventListener("stop", () => {
      this.recorder = null;
      clearTimeout(this.stopTimer);
      this.els.record.textContent = "Record a clip";
      this.els.record.removeAttribute("aria-pressed");
      if (!chunks.length) { this.say("Nothing was recorded."); return; }
      const blob = new Blob(chunks, { type: mime.split(";")[0] });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `lenia-${this.d.name().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "world"}.${mime.includes("mp4") ? "mp4" : "webm"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      this.say(`Saved ${a.download} (${Math.max(1, Math.round(blob.size / 1024))} KB).`);
    });
    rec.start(500);
    this.recorder = rec;
    this.els.record.textContent = "Stop recording";
    this.els.record.setAttribute("aria-pressed", "true");
    this.say("Recording up to 10 seconds of the world.");
    this.stopTimer = window.setTimeout(() => this.stopRecording(), RECORD_MS);
  }

  private stopRecording(): void {
    if (this.recorder?.state === "recording") this.recorder.stop();
  }
}
