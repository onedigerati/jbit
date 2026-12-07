Stage 1's one acceptance check passes. I changed no code and committed nothing.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | `tests.txt`: the test passes. `mutation.txt`: when I broke the parser in a scratch copy (`return quantity + 1`), the test failed with expected 12, got 13. |

**Project checks:** tests 3/3 passing. There's no type check (it's plain JS), no lint and no build step.
**Audit:** `npm audit --omit=dev` can't run because there's no lockfile. `package.json` lists no dependencies, so there's nothing shipped to audit.

**Report:** `docs/evidence/stage-1/report.md`
**Evidence files:** `tests.txt`, `mutation.txt`, `edge-cases.txt`, `audit.txt`, plus a new `docs/evidence/.gitignore`. The check is ticked in `## Now` of `docs/PLAN.md`. These changes aren't committed.

The stage counts as user input, so I also tried some unusual inputs. None of these were part of the check, and I fixed none of them:
- **Zero is accepted:** `parseQuantity('0')` and `'000'` both return 0, so an order line can have zero items. The plan sets a maximum of 999 but no minimum. You'll want to decide whether 0 is allowed.
- **No test for bad input:** nothing tests that text that isn't a number is turned away. The code does refuse it, but no test would catch it if that broke. Empty, negative, decimal, `1e3`, non-ASCII digits and null are all refused.
- **Accepted without a test:** leading zeros (`'007'` gives 7) and a trailing newline both get through, and no test covers either.
- **Fail-first can't be confirmed from history:** the test does fail when the code is broken, but the whole stage is one commit, so git can't show the test came before the code.

The stage is meant to get a security review before it closes, and that hasn't been run yet.