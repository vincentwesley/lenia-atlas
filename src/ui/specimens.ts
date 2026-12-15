import { pattern } from "../lenia/seed";
import type { Species } from "../lenia/types";
import type { Rgb } from "./palette";
import { paintGrid } from "./thumbs";

/** Tiles shown per "Show more". */
const PAGE = 48;

interface Els {
  list: HTMLUListElement;
  count: HTMLElement;
  more: HTMLButtonElement;
}

/** The specimen plates: one tile per species in the current filter, each showing its catalogued pattern. */
export class Specimens {
  private shown = PAGE;
  private items: Species[] = [];
  private total = 0;
  private currentId = -1;
  private painted = new Map<HTMLCanvasElement, Species>();
  private observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const c = e.target as HTMLCanvasElement;
        const sp = this.tiles.get(c);
        if (sp) this.paint(c, sp);
        this.observer.unobserve(c);
      }
    },
    { rootMargin: "200px" },
  );
  private tiles = new Map<HTMLCanvasElement, Species>();

  constructor(
    private els: Els,
    private palette: () => [Rgb, Rgb, Rgb, Rgb],
    pick: (sp: Species) => void,
  ) {
    els.more.addEventListener("click", () => {
      this.shown += PAGE;
      this.render();
      // Keep keyboard users where they were: on the first new tile.
      els.list.querySelectorAll<HTMLButtonElement>("button")[this.shown - PAGE]?.focus();
    });
    els.list.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
      const sp = btn && this.items.find((s) => s.id === Number(btn.dataset.id));
      if (sp) pick(sp);
    });
  }

  /** New filter result: back to the first page. */
  set(items: Species[], total: number): void {
    this.items = items;
    this.total = total;
    this.shown = PAGE;
    this.render();
  }

  /** Marks the loaded species. */
  mark(id: number): void {
    this.currentId = id;
    this.els.list.querySelectorAll<HTMLButtonElement>("button[data-id]").forEach((b) => {
      if (Number(b.dataset.id) === id) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
  }

  private render(): void {
    const list = this.items.slice(0, this.shown);
    for (const c of this.tiles.keys()) this.observer.unobserve(c);
    this.tiles.clear();
    this.painted.clear();
    this.els.list.replaceChildren(...list.map((sp) => this.tile(sp)));
    const n = this.items.length;
    this.els.count.textContent =
      n === this.total ? `${n} species.` : n ? `${n} of ${this.total} species match.` : "No species match. Clear the search or show more orders.";
    this.els.more.hidden = this.shown >= n;
    this.els.more.textContent = `Show more (${Math.max(0, n - this.shown)} left)`;
    this.mark(this.currentId);
  }

  private tile(sp: Species): HTMLLIElement {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "specimen";
    b.dataset.id = String(sp.id);
    const c = document.createElement("canvas");
    c.width = c.height = 112;
    c.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "specimen__name";
    name.textContent = sp.name;
    const code = document.createElement("span");
    code.className = "specimen__code mono";
    code.textContent = sp.code;
    b.append(c, name, code);
    li.append(b);
    this.tiles.set(c, sp);
    this.observer.observe(c);
    return li;
  }

  private paint(c: HTMLCanvasElement, sp: Species): void {
    paintGrid(c, pattern(sp), this.palette());
    this.painted.set(c, sp);
  }

  /** Repaints visible plates after a theme change. */
  redraw(): void {
    for (const [c, sp] of this.painted) paintGrid(c, pattern(sp), this.palette());
  }
}
