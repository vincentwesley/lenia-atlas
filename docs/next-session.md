> Update at the end of any session that changed state. Keep it lean.

## Status
- Status: In review
- Updated: 2026-12-11
- This session: First run (vite-ts at root); GPU Lenia with gallery of 8 species, kernel and growth controls, share links, clickable parameter map of all 548 species, README, demo GIF, tests.
- Next step: Vin reviews and merges the draft PR, then connects the repo to Cloudflare (Git integration) for the public URL.
- Waiting on Vin: review and merge the PR; connect Cloudflare and share the URL; close the 8 stale Dependabot PRs for the removed starter folders.

## Before anything
1. Read this file, `CLAUDE.md` and `docs/PLAN.md`.
2. `npm ci --ignore-scripts`, then the checks below.

## How to work here
- Branch `claude/...`, PR into `main`. Identity: `vincentwesley` noreply.
- Checks: `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e`
- Shader changes: the GLSL lives in `src/lenia/gpu.ts`; keep it identical in effect to `src/lenia/cpu.ts`.

## Current state
- Everything in the Done when line is built except the public URL (needs Cloudflare, Vin's step).
- CI on PR #9: all e2e and axe checks pass except one (changing Kernel core didn't update the link on desktop). The fix is commit `Throttle share-link writes only while a slider drags`; confirm CI is green after it is pushed.
- GPU shaders were checked against a NumPy version of `LeniaND.py` under Mesa (max error about 1e-5 after 100 steps for 8 species). No local browser was available in the cloud session, so the UI itself was first exercised by CI's Playwright run.

## Known gaps
1. After deploy: tick the Done when line (public URL) and mark the inbox row Done.
2. Demo GIF shows the simulation, not the UI; a screen capture of the live site could replace it later.
