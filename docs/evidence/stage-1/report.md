# Stage 1 · Fix before and after — evidence
Verified 2026-12-17 on 1b5ead5, no uncommitted changes, by a fresh verifier (written by the main session from its handback, which the harness kept from writing `report.md`). The stage's change is `git diff 06e431f 1b5ead5` (12 files); `06e431f` is the video-drop commit as amended (the brief named its first version, `c7b56e1`, which had briefly carried the untracked `plugins/jbit/evals-ablation/`).

| Check | Result | Evidence |
|---|---|---|
| `jbit:fix`: for a change that shows in the product, before editing it captures the screen as it is into `<scratchpad>/fix-<slug>/before/`, after the change into `…/after/` under the same names, runs `compare`, Reads both sets and puts both paths in the reply (proof: test, docs check) | pass | Skill text §3 and §5 say each part, in order. Docs check `fix takes before and after shots with the same capture script, compares them, Reads both and names both folders` passes ([docs-checks.txt](docs-checks.txt)) and fails on each of 10 single mutations of the fix text on a scratch copy, each restored ([docs-mutations.txt](docs-mutations.txt)). Hand run of the skill's steps on a tiny page: before shot, change, after shot, `compare` exit 1 with 4 of 4 changed, all 8 images Read ([fix-demo-run.txt](fix-demo-run.txt)); shots below |
| Every skill stays within its word cap, and no skill mentions recording video (proof: test) | pass | Word-cap tests pass; only fix grew, by 47 words, and it has no cap; `capture.mjs` has no `record` or video code ([word-caps.txt](word-caps.txt)). Grep of all four plugins' skills ([video-grep.txt](video-grep.txt)): the only "video" hits are older evidence-handling lines (the `.gitignore` block, "Playwright traces and videos", "videos by default stay local"); none tells Claude to record video. No test pins "no video" itself; the grep is the proof for that half |
| The host copies carry the new fix text with the script path rewritten (proof: test, host build check) | pass | All 7 pinned fix phrases are in `plugins/jbit-{codex,copilot,antigravity}/skills/fix/SKILL.md`, the capture path rewritten to `<verify skill folder>`, no `CLAUDE_PLUGIN_ROOT` left; `node hosts/build.mjs <host> --check` up to date for all three ([host-copies.txt](host-copies.txt)). Dropping the new substitution from codex's `capability.json` on a scratch copy fails the build and host tests 30–39 ([host-mutation.txt](host-mutation.txt)) |

Project checks: plugin tests 656 pass, 0 fail ([plugin-tests.txt](plugin-tests.txt)) · docs 76/76 ([docs-checks.txt](docs-checks.txt)) · report 43/43 ([report-checks.txt](report-checks.txt)) · capture 71/71, 0 skipped ([capture-checks.txt](capture-checks.txt)) · host tests 182/182 ([host-tests.txt](host-tests.txt)) · parity 51/51 ([parity.txt](parity.txt)) · validate passes ([validate.txt](validate.txt)). All equal to the Baseline.
Audit: no third-party dependencies; `npm audit` has nothing to check.

Screenshots (from the hand run, all local):
- [fix-demo/before/cart-390-light.png](fix-demo/before/cart-390-light.png) (local): phone width, light; "Cart" heading, red "Totl: 12.00" right-aligned.
- [fix-demo/after/cart-390-light.png](fix-demo/after/cart-390-light.png) (local): same screen after the fix; red "Total: 12.00" left-aligned under the heading.
- [fix-demo/before/cart-390-dark.png](fix-demo/before/cart-390-dark.png) (local): phone width, dark; "Totl: 12.00" right-aligned.
- [fix-demo/after/cart-390-dark.png](fix-demo/after/cart-390-dark.png) (local): dark, phone; "Total: 12.00" left-aligned.
- [fix-demo/before/cart-1280-light.png](fix-demo/before/cart-1280-light.png) (local): desktop, light; "Totl: 12.00" at the far right edge.
- [fix-demo/after/cart-1280-light.png](fix-demo/after/cart-1280-light.png) (local): desktop, light; "Total: 12.00" at the left under "Cart".
- [fix-demo/before/cart-1280-dark.png](fix-demo/before/cart-1280-dark.png) (local): desktop, dark; "Totl: 12.00" far right.
- [fix-demo/after/cart-1280-dark.png](fix-demo/after/cart-1280-dark.png) (local): desktop, dark; "Total: 12.00" at the left.

Console logs from the hand run: [fix-demo/before/cart-console.txt](fix-demo/before/cart-console.txt) · [fix-demo/after/cart-console.txt](fix-demo/after/cart-console.txt), no errors in either.
