# Stage 1 · Workspace lookup: verification

Verified 2026-12-03 by a fresh verifier agent that built nothing (jbit:verify), on `4c5fcaa` plus the stage's changes after review fix round 1. The main session spot-checked the counts, the `where` output and the PNGs against the files below.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | pnpm-style workspace (`apps/web/node_modules/playwright-core` linked into `<root>/node_modules/.pnpm/`): `where --project apps/web` reports `playwright: project` | pass | [capture-tests.txt](capture-tests.txt), test 13 |
| 2 | npm/Yarn-style workspace, Playwright only in `<root>/node_modules/`, `workspaces` as an array and as `{packages}`: `project` | pass | [capture-tests.txt](capture-tests.txt), tests 14 and 15 |
| 3 | Still the cache: no marker, `package.json` without `workspaces` (also `[]`, a string, `{nohoist}`, bad JSON), a marker above the git top, a store outside both `node_modules` folders, `NODE_PATH`, no `.git` above (ran, not skipped) | pass | [capture-tests.txt](capture-tests.txt), tests 17, 19, 20, 21 and 30, plus 10, 18 and 22–26 (ownership, linked `node_modules`, the `node_modules-evil` prefix, `main` via `..`) |
| 4 | A `.git` file counts as the git top, like a `.git` folder | pass | [capture-tests.txt](capture-tests.txt), test 16 |
| 5 | A real pnpm 9.15.9 workspace in the scratchpad with `playwright-core@1.65.0` in `apps/web`: `where` gives `project`, with the module under `<root>/node_modules/.pnpm/playwright-core@1.65.0/…`; `shot` of a local page wrote 4 PNGs, no console errors | pass | [pnpm-live.txt](pnpm-live.txt); `pnpm-390-dark.png` and `pnpm-1280-light.png` stay local (images are ignored) |
| 6 | Host packages rebuilt, with `capture.mjs` identical to the plugin's; suite 584/584, docs 58/58, capture checks 46/46 with 0 skipped (scratchpad cache), host tests 178/178, parity 35/35, validate passes | pass | [hosts-check.txt](hosts-check.txt), [suite.txt](suite.txt), [docs-check.txt](docs-check.txt), [capture-tests.txt](capture-tests.txt), [host-tests.txt](host-tests.txt), [parity.txt](parity.txt), [validate.txt](validate.txt) |

Audit: none applies (no repo-root `package.json`, no shipped dependencies).

First verification run: checks 1–5 passed, and check 6 failed. The host packages hadn't been rebuilt, and `hosts/antigravity/hook.test.mjs` read evidence that `4c5fcaa` had archived. Both were fixed in fix round 1, along with the review findings ([review.md](review.md)).
