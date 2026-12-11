// Builds the species catalogue from Bert Chan's Lenia data (MIT, see THIRD_PARTY_NOTICES.md).
// Usage: node scripts/build-species.mjs <path to Chakazul/Lenia Python/animals.json>
// Writes public/lenia/species.json (all species, fetched by the atlas) and src/lenia/featured.json (bundled gallery).
import { readFileSync, writeFileSync } from "node:fs";

const src = process.argv[2];
if (!src) {
  console.error("usage: node scripts/build-species.mjs <animals.json>");
  process.exit(1);
}

// Gallery: code + name pick one exact entry (codes repeat in the upstream file).
const FEATURED = [
  ["O2u", "Orbium unicaudatus"],
  ["O2b", "Orbium bicaudatus"],
  ["OG2g", "Gyrorbium gyrans"],
  ["S1s", "Scutium solidus"],
  ["P4al", "Paraptera arcus labens"],
  ["H3s", "Helicium solidus"],
  ["K4s", "Kronium solidus"],
  ["3GH2n", "Hydrogeminium natans"],
];

const ORDERS = ["Orbiformes", "Scutiformes", "Echiniformes", "Kroniformes", "Radiiformes"];

const raw = JSON.parse(readFileSync(src, "utf8"));
const heads = {};
const species = [];
for (const e of raw) {
  if (e.code.startsWith(">")) {
    const level = Number(e.code[1]);
    heads[level] = e.name.replace(/^(class|order|family|subfamily): /, "");
    for (const k of Object.keys(heads)) if (Number(k) > level) delete heads[k];
    continue;
  }
  if (!e.params || !e.cells) continue;
  const order = heads[2] ?? "";
  const group = ORDERS.find((o) => order.includes(o)) ?? "Other";
  const p = e.params;
  species.push({
    id: species.length,
    code: e.code,
    name: e.name,
    family: heads[3] ?? heads[1] ?? "",
    group,
    params: { R: p.R, T: p.T, b: String(p.b), m: p.m, s: p.s, kn: p.kn, gn: p.gn },
    cells: e.cells,
  });
}

const featured = FEATURED.map(([code, name]) => {
  const hit = species.find((s) => s.code === code && s.name === name);
  if (!hit) throw new Error(`featured species missing: ${code} ${name}`);
  return hit;
});

writeFileSync(new URL("../public/lenia/species.json", import.meta.url), JSON.stringify(species));
writeFileSync(new URL("../src/lenia/featured.json", import.meta.url), JSON.stringify(featured, null, 1) + "\n");
console.log(`${species.length} species, ${featured.length} featured`);
