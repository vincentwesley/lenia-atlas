export type Rgb = [number, number, number];

/** Reads a CSS colour variable (hex) from :root as 0..1 RGB. */
export function cssRgb(name: string, root: HTMLElement = document.documentElement): Rgb {
  const hex = getComputedStyle(root).getPropertyValue(name).trim();
  return hexToRgb(hex);
}

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [0, 0, 0];
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** World palette: background, lavender, mint accent, bright core. Follows the active theme. */
export function worldPalette(): [Rgb, Rgb, Rgb, Rgb] {
  return [cssRgb("--bg"), cssRgb("--fx-3"), cssRgb("--accent"), cssRgb("--firefly-core")];
}

/** Sizes a canvas backing store to its CSS box times the device pixel ratio (capped). Returns true if it changed. */
export function fitCanvas(c: HTMLCanvasElement, max = 1024): boolean {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.min(max, Math.round(c.clientWidth * dpr)));
  const h = Math.max(1, Math.min(max, Math.round(c.clientHeight * dpr)));
  if (c.width === w && c.height === h) return false;
  c.width = w;
  c.height = h;
  return true;
}
