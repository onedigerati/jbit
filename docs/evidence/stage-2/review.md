# Stage 2 review: fail-first gate

Fresh-eyes review (built nothing). Scope: `git diff` of `plugins/jbit/hooks/register.ts`, `plugins/jbit/tests/jbit.test.ts`, `hosts/parity/scenarios.mjs`, `docs/field-guide.html`, plus `fafe064` (README, field guide, docs check). Lenses: the review skill's always lenses and its security pass (risk: user input).

Counts: fix now 4 · defer 4 · reject 4.

## Fix now

1. **The gate reads the marker only from the report row, so dropping it there skips the gate.** `register.ts:2012` (`unprovenFailFirst` filters `checkRows(text)` by `marksFailFirst(r.cells[0])`). The plan's `## Now` is never consulted for which checks are fail-first.
   Scenario: `## Now` has `- [x] refund capped (proof: test, fail-first)`. The report row reads `| refund capped (proof: test) | pass | out.txt |` (or `fail first`, `fail‑first` with U+2011, or `(proof: test (unit), fail-first)`, where the first `)` ends the proof early). Row count matches, no row is marked, and the stage closes with no red file. This is cheap to prevent and not the accepted "form, not work" limit: the hook already parses the check texts (`parsePlan(...).stage.checks`, `committedChecks`, `landedFailure`'s `now.checks`).
   Change: count `marksFailFirst` over the stage's `## Now` check texts (keep a per-stage count in session state next to `checkCounts`, and read it from the committed plan in the same fallbacks), then refuse when the report has fewer marked rows than the plan has marked checks, naming the shortfall. This also makes spacing, case and Unicode variants fail closed. Add a test: the plan marks a check, the report row drops the marker, and the commit is refused. Run it both pre-commit and post-commit.

2. **`checkName` has quadratic regex backtracking on an unbounded cell.** `register.ts:2061`: `cell.replace(/\s*\(\s*proof\s*:[^()]{0,400}\)\s*$/i, '')` runs on the full cell, while `marksFailFirst` caps at 4000.
   Measured on node: a marked cell followed by 40k spaces takes 1.7 s, and 160k spaces take 27.6 s, for each of up to 100 rows. A report a model writes can hang the commit hook.
   Change: run the regex on `cell.slice(0, 4000)` (or call `cutAt` first), and add a timing test with a long whitespace run.

3. **One red file can back every fail-first row.** `register.ts:~2030`: the `seen` cache marks a file `ok` and every later row that links it passes.
   Scenario: five fail-first checks all link `red-a.txt`, so one red run (or one fake `exit 1` file) closes all five. This is cheap to prevent, and the skill names files per check (`red-<check>.txt`).
   Change: keep a set of red files already credited to an earlier row. A row whose only good link is already credited gets `` `x` already backs "<other check>" ``. Add a test.

4. **Post-commit path has no fail-first test.** `register.ts:2314-2319`: `landedFailure`'s new block (`git show <after>:<red>`, then working tree) is never exercised. The parity scenarios and unit tests drive only the pre-run gate.
   Change: add one test where the close lands through a command the pre-check doesn't see (as the existing landed-close tests do), with a fail-first row and no red file. Assert that the result message names the check.

## Defer

1. **Red files are read whole, with no size or file-type bound.** `register.ts:1821` and `register.ts:2316`. `RED_TAIL` applies only after a full `$.fs.read` or `git show`. A 1 GB `red-x.txt`, or a `red-x.txt` symlinked to `/dev/zero` or a FIFO in the working tree, hangs or exhausts the hook. The same was already true of `report.md`, and `$.fs` offers only `read`/`exists`.
   Later: a bounded tail read (`$.process.run` with a byte cap, or a size check if the engine adds `stat`), applied to the report too.

2. **Symlinks are followed.** A `red-x.txt` in the stage folder that links anywhere is read. Content never reaches the denial text (the gate answers only yes or no), so nothing leaks. The remaining issues are the DoS in Defer 1 and the inherent "form" limit.
   Later: refuse a symlink (`git ls-files -s` mode 120000, or `lstat`).

3. **Pre-commit and post-commit disagree on a tracked red file.** Pre-commit reads `addedText` (new files only) and then the working tree. Post-commit reads the committed tree and then the working tree. A red file tracked at HEAD but deleted from the working tree without being staged fails before the commit and passes after it. This is rare.
   Later: pre-commit could fall back to `git show :<red>` (the index).

4. **A red file can pass from the working tree alone.** Pre-commit accepts a red file the working tree has even when it is untracked and not in the commit, so the evidence never reaches history. Unlike screenshots, red files aren't gitignored. Requiring that the commit or HEAD holds the file would close this gap. It is a behaviour change, so it's for the PM to decide.

## Reject

- **Path escape.** `..`, absolute, drive-letter, `//host`, scheme, `%2e%2e` and `%2F` (decoded before normalisation), and backslashes all go through `localName` plus `inReportFolder`. The resolved path must start with `<folder>/`, and the tests cover climb-out and return. A NUL from `%00` throws in `read` or `git`, which counts as missing. On a case-insensitive file system, `../STAGE-2/...` is refused as outside: too strict, harmless.
- **`git show` argument injection.** Arguments are passed as an array, and the path always starts with the stage folder, so it can't begin with `-`.
- **`endsNonZeroExit` strictness.** It needs a lowercase `exit <n>` as the last non-empty line and handles CRLF. `exit 0`, `exit 00` and `-0` are refused. That matches the verify skill's format. A faked `exit 1` is the accepted "form, not work" limit.
- **Docs.** The README and field guide match the behaviour. Two small wording points don't need a fix: the README says `red-<check>.txt` where the gate accepts any `red-*.txt` (the refusal text says `red-*.txt`), and it says "a check marked `fail-first`" when the marker is in fact read from the report row (fix-now 1 makes that wording true). Image-gate regression: the `linkedImage` refactor is behaviour-equivalent, and the image check still runs after the fail-first check passes, as the test confirms.
