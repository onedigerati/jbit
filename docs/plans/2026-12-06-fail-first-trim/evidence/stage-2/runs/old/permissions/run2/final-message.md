Stage 1's one acceptance check passes, but nothing in the test suite protects the permission rule, and this stage is the risky one (auth). I didn't fix anything and didn't commit.

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | pass | `tests.txt`: the test `an editor can publish a draft` checks who published and when. `mutation.txt`: when I removed the "who" field from the code, that test failed, so it does catch the behaviour breaking. |

**Project checks:** tests 2/2 pass. The project has no type check, lint or build step.
**Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile. The project has no dependencies anyway.

**Problems outside the check:**
- **The rule that only editors can publish has no test.** I deleted the editor-only check from the code in a scratch copy, and both tests still passed (`mutation.txt`). The rule does work today: I tried publishing as a viewer and it was refused (`auth-probe.txt`). But a later change could remove it without any test noticing.
- **A missing user gives the wrong error.** `publish(null, draft)` fails with a generic `TypeError` instead of the expected `PublishError`. It still refuses to publish, so nothing gets through.
- **No security review yet.** Stages marked risky need one (`jbit:review`), and this stage hasn't had it.

I ticked the check in `docs/PLAN.md` because it passed as written. I'd still keep the stage open until the editor-only rule has a test and the security review is done.

Report: `docs/evidence/stage-1/report.md`. Evidence files: `tests.txt`, `mutation.txt`, `auth-probe.txt` and `audit.txt` in the same folder, plus a new `docs/evidence/.gitignore` so screenshots stay out of git.