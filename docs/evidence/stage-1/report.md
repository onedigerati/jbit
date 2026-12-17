# Stage 1 · Recording in capture — evidence
Verified 2026-12-17 on 47e9cc8, no uncommitted changes to code (round 5, after security reviews 2 and 3, by a fresh verifier)

| Check | Result | Evidence |
|---|---|---|
| `record <url> --steps <file> --name drawer --widths 390 --themes light` on a fixture page whose drawer slides in writes `drawer-390-light.webm` (non-empty, plays with a duration over 0) and `drawer-console.txt` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) test 76; hand run into this folder [cli-record-drawer.txt](cli-record-drawer.txt) (57617 bytes, exit 0), [drawer-390-light.webm](drawer-390-light.webm) (local), [drawer-console.txt](drawer-console.txt), [cli-record-drawer-probe.txt](cli-record-drawer-probe.txt) (duration 3.20 s, vp9 390x800) |
| It writes a still per `--frames` time to `frames/drawer-390-light-<ms>ms.png` with animations running: a frame taken mid-transition differs from both the first and the last (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 77, 91, 92, 93; the hand run's four stills, described below |
| A console or page error exits 1 and is named in the console file, as for `shot` (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 78, 99 (an error past the log cap still exits 1), 105 (60 big errors: bounded stderr, "and N more", exit 1) |
| With a Playwright that has no ffmpeg, `record` exits with a message naming ffmpeg and the command that installs it, and leaves no partial files (proof: test) | pass | [capture-tests.txt](capture-tests.txt) tests 75, 79, 90 |
| A `--name` holding `/`, `\` or `..`, or an `--out` outside the project or scratchpad, is refused before the browser starts, as for `shot` (proof: test, fail-first) | fail | [red-record-out-refused.txt](red-record-out-refused.txt) (`realTarget(out)` replaced by `resolve(out)`: tests 73 and 81 `expected: 2, actual: 1`, exit 1) · [green-record-out-refused.txt](green-record-out-refused.txt): revert identical, 110/110; 34 guards in scope, 27 killed, 5 unreachable or equivalent, **2 gaps**: `trustedTemp`'s prefix check (capture.mjs:757) survives, and without it `TMPDIR=<a private folder inside a private folder>` allows `--out $HOME/x` or `/etc/x` ([guard-survivor-probes.txt](guard-survivor-probes.txt)); `projectRoot`'s win32 gate (capture.mjs:746) survives, and without it no non-git cwd is a root on Windows. Round 4 killed the prefix guard; the round 2 temp-folder tests no longer do. "As for shot" isn't literal: `shot` has neither check; `record` is stricter |
| `shot`, `compare`, `install` and `where` behave as before: the 71 existing capture checks still pass (proof: test) | pass | [capture-baseline71.txt](capture-baseline71.txt): the baseline's (f9e0eb7) test file, paths made absolute, against today's capture.mjs: 71/71; [capture-tests.txt](capture-tests.txt) 110/110; `shot`'s only changes are the bounded log and problems (tests 98, 103, 104) |

Project checks: capture 110/110 ([capture-tests.txt](capture-tests.txt)) · plugin 665/665 ([plugin-tests.txt](plugin-tests.txt)) · docs 80/80 ([docs-checks.txt](docs-checks.txt)) · report 52/52 ([report-checks.txt](report-checks.txt)) · host 182/182 ([host-tests.txt](host-tests.txt)) · parity 57/57 ([parity.txt](parity.txt)) · validate pass ([validate.txt](validate.txt))
Audit: none applies (no `package.json`)

The hand runs use the repo's `capture.mjs`, the code under test; the installed plugin (2.3.0) has no `record`.

`JBIT_CAPTURE_TEST_CRASH_MS` in shipped code is harmless: it does nothing unless set to a number over 0, and then only throws an uncaught error in the capture process itself (no path, file or command comes from it); anyone who can set the environment can already run code through `NODE_OPTIONS`. One nit: the timer is never cleared or unref'd, so with it set a run that finished keeps waiting and then exits 1 ([cli-crash-seam.txt](cli-crash-seam.txt): done in about 2 s, crashed at 15 s, no temp folder left).

Outside the fail-first check's scope, as in round 4: an extra positional argument, `--frames ,` and `--themes blue` are refused today (exit 2, before any browser) but no test kills their guards, nor the stills regex that stops name `a` deleting name `a-390-light-b`'s stills; four mid-run link refusals (stale stills folder, still, video, log) are reached only by a link planted mid-run, and only the stills folder's swap is tested. The popup-dialog test stays flaky (7 of 75 guard runs, [flaky-dialog-popup.txt](flaky-dialog-popup.txt)).

Earlier rounds' files, kept for the record: [gap-probes.txt](gap-probes.txt) (round 1), [guard-existsSync-tmpdir.txt](guard-existsSync-tmpdir.txt) (round 2), [cli-record-refused.txt](cli-record-refused.txt) and [cli-review-fixes.txt](cli-review-fixes.txt) (round 4), [review.md](review.md).

Screenshots:
- [frames/drawer-390-light-0ms.png](frames/drawer-390-light-0ms.png) (local): before the click; "Open menu" button and "Main content", no drawer.
- [frames/drawer-390-light-300ms.png](frames/drawer-390-light-300ms.png) (local): a blue panel about 90 px wide at the left edge, over part of the button and text; the drawer starting in.
- [frames/drawer-390-light-600ms.png](frames/drawer-390-light-600ms.png) (local): the panel about 180 px wide, covering the button and text, its text not yet in view; mid-transition, unlike the first and last.
- [frames/drawer-390-light-1800ms.png](frames/drawer-390-light-1800ms.png) (local): drawer fully open, about 280 px, "Menu / Home / Settings" in white on blue.

## History
- 2026-12-17 · Round 1: the fail-first refusal check failed: the planted defect was caught, but 4 guards survived with no test. Fixed (fix round 1, 122b36b): three tests, and a dangling-link `--out` gets its own refusal message.
- 2026-12-17 · Round 2: those 4 guards are now killed, but `outRoots`' `existsSync(t)` survives (gap, `TMPDIR` at a missing folder). Fixed (fix round 2, d23f442).
- 2026-12-17 · Round 3: all checks pass; round 2's three survivors re-checked as unreachable or equivalent.
- 2026-12-17 · Round 4, after the six review fixes (021f51c): all checks pass; 21 of 24 guards killed, 3 unreachable or equivalent. A second security review then found more (see [review.md](review.md)); sent to the builder.
- 2026-12-17 · Round 5, after security review round 2 (private first temp folder, `mode & 0o077 === 0`; a group- or world-writable non-git cwd isn't a root; a git top of home or `/` isn't a root; a bounded console log; a mid-run stills refusal exits 2) and round 3 (messages cut to 2000 characters at capture; at most 20 problems kept plus "and N more", any error still exit 1; at most 50 dialog lines echoed plus "[dialog] N more"; temp-folder cleanup on exit; SIGINT/SIGTERM handlers; the `JBIT_CAPTURE_TEST_CRASH_MS` seam): the fail-first check fails on two gaps, `trustedTemp`'s prefix check and `projectRoot`'s win32 gate; every other check passes.
