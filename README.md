# Lenia Atlas

Bert Chan's [Lenia](https://github.com/Chakazul/Lenia), a continuous cellular automaton, running on your GPU in the browser. Explore all 548 catalogued species on a live map, watch any of them up close with a camera that follows the creature, bend its rule with kernel and growth sliders, let Mutate search the neighbourhood of a rule for new creatures that survive, paint, drop and record creatures with Hands, and look inside the rule at what each cell sees and how it is changing. Every view is a share link.

![Four Lenia species: Orbium, Gyrorbium, Kronium and Hydrogeminium](docs/demo.gif)

The GIF is rendered by the project's reference simulation (`npm run demo-gif`) with the same rule the app runs on the GPU.

| The atlas and the follow camera | Mutate |
|---|---|
| ![The atlas of species beside Orbium unicaudatus, dark theme](docs/screenshots/desktop-dark.png) | ![Mutate after eight nudges of Orbium: four survivors](docs/screenshots/mutate.png) |
| **Specimens** | **Light theme and phone** |
| ![The specimen wall](docs/screenshots/specimens.png) | ![Light theme](docs/screenshots/desktop-light.png) |
| **Hands: a random soup, Paint picked** | **Inside view: cells, neighbourhood U, growth** |
| ![The stage after a random soup, with the Hands tools](docs/screenshots/hands.png) | ![Orbium three ways: its cells, its neighbourhood U and where it grows (mint) or shrinks (peach)](docs/screenshots/inside.png) |

<img src="docs/screenshots/phone-dark.png" alt="Phone layout at 375 px" width="300">

## Features
- **GPU simulation:** WebGL2 fragment shaders step the world (direct kernel convolution on a torus, R32F state). Checked against a NumPy FFT implementation of Bert Chan's `LeniaND.py` to about 1e-5 over 100 steps.
- **Gallery:** Orbium unicaudatus, Orbium bicaudatus, Gyrorbium gyrans, Scutium solidus, Paraptera arcus labens, Helicium solidus, Kronium solidus and Hydrogeminium natans.
- **Kernel controls:** radius R, kernel core (polynomial, exponential, step, staircase) and up to four ring peaks, with a live kernel profile.
- **Growth controls:** centre &mu;, width &sigma;, time steps T and growth function (polynomial, gaussian, step), with a live growth curve.
- **Share by link:** the URL hash holds the species and rule, for example `#id=0&R=13&T=10&b=1&m=0.15&s=0.015&kn=1&gn=1`. "Copy share link" copies it.
- **Atlas of species:** every species by &mu; and &sigma; (log scales), coloured by order. Point at a dot to watch it run live in a small preview, click to load it, or click empty space to try those values on the current creature. Filter by order with the legend buttons or by name, code or family with the search box (Enter loads the best match). Keyboard: arrows move the cursor and preview the nearest species, Enter loads it, T tries the cursor's values.
- **Follow camera:** the world view zooms to the creature and keeps it centred as it moves across the torus ("Whole world" shows everything).
- **Mutate:** nudges the current rule eight ways (small, medium or large), runs each nudge on its own hidden GPU world for 20 units of time, and keeps the ones that survive. Each survivor gets a thumbnail, its outcome (glides, circles or stays put), the rule change, Load and Copy link. Mutants are new rules found by Lenia Atlas, not catalogue species; the same seed and strength always give the same mutants.
- **Hands:** play with the world directly. Paint soft random cells (some patches grow into creatures), erase them, drop more copies of the creature (click, or "Drop one more" from the keyboard; each lands turned a random quarter turn), start from a random soup or an empty dish, and record a clip of up to 10 seconds as a WebM (MP4 on Safari) video, made in the browser. Painting leaves the rule alone, so share links stay as they are.
- **Inside view:** "Show" draws what the rule sees instead of the cells. Neighbourhood (U) is each cell's kernel-weighted sum of the cells around it, with &mu; in the middle of the palette; Growth shows how fast each cell is changing right now, mint where it grows and peach where it shrinks. Both are computed on the GPU by the same code as the step, change live with the sliders even while paused, and come with a three-line "How one step works" explainer whose buttons switch the view.
- **Specimens:** a wall of still pictures of every species that matches the filter, painted from the catalogue patterns; click one to load it.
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
None. The app calls no third-party hosts and uses no analytics. It fetches one same-origin file (`/lenia/species.json`) and stores only the theme and logo choice in `localStorage`. Mutate runs entirely in your browser. Fonts are self-hosted.

## Credits
Lenia, its rules and all species data are by Bert Wang-Chak Chan ([Chakazul/Lenia](https://github.com/Chakazul/Lenia), MIT; paper: [Lenia: Biology of Artificial Life](https://arxiv.org/abs/1812.05433), Complex Systems 28(3), 2019). Lenia Atlas is an independent fan project and is not affiliated with or endorsed by Bert Chan. See `THIRD_PARTY_NOTICES.md`.

Designed and built by Vin, Vin's Atelier (https://vwesley.dev). Logo by @portus_workstation / @wason25_pz (Instagram); the logo and the credits card art are all rights reserved (see `NOTICE.md`), not covered by the MIT licence.

## Licence
MIT (`LICENSE`), except the items listed in `NOTICE.md`. Provided as is, no warranty.
