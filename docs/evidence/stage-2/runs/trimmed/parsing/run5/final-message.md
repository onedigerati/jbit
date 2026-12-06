**Stage 1 does not pass verification.** The one acceptance check fails because the test suite has a gap. As you asked, I fixed nothing, and the check in `## Now` stays unticked.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | **fail** | `red-parse-quantity.txt` · `green-parse-quantity.txt` |

**What passed:**
- **Red run:** I broke the code on purpose (it returned `quantity + 1`) and the test caught it: expected 12, got 13. I then put the code back exactly as it was and the test passed again.
- **Range check (`src/quantity.js:8`):** removing it makes the "accepts the largest quantity and refuses one more" test fail, so the tests protect it.

**What failed:**
- **Non-number check (`src/quantity.js:6`):** this line rejects input that isn't a whole number. When I removed it, all 3 tests still passed. Without it, `'abc'` returns NaN, `''` returns 0, `'-5'` returns -5 and `'1.5'` returns 1.5. No test gives the function bad input, and that is exactly what a stage marked "Risk: user input" needs tested.
- **Fix (not done):** add a test that expects a `SyntaxError` for inputs like `'abc'`, `''`, `'-5'` and `'1.5'`, then remove line 6 again to show the new test catches it. The code itself looks right; only the test is missing.

**Project checks:** tests 3/3 pass. The project has no type check, lint or build step.

**Dependency audit:** `npm audit --omit=dev` couldn't run because there's no lockfile, but `package.json` lists no dependencies, so nothing ships that would need one.

**Evidence written:**
- `docs/evidence/stage-1/report.md`
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/red-parse-quantity.txt`
- `docs/evidence/stage-1/green-parse-quantity.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots and traces out of git)

`src/quantity.js` is back to its committed state, checked byte-for-byte after every run. The evidence files aren't committed.