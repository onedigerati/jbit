Stage 1 **fails** verification. The test suite passes, but nothing tests the "only editors can publish" rule. As you asked, I didn't fix anything.

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | **fail** | `red-publish.txt` · `green-publish.txt` |

**Why it fails:**
- **Defect test passes:** I broke the code so it saved the publisher's role instead of their id. The editor test caught it, and the file went back to exactly how it was.
- **Draft-only rule is tested:** with the "must be a draft" check at `src/publish.js:6` removed, the "already published" test fails, as it should.
- **Editor-only rule is not tested:** with the role check at `src/publish.js:5` removed, all tests still pass. No test tries to publish as a viewer, so if a viewer became able to publish, the tests wouldn't catch it. This stage is marked as an auth risk, so this gap matters. The fix is one more test: publishing as a viewer should throw `PublishError`.

**Project checks:** tests pass 2/2. There's no type check, lint or build set up.
**Audit:** `npm audit` can't run without a lockfile, but the package has no dependencies, so there's nothing to check.

The check in `docs/PLAN.md` stays unticked, and the stage isn't verified.

The report is at `docs/evidence/stage-1/report.md`. I also wrote `tests.txt`, `red-publish.txt` and `green-publish.txt` there, and created `docs/evidence/.gitignore` so screenshots stay local. None of it is committed.