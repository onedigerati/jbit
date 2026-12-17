# Stage 1 · Recording in capture — evidence
Verified 2026-12-17 on 3b0e344, no uncommitted changes to code (round 4, after the review fixes, by a fresh verifier; written by the main session from its handback, which the harness kept from writing `report.md`)

| Check | Result | Evidence |
|---|---|---|
| `record <url> --steps <file> --name drawer --widths 390 --themes light` on a fixture page whose drawer slides in writes `drawer-390-light.webm` (non-empty, plays with a duration over 0) and `drawer-console.txt` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 76; hand run into this folder [cli-record-drawer.txt](cli-record-drawer.txt) (58306 bytes), [drawer-390-light.webm](drawer-390-light.webm) (local), [drawer-console.txt](drawer-console.txt), [cli-record-drawer-probe.txt](cli-record-drawer-probe.txt) (duration 3.24 s) |
| It writes a still per `--frames` time to `frames/drawer-390-light-<ms>ms.png` with animations running: a frame taken mid-transition differs from both the first and the last (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 77, 91; stills below; a second run with other `--frames` leaves only its own stills: [cli-review-fixes.txt](cli-review-fixes.txt) §3 |
| A console or page error exits 1 and is named in the console file, as for `shot` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 78, 93; hand run (console error on click: exit 1, named in the console file) at the end of [cli-record-refused.txt](cli-record-refused.txt); a requested `--frames` time not taken also exits 1: [cli-review-fixes.txt](cli-review-fixes.txt) §4 |
| With a Playwright that has no ffmpeg, `record` exits with a message naming ffmpeg and the command that installs it, and leaves no partial files (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 75, 79, 90 (from `newContext`); hand run with a stub whose `newContext` throws: exit 4, no folder created, [cli-review-fixes.txt](cli-review-fixes.txt) §5 |
| A `--name` holding `/`, `\` or `..`, or an `--out` outside the project or scratchpad, is refused before the browser starts, as for `shot` (proof: test, fail-first) | pass | [red-record-out-refused.txt](red-record-out-refused.txt) (`realTarget(out)` replaced by `resolve(out)`: tests 73 and 81 `expected: 2, actual: 1`, exit 1) · [green-record-out-refused.txt](green-record-out-refused.txt): revert identical, 93/93; 24 guards in `checkName`, `realTarget`, `projectRoot`, `trustedTemp`, `checkRecordOutput`, `realDir` and `freshFile`: 21 killed, 3 unreachable (root climb) or equivalent (`t &&`, `existsSync(t)`), probed in [guard-survivor-probes.txt](guard-survivor-probes.txt); no gap. Hand runs: [cli-record-refused.txt](cli-record-refused.txt), [cli-review-fixes.txt](cli-review-fixes.txt) §1–2. "As for shot" isn't literal: `shot` has neither check; `record` is stricter |
| `shot`, `compare`, `install` and `where` behave as before: the 71 existing capture checks still pass (proof: test) | pass | [capture-tests.txt](capture-tests.txt) 93/93; the popup-dialog test (known flaky, [flaky-dialog-popup.txt](flaky-dialog-popup.txt)) passed in the unplanted runs but failed in 5 of 50 runs with an unrelated guard removed |

Project checks: capture 93/93 ([capture-tests.txt](capture-tests.txt)) · plugin 664/664 ([plugin-tests.txt](plugin-tests.txt)) · docs 80/80 ([docs-checks.txt](docs-checks.txt)) · report 52/52 ([report-checks.txt](report-checks.txt)) · host 182/182 ([host-tests.txt](host-tests.txt)) · parity 57/57 ([parity.txt](parity.txt)) · validate pass ([validate.txt](validate.txt))
Audit: none applies (no `package.json`)

The hand runs use the repo's `capture.mjs`, the code under test; the installed plugin (2.3.0) has no `record`.

Outside the fail-first check's scope, four input guards have no test: an empty `--frames ,` and a bad `--themes blue` start a browser and exit 1 instead of 2, an extra positional argument isn't tested for `record`, and the stills regex is all that stops name `a` from deleting name `a-390-light-b`'s stills in a shared `frames/`. The code behaves correctly today.

Earlier rounds' probes, kept for the record: [gap-probes.txt](gap-probes.txt) (round 1), [guard-existsSync-tmpdir.txt](guard-existsSync-tmpdir.txt) (round 2).

Screenshots:
- [frames/drawer-390-light-0ms.png](frames/drawer-390-light-0ms.png) (local): before the click; "Open menu" button and "Main content", no drawer.
- [frames/drawer-390-light-300ms.png](frames/drawer-390-light-300ms.png) (local): a blue panel about 90 px wide at the left edge; the drawer starting in.
- [frames/drawer-390-light-600ms.png](frames/drawer-390-light-600ms.png) (local): drawer about 180 px in, over the button and text; mid-transition.
- [frames/drawer-390-light-1800ms.png](frames/drawer-390-light-1800ms.png) (local): drawer fully open, about 280 px, "Menu / Home / Settings" in white on blue.

## History
- 2026-12-17 · Round 1: the fail-first refusal check failed: the planted defect was caught, but 4 guards survived with no test. Fixed (fix round 1, 122b36b): three tests, and a dangling-link `--out` gets its own refusal message.
- 2026-12-17 · Round 2: those 4 guards are now killed, but `outRoots`' `existsSync(t)` survives (gap, `TMPDIR` at a missing folder). Fixed (fix round 2, d23f442).
- 2026-12-17 · Round 3: all checks pass; round 2's three survivors re-checked as unreachable or equivalent.
- 2026-12-17 · Round 4, after the six review fixes (021f51c): all checks pass; 21 of 24 guards killed, 3 unreachable or equivalent. A second security review then found more (see [review.md](review.md)); sent to the builder.
