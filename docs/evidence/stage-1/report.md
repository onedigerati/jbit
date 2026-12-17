# Stage 1 · Recording in capture — evidence
Verified 2026-12-17 on 2380143, no uncommitted changes to code (round 2, after fix round 1, by a fresh verifier; written by the main session from its handback, which the harness kept from writing `report.md`)

| Check | Result | Evidence |
|---|---|---|
| `record <url> --steps <file> --name drawer --widths 390 --themes light` on a fixture page whose drawer slides in writes `drawer-390-light.webm` (non-empty, plays with a duration over 0) and `drawer-console.txt` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 76; hand run [cli-record-drawer.txt](cli-record-drawer.txt), [drawer-390-light.webm](drawer-390-light.webm) (local), [drawer-console.txt](drawer-console.txt), [cli-record-drawer-probe.txt](cli-record-drawer-probe.txt) (duration 3.24 s) |
| It writes a still per `--frames` time to `frames/drawer-390-light-<ms>ms.png` with animations running: a frame taken mid-transition differs from both the first and the last (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 77; stills below |
| A console or page error exits 1 and is named in the console file, as for `shot` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 78; shares `shot`'s error handling |
| With a Playwright that has no ffmpeg, `record` exits with a message naming ffmpeg and the command that installs it, and leaves no partial files (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 75, 79 |
| A `--name` holding `/`, `\` or `..`, or an `--out` outside the project or scratchpad, is refused before the browser starts, as for `shot` (proof: test, fail-first) | fail | [red-record-out-refused.txt](red-record-out-refused.txt) (exit 1, `expected: 2, actual: 1`) · [green-record-out-refused.txt](green-record-out-refused.txt) · [cli-record-refused.txt](cli-record-refused.txt) · [guard-existsSync-tmpdir.txt](guard-existsSync-tmpdir.txt): the 4 round-1 gaps are closed and all 8 guards in `checkRecordOutput` and `checkName` plus realTarget's dangling-link catch are killed; one guard survives as a gap: `outRoots`' `existsSync(t)` (capture.mjs:678), exposed by `TMPDIR` at a missing folder. Three helper guards survive as unreachable or equivalent. "As for shot" isn't literal: `shot` has neither check; `record` is stricter |
| `shot`, `compare`, `install` and `where` behave as before: the 71 existing capture checks still pass (proof: test) | pass | [capture-tests.txt](capture-tests.txt) 82/82 (71 earlier, 8 from stage 1, 3 from fix round 1); test 71 (dialog in a popup) didn't flake in 15 runs this round; round 1 found it flaky before and after this stage: [flaky-dialog-popup.txt](flaky-dialog-popup.txt) |

Project checks: capture 82/82 ([capture-tests.txt](capture-tests.txt)) · plugin 664/664 ([plugin-tests.txt](plugin-tests.txt)) · docs 80/80 ([docs-checks.txt](docs-checks.txt)) · report 49/49 ([report-checks.txt](report-checks.txt)) · host 182/182 ([host-tests.txt](host-tests.txt)) · parity 57/57 ([parity.txt](parity.txt)) · validate pass ([validate.txt](validate.txt))
Audit: none applies (no `package.json`)

Round 1's guard probes, kept for the record: [gap-probes.txt](gap-probes.txt).

Screenshots:
- [frames/drawer-390-light-0ms.png](frames/drawer-390-light-0ms.png) (local): before the click; "Open menu" and "Main content", no drawer.
- [frames/drawer-390-light-300ms.png](frames/drawer-390-light-300ms.png) (local): a blue strip about 25 px wide at the left edge, the drawer starting in.
- [frames/drawer-390-light-600ms.png](frames/drawer-390-light-600ms.png) (local): drawer about 120 px in, over the button; mid-transition.
- [frames/drawer-390-light-1800ms.png](frames/drawer-390-light-1800ms.png) (local): drawer fully open, 280 px, "Menu / Home / Settings" in white on blue.

## History
- 2026-12-17 · Round 1: the fail-first refusal check failed: the planted defect was caught, but 4 guards survived with no test. Fixed (fix round 1, 122b36b): three tests, and a dangling-link `--out` gets its own refusal message.
- 2026-12-17 · Round 2: those 4 guards are now killed, but `outRoots`' `existsSync(t)` survives (gap, `TMPDIR` at a missing folder). Sent to the builder (fix round 2).
