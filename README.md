# Lenia Atlas

Bert Chan's [Lenia](https://github.com/Chakazul/Lenia), a continuous cellular automaton, running on your GPU in the browser. Start with the classic Orbium, bend its rule with kernel and growth sliders, share exactly what you see by link, and explore all 548 catalogued species on a clickable parameter map.

![Four Lenia species: Orbium, Gyrorbium, Kronium and Hydrogeminium](docs/demo.gif)

The GIF is rendered by the project's reference simulation (`npm run demo-gif`) with the same rule the app runs on the GPU.

## Features
- **GPU simulation:** WebGL2 fragment shaders step the world (direct kernel convolution on a torus, R32F state). Checked against a NumPy FFT implementation of Bert Chan's `LeniaND.py` to about 1e-5 over 100 steps.
- **Gallery:** Orbium unicaudatus, Orbium bicaudatus, Gyrorbium gyrans, Scutium solidus, Paraptera arcus labens, Helicium solidus, Kronium solidus and Hydrogeminium natans.
- **Kernel controls:** radius R, kernel core (polynomial, exponential, step, staircase) and up to four ring peaks, with a live kernel profile.
- **Growth controls:** centre &mu;, width &sigma;, time steps T and growth function (polynomial, gaussian, step), with a live growth curve.
- **Share by link:** the URL hash holds the species and rule, for example `#id=0&R=13&T=10&b=1&m=0.15&s=0.015&kn=1&gn=1`. "Copy share link" copies it.
- **Parameter map:** every species by &mu; and &sigma; (log scales), coloured by order. Click a dot to load it, or empty space to try those values on the current creature. Keyboard: arrows move the cross, Enter loads the nearest species.
- Species with a radius above 18 are zoomed down to 18 (nearest neighbour, as `LeniaND.py` does) to keep the GPU cost bounded.

Needs a browser with WebGL2 and `EXT_color_buffer_float` (current Chrome, Edge, Firefox and Safari on most GPUs).

## Develop

```bash
npm ci --ignore-scripts
npm run dev                # local dev server
npm run check              # typecheck + lint + unit tests
npm run build              # dist/
npm run test:e2e           # Playwright + axe (first run: npx playwright install chromium)
npm run demo-gif           # re-render docs/demo.gif
npm run build:species -- path/to/animals.json   # regenerate species data from Chakazul/Lenia
```

## Deploy
Static site: `npm run build` outputs `dist/`. Connect the repo to Cloudflare with its Git integration (build command `npm run build`, output `dist`); `wrangler.jsonc` is set up for Workers static assets. There is no deploy workflow in GitHub Actions. `public/_headers` ships a strict CSP (same-origin only, no inline scripts).

## Secrets and network
None. The app calls no third-party hosts and uses no analytics. It fetches one same-origin file (`/lenia/species.json`) and stores only the theme and logo choice in `localStorage`. Fonts are self-hosted.

## Credits
Lenia, its rules and all species data are by Bert Wang-Chak Chan ([Chakazul/Lenia](https://github.com/Chakazul/Lenia), MIT; paper: [Lenia: Biology of Artificial Life](https://arxiv.org/abs/1812.05433), Complex Systems 28(3), 2019). Lenia Atlas is an independent fan project and is not affiliated with or endorsed by Bert Chan. See `THIRD_PARTY_NOTICES.md`.

Designed and built by Vin, Vin's Atelier (https://vwesley.dev). Logo by @portus_workstation / @wason25_pz (Instagram); the logo and the credits card art are all rights reserved (see `NOTICE.md`), not covered by the MIT licence.

## Licence
MIT (`LICENSE`), except the items listed in `NOTICE.md`. Provided as is, no warranty.
