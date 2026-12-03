# Stage 2 · Miss messages — evidence
Verified 2026-12-03 on 6a0f273, plus uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| A miss whose project or workspace root has a rejected Playwright link names the link, its real target and why: a target outside both `node_modules` folders (a global store), a linked `node_modules`, an entry outside its package (proof: test) | pass | [capture-check.txt](capture-check.txt): tests 31–33 `miss: …`; real runs [cli-miss-rejected-links.txt](cli-miss-rejected-links.txt) |
| Run at a workspace root with no Playwright of its own, where members matched by `apps/*` and a plain `tools` pattern have one: the exit-3 message lists them and suggests `--project apps/web`; `**` and `!` patterns are skipped; no member's Playwright is loaded or chosen (proof: test) | pass | [capture-check.txt](capture-check.txt): tests 35–38; real runs (`where` from root and from another cwd, `shot`, no member stub loaded) [cli-miss-members.txt](cli-miss-members.txt) |
| With Yarn Plug'n'Play (`.pnp.cjs` or `.pnp.loader.mjs` in the project or workspace root), the miss says Plug'n'Play isn't supported and to use `nodeLinker: node-modules` or the JBIT cache (proof: test) | pass | [capture-check.txt](capture-check.txt): test 39; real run [cli-miss-pnp.txt](cli-miss-pnp.txt) |
| The verify skill says the workspace root's `node_modules` counts (bounded by the git top level) and what a miss reports; the docs check is green (proof: test) | pass | [skill-text.txt](skill-text.txt), [docs-check.txt](docs-check.txt) 58/58 |
| The host packages are rebuilt and match the plugin; the suite, docs check, host tests, capture checks against a scratchpad cache (no skips), parity and validate are green (proof: test) | pass | [host-build-check.txt](host-build-check.txt), [plugin-test.txt](plugin-test.txt) 584/584, [docs-check.txt](docs-check.txt) 58/58, [host-tests.txt](host-tests.txt) 178/178, [capture-check.txt](capture-check.txt) 55/55 0 skipped, [parity.txt](parity.txt) 35/35, [validate.txt](validate.txt) |

Project checks: plugin suite 584/584 · docs 58/58 · host tests 178/178 · capture 55/55 (0 skipped) · parity 35/35 · validate pass · host build --check pass ×3, capture.mjs identical ×3
Audit: none applicable (no root package.json; capture.mjs has no shipped dependencies)
