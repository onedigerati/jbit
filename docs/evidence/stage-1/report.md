# Stage 1 · Recording in capture — evidence
Verified 2026-12-17 on fcad563, no uncommitted changes to code (round 1; written by the main session from the verifier's handback, which the harness kept from writing `report.md`)

| Check | Result | Evidence |
|---|---|---|
| `record <url> --steps <file> --name drawer --widths 390 --themes light` on a fixture page whose drawer slides in writes `drawer-390-light.webm` (non-empty, plays with a duration over 0) and `drawer-console.txt` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 76; hand run [cli-record-drawer.txt](cli-record-drawer.txt), [drawer-390-light.webm](drawer-390-light.webm) (local), [drawer-console.txt](drawer-console.txt), [cli-record-drawer-probe.txt](cli-record-drawer-probe.txt) (duration 3.24 s) |
| It writes a still per `--frames` time to `frames/drawer-390-light-<ms>ms.png` with animations running: a frame taken mid-transition differs from both the first and the last (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 77; stills below |
| A console or page error exits 1 and is named in the console file, as for `shot` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 78; shares `shot`'s error handling |
| With a Playwright that has no ffmpeg, `record` exits with a message naming ffmpeg and the command that installs it, and leaves no partial files (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 75, 79 |
| A `--name` holding `/`, `\` or `..`, or an `--out` outside the project or scratchpad, is refused before the browser starts, as for `shot` (proof: test, fail-first) | fail | [red-record-out-refused.txt](red-record-out-refused.txt) · [green-record-out-refused.txt](green-record-out-refused.txt) · [cli-record-refused.txt](cli-record-refused.txt) · [gap-probes.txt](gap-probes.txt): refusals hold, but 4 guards survive with no test (missing `--name`, missing `--out`, dangling-link `--out`, `--out` = project root); "as for shot" isn't literal: `shot` has neither check |
| `shot`, `compare`, `install` and `where` behave as before: the 71 existing capture checks still pass (proof: test) | pass | [capture-tests.txt](capture-tests.txt) 79/79; test 71 (dialog in a popup) is flaky before and after this stage: [flaky-dialog-popup.txt](flaky-dialog-popup.txt) |

Project checks: plugin 662/662 ([plugin-tests.txt](plugin-tests.txt)) · docs 80/80 ([docs-checks.txt](docs-checks.txt)) · report 48/48 ([report-checks.txt](report-checks.txt)) · host 182/182 ([host-tests.txt](host-tests.txt)) · parity 57/57 ([parity.txt](parity.txt)) · validate pass ([validate.txt](validate.txt))
Audit: none applies (no `package.json`)

Screenshots:
- [frames/drawer-390-light-0ms.png](frames/drawer-390-light-0ms.png) (local): before the click; "Open menu" and "Main content", no drawer.
- [frames/drawer-390-light-300ms.png](frames/drawer-390-light-300ms.png) (local): a blue strip about 25 px wide at the left edge, the drawer starting in.
- [frames/drawer-390-light-600ms.png](frames/drawer-390-light-600ms.png) (local): drawer about 120 px in, over the button; mid-transition.
- [frames/drawer-390-light-1800ms.png](frames/drawer-390-light-1800ms.png) (local): drawer fully open, 280 px, "Menu / Home / Settings" in white on blue.

## History
- 2026-12-17 · Round 1: the fail-first refusal check failed: the planted defect was caught, but 4 guards survived with no test. Sent to the builder (fix round 1).
