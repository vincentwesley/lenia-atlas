import { growth, kernelShell } from "../lenia/params";
import type { Params } from "../lenia/types";
import { css, fitCanvas } from "./palette";

function frame(c: HTMLCanvasElement) {
  fitCanvas(c, 800);
  const g = c.getContext("2d")!;
  const { width: w, height: h } = c;
  g.clearRect(0, 0, w, h);
  const pad = Math.round(6 * (window.devicePixelRatio || 1));
  return { g, w, h, pad };
}

function line(c: HTMLCanvasElement, f: (x: number) => number, lo: number, hi: number, zero?: number) {
  const { g, w, h, pad } = frame(c);
  const sx = (x: number) => pad + x * (w - 2 * pad);
  const sy = (y: number) => h - pad - ((y - lo) / (hi - lo)) * (h - 2 * pad);
  g.strokeStyle = css("--border-soft");
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(sx(0), sy(zero ?? lo));
  g.lineTo(sx(1), sy(zero ?? lo));
  g.stroke();
  g.strokeStyle = css("--accent");
  g.lineWidth = Math.max(1.5, (window.devicePixelRatio || 1) * 1.5);
  g.beginPath();
  const steps = 200;
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const y = f(x);
    if (i === 0) g.moveTo(sx(x), sy(y));
    else g.lineTo(sx(x), sy(y));
  }
  g.stroke();
}

/** Kernel shell profile K(r) for r in [0, 1]. */
export function drawKernel(c: HTMLCanvasElement, p: Params): void {
  line(c, (r) => kernelShell(r, p.b, p.kn), 0, 1);
  c.setAttribute("aria-label", `Kernel profile: ${p.b.length} ring${p.b.length > 1 ? "s" : ""}, radius ${p.R}`);
}

/** Growth G(u) over potential u in [0, umax], range [-1, 1]. */
export function drawGrowth(c: HTMLCanvasElement, p: Params): void {
  const umax = Math.min(1, Math.max(0.05, p.m * 2 + p.s * 4));
  line(c, (x) => growth(x * umax, p), -1, 1, 0);
  c.setAttribute("aria-label", `Growth function peaking at mu ${p.m}, width sigma ${p.s}`);
}
