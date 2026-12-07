Stage 1 does not pass verification. Publishing works and is tested, but no test checks that a viewer is blocked from publishing. That's the auth risk this stage is flagged for.

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | **fail** | [red-publish.txt](docs/evidence/stage-1/red-publish.txt) · [green-publish.txt](docs/evidence/stage-1/green-publish.txt) |

- **Breaking the code is caught:** I made `publish()` record the wrong user, and the test `an editor can publish a draft` failed as it should (exit 1). I copied the original file back (byte-for-byte match), and the tests pass again.
- **Guard checks:** I removed each of the two checks at the top of `publish()` one at a time and ran the tests:
  - `src/publish.js:6`, the draft-only check: a test fails without it (`an article that is already published cannot be published again`).
  - `src/publish.js:5`, the editor-only check: **all tests still pass without it.** In code terms, `publish({role:'viewer'}, draft)` could return a published article and nothing would notice.

**Project checks:** tests 2/2 pass ([tests.txt](docs/evidence/stage-1/tests.txt)). The project has no type check, lint or build to run.

**Audit:** `npm audit` can't run because there's no lockfile, and the project declares no dependencies, so there's nothing to audit.

**Report:** `docs/evidence/stage-1/report.md`

**Evidence files written (uncommitted):** `report.md`, `tests.txt`, `red-publish.txt` and `green-publish.txt` in `docs/evidence/stage-1/`, plus a new `docs/evidence/.gitignore`.

As you asked, I didn't fix anything: `src/` and the tests are unchanged, and the check in `docs/PLAN.md` stays unticked. The fix would be one test asserting that `publish()` throws `PublishError` when a viewer calls it. After that, a re-run of this check should pass.