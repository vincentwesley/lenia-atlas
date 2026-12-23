import type { Show } from "../lenia/gpu";

export const SHOWS: readonly Show[] = ["cells", "potential", "growth"];

export const isShow = (v: string): v is Show => (SHOWS as readonly string[]).includes(v);

/** One line under the world saying how to read the current view; null for plain cells. */
export function showNote(show: Show, m: number): { text: string; keys?: { up: string; down: string } } | null {
  if (show === "potential") {
    return {
      text: `Each cell's neighbourhood U, the kernel-weighted sum of the cells around it. The middle colour is U = μ (${m}), where cells grow fastest; brighter is more crowded, darker is emptier.`,
    };
  }
  if (show === "growth") {
    return {
      text: "How fast each cell is changing right now. Cells that stay put, full or empty, show the background.",
      keys: { up: "growing", down: "shrinking" },
    };
  }
  return null;
}
