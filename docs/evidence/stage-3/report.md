# Stage 3 · Core-only import: verification

Verified 2026-12-03 by a fresh verifier agent that built nothing (jbit:verify), on `0bde545` plus the stage's changes. It ran three times: after the build, after review fix round 1 (the load guard), and after fix round 2 (the install child's guard, more guard tests). The main session spot-checked counts, the host check and the guard run against the files below. This is the plan's last stage, so stage 1's live pnpm check was re-run too.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Only `@playwright/test` (pnpm-style, `.pnpm` links) or only `playwright` (hoisted, npm-style): `where` reports `playwright: project — playwright-core@<version>` from an allowed folder, and `shot` imports that file | pass | [capture-check.txt](capture-check.txt), tests 2, 3, 31 and 32; [cli-core-only.txt](cli-core-only.txt): `(via @playwright/test)` / `(via playwright)`; only `playwright-core`'s launch marker is written, never the wrappers' |
| 2 | `playwright-core` reachable only from outside the repo (above the git top, `NODE_PATH`, a store link): not loaded, the cache is used, and the miss says `playwright-core` wasn't found beside the package | pass | [capture-check.txt](capture-check.txt), test 34; [cli-outside-repo.txt](cli-outside-repo.txt) |
| 3 | The live pnpm workspace (`playwright-core@1.65.0` in `apps/web`) still reports `project`, and `shot` writes its PNGs | pass | [pnpm-live.txt](pnpm-live.txt): 4 of 4, no console errors; PNGs kept locally |
| 4 | Hosts rebuilt and matching; suite 584/584, docs 58/58, capture checks 60/60 with 0 skipped (scratchpad cache), host tests 178/178, parity 35/35, validate passes | pass | [host-build-check.txt](host-build-check.txt), [plugin-test.txt](plugin-test.txt), [docs-check.txt](docs-check.txt), [capture-check.txt](capture-check.txt), [host-tests.txt](host-tests.txt), [parity.txt](parity.txt), [validate.txt](validate.txt) |
| — | Review fix: real `playwright-core@1.65.0` with a planted `bufferutil`/`utf-8-validate` on `NODE_PATH` (the control run shows the plant runs when not guarded): 4 of 4 shots from the project and from the cache, and the plant never runs | pass | [guard-planted-bufferutil.txt](guard-planted-bufferutil.txt); the hook itself is proven by test 33 (`require`, `import()`, and the fallback with `registerHooks` removed) |
| — | Re-run of stage 1: real pnpm 9.15.9 workspace, `where` gives `project`, `shot` writes 4 PNGs | pass | [pnpm-live.txt](pnpm-live.txt) |

Audit: none applies (no shipped dependencies).

The fixes from review are in [review.md](review.md).
