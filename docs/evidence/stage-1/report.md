# Stage 1 · Recording in capture — evidence
Verified 2026-12-17 on f62044f, no uncommitted changes to code (round 3, after fix round 2, by a fresh verifier)

| Check | Result | Evidence |
|---|---|---|
| `record <url> --steps <file> --name drawer --widths 390 --themes light` on a fixture page whose drawer slides in writes `drawer-390-light.webm` (non-empty, plays with a duration over 0) and `drawer-console.txt` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 76; hand run [cli-record-drawer.txt](cli-record-drawer.txt) (56712 bytes), [drawer-390-light.webm](drawer-390-light.webm) (local), [drawer-console.txt](drawer-console.txt), [cli-record-drawer-probe.txt](cli-record-drawer-probe.txt) (duration 3.24 s) |
| It writes a still per `--frames` time to `frames/drawer-390-light-<ms>ms.png` with animations running: a frame taken mid-transition differs from both the first and the last (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 77; stills below |
| A console or page error exits 1 and is named in the console file, as for `shot` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 78; shares `shot`'s error handling |
| With a Playwright that has no ffmpeg, `record` exits with a message naming ffmpeg and the command that installs it, and leaves no partial files (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 75, 79 |
| A `--name` holding `/`, `\` or `..`, or an `--out` outside the project or scratchpad, is refused before the browser starts, as for `shot` (proof: test, fail-first) | pass | [red-record-out-refused.txt](red-record-out-refused.txt) (`existsSync(t)` removed: test 83 `expected: 2, actual: 1`, exit 1) · [green-record-out-refused.txt](green-record-out-refused.txt): revert `cmp` identical, status unchanged, 83/83; 13 guards in `checkName`, `realTarget`, `outRoots` and `checkRecordOutput`: 10 killed, 3 survive as unreachable or equivalent, checked by hand in [guard-survivor-probes.txt](guard-survivor-probes.txt); no gap · hand runs [cli-record-refused.txt](cli-record-refused.txt), including `TMPDIR` at a missing folder (exit 2, nothing created). "As for shot" isn't literal: `shot` has neither the `..` nor the `--out` root check; `record` is stricter |
| `shot`, `compare`, `install` and `where` behave as before: the 71 existing capture checks still pass (proof: test) | pass | [capture-tests.txt](capture-tests.txt) 83/83 (71 earlier, 8 from stage 1, 3 from fix round 1, 1 from fix round 2); test 71 (dialog in a popup) passed in all 16 full-suite runs this round; round 1 found it flaky before and after this stage: [flaky-dialog-popup.txt](flaky-dialog-popup.txt) |

Project checks: capture 83/83 ([capture-tests.txt](capture-tests.txt)) · plugin 664/664 ([plugin-tests.txt](plugin-tests.txt)) · docs 80/80 ([docs-checks.txt](docs-checks.txt)) · report 49/49 ([report-checks.txt](report-checks.txt)) · host 182/182 ([host-tests.txt](host-tests.txt)) · parity 57/57 ([parity.txt](parity.txt)) · validate pass ([validate.txt](validate.txt))
Audit: none applies (no `package.json`)

The hand runs use the worktree's `capture.mjs`, the code under test; the installed plugin (2.3.0) has no `record`.

Earlier rounds' probes, kept for the record: [gap-probes.txt](gap-probes.txt) (round 1), [guard-existsSync-tmpdir.txt](guard-existsSync-tmpdir.txt) (round 2).

Screenshots:
- [frames/drawer-390-light-0ms.png](frames/drawer-390-light-0ms.png) (local): before the click; "Open menu" button and "Main content", no drawer.
- [frames/drawer-390-light-300ms.png](frames/drawer-390-light-300ms.png) (local): a blue strip about 28 px wide at the left edge, covering the start of "Main content"; the drawer starting in.
- [frames/drawer-390-light-600ms.png](frames/drawer-390-light-600ms.png) (local): drawer about 127 px in, over most of the button; no text yet; mid-transition.
- [frames/drawer-390-light-1800ms.png](frames/drawer-390-light-1800ms.png) (local): drawer fully open, about 280 px, "Menu / Home / Settings" in white on blue.

## History
- 2026-12-17 · Round 1: the fail-first refusal check failed: the planted defect was caught, but 4 guards survived with no test. Fixed (fix round 1, 122b36b): three tests, and a dangling-link `--out` gets its own refusal message.
- 2026-12-17 · Round 2: those 4 guards are now killed, but `outRoots`' `existsSync(t)` survives (gap, `TMPDIR` at a missing folder). Sent to the builder (fix round 2).
- 2026-12-17 · Round 3: fix round 2's test (`TMPDIR` at a missing folder, exit 2) kills `existsSync(t)`; all checks pass. Round 2's three survivors re-checked: unreachable on Linux (root climb; on Windows a missing drive root would hang without it) or equivalent (`if (!d) continue`, `t &&`).
