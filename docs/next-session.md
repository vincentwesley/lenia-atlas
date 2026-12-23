> Update at the end of any session that changed state. Keep it lean.

## Status
- Status: In review
- Updated: 2026-12-23
- This session: second draft into the Hands draft's branch: inside view ("Show": the neighbourhood U or where cells grow and shrink, computed on the GPU by the same code as the step) with a "How one step works" explainer, a Full screen button (Space plays and pauses there), and a fix so a clip keeps recording when the world scrolls out of view. 40 unit, 64 e2e (desktop + 375 px, axe clean). JS 129.1 of 130 KB.
- Next step: Vin looks at the Hands draft (#25) and this one, merges this one into #25's branch, then #25 (it auto-merges after CI once marked ready).
- Waiting on Vin: merge this draft, then #25, and #24 (Safari slider fix); close the stale Dependabot PRs.

## Deploy: connect Cloudflare Pages (Vin, once, after merging PR #9)
1. Cloudflare dashboard > **Workers & Pages** > **Create** > **Pages** tab > **Import an existing Git repository**.
2. Pick the GitHub account `vincentwesley` and the repo `lenia-atlas` (grant the Cloudflare app access to it if asked). **Begin setup**.
3. Project name `lenia-atlas`, production branch `main`.
4. Framework preset **None**. Build command `npm ci --ignore-scripts && npm run build`. Build output directory `dist`. Root directory blank.
5. **Environment variables** (Production and Preview): `NODE_VERSION` = `24`, `SKIP_DEPENDENCY_INSTALL` = `1` (so Pages doesn't run its own install with scripts on; the build command installs with `--ignore-scripts`).
6. **Save and Deploy**. No secrets are needed. `public/_headers` is copied to `dist/_headers` and Pages applies it, so the strict CSP comes along with no extra setting.
7. Open `https://lenia-atlas.pages.dev`: Orbium should be moving. Send the URL to the builder so it can tick Done when and add the link to the README.

Alternative (what `wrangler.jsonc` is set up for): **Create** > **Workers** > **Import a repository**, same repo, build command `npm ci --ignore-scripts && npm run build`, deploy command `npx wrangler deploy`, `NODE_VERSION` = `24`. Use one or the other, not both.

## Before anything
1. Read this file, `CLAUDE.md` and `docs/PLAN.md`.
2. `npm ci --ignore-scripts`, then the checks below.

## How to work here
- Branch `claude/...`, PR into `main`. Identity: `vincentwesley` noreply.
- Checks: `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e`
- Shader changes: the GLSL lives in `src/lenia/gpu.ts`; keep it identical in effect to `src/lenia/cpu.ts`.

## Current state
- Upgrade branch `claude/project-thread-n94shg` (draft PR into PR #9's branch): `src/lenia/camera.ts`, `mutate.ts`, `seed.ts`, `src/ui/preview.ts`, `lab.ts`, `specimens.ts`, `thumbs.ts`. Mutate thresholds were calibrated with the CPU reference (`tests/mutate.test.ts`).
- Everything in the Done when line is built except the public URL (needs Cloudflare, Vin's step).
- PR #9 merges `main` (Safety rules in CLAUDE.md, patched lockfile) and fixes a share-link e2e failure; the removed starter folders' lockfile updates were dropped with the folders.
- GPU shaders were checked against a NumPy version of `LeniaND.py` under Mesa (max error about 1e-5 after 100 steps for 8 species). No local browser was available in the cloud session, so the UI itself was first exercised by CI's Playwright run.

## Known gaps
0. The upgrade (previews, follow camera, Mutate, specimens) was checked with unit tests, typecheck, lint, build and budgets only; its e2e tests first run in CI. JS bundle is 118.4 of 120 KB: little room left.
1. After deploy: tick the Done when line (public URL) and mark the inbox row Done.
2. Demo GIF shows the simulation, not the UI; a screen capture of the live site could replace it later.
3. 2026-12-15: main got the @Vinnql_ X link in the starter folders (#17), which made PR #9 conflict (modify/delete). Branch `claude/project-thread-tr22td` merges main into #9 (starters stay removed, root credits take @Vinnql_); the same X link fix is on the upgrade branch so the two merge cleanly.
