# Third-party notices

## Lenia (rules and species data)
- **What:** the Lenia rule (kernel cores, growth functions, RLE cell format, nearest-neighbour zoom) as defined in `Python/LeniaND.py`, and every species in `public/lenia/species.json` and `src/lenia/featured.json` (names, codes, parameters, cells), converted from `Python/animals.json`.
- **Author:** Bert Wang-Chak Chan
- **Source:** https://github.com/Chakazul/Lenia (master branch, fetched 2026-12-11)
- **Paper:** Bert Wang-Chak Chan, "Lenia: Biology of Artificial Life", Complex Systems 28(3), 2019, https://arxiv.org/abs/1812.05433
- **Licence:** MIT, full text:

```
MIT License

Copyright (c) 2018 Bert Chan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The JavaScript/GLSL code here is a new implementation of that rule; no upstream code is copied verbatim. `docs/demo.gif` is rendered by this project's own reference simulation from that data.

## Fonts (`src/fonts/`)
SIL Open Font License 1.1, full text in `src/fonts/OFL.txt`:
- Space Grotesk
- Inter
- Silkscreen
- JetBrains Mono

## npm dependencies
Development dependencies, pinned by `package-lock.json` (mostly MIT, Apache-2.0, ISC, BSD): vite, typescript, vitest, eslint, @eslint/js, typescript-eslint, @types/node, @playwright/test, @axe-core/playwright (MPL-2.0), knip.

Bundled into the shipped app: `motion` (motion.dev), MIT, Copyright (c) 2018 Framer B.V.

## Vendored Claude skills (`.claude/`)
Copied from `vincentwesley/vin-claude` (MIT) so cloud sessions can use them. Reference material under `.claude/skills/design-review/references/` and `.claude/skills/ship-batch/references/` keeps its upstream licence text next to it; repos and pinned SHAs are in `.claude/SOURCES.md`.
- `design-review/references/redesign-existing-projects`: Copyright (c) 2026 Leonxlnx, MIT (Leonxlnx/taste-skill).
- `design-review/references/ui-ux-pro-max`: Copyright (c) 2024 Next Level Builder, MIT (nextlevelbuilder/ui-ux-pro-max-skill).
- `design-review/references/web-design-guidelines`: Copyright (c) 2025 Vercel Labs, MIT (vercel-labs/web-interface-guidelines).
- `ship-batch/references/`: Copyright (c) 2025 Addy Osmani, MIT (addyosmani/agent-skills).
- `visual-check` uses `@playwright/test` (Apache-2.0) and `@axe-core/playwright` (MPL-2.0) from the project at run time; not bundled.
