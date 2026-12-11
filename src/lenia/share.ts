import { formatB, parseB, sanitize } from "./params.ts";
import type { Params } from "./types.ts";

export interface ShareState {
  /** Species id in the catalogue (public/lenia/species.json). */
  id: number;
  params: Params;
}

const round = (v: number, d: number) => String(Math.round(v * 10 ** d) / 10 ** d);

/** Encodes the species and its (possibly edited) rule as a URL hash, e.g. #id=0&R=13&T=10&b=1&m=0.15&s=0.015&kn=1&gn=1. */
export function encodeShare(st: ShareState): string {
  const p = st.params;
  const q = new URLSearchParams({
    id: String(st.id),
    R: String(p.R),
    T: String(p.T),
    b: formatB(p.b),
    m: round(p.m, 4),
    s: round(p.s, 5),
    kn: String(p.kn),
    gn: String(p.gn),
  });
  return "#" + q.toString();
}

export interface DecodedShare {
  id: number;
  overrides: Partial<Params>;
}

/** Reads a share hash into a species id and the rule fields it sets. Returns null without a valid id. */
export function decodeShare(hash: string): DecodedShare | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const id = Number(q.get("id"));
  if (!q.has("id") || !Number.isInteger(id) || id < 0) return null;
  const overrides: Partial<Params> = {};
  for (const k of ["R", "T", "m", "s", "kn", "gn"] as const) {
    const v = Number(q.get(k));
    if (q.has(k) && q.get(k) !== "" && Number.isFinite(v)) overrides[k] = v;
  }
  if (q.has("b")) overrides.b = parseB(q.get("b")!);
  return { id, overrides };
}

/** Species parameters with a link's overrides applied, clamped to the allowed ranges. */
export function withOverrides(base: Params, overrides: Partial<Params>): Params {
  return sanitize({ ...base, ...overrides });
}
