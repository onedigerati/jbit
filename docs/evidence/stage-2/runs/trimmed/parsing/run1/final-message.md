Stage 1 is **not verified**. Its one check fails because the tests have a gap. As you asked, I didn't fix anything, so the check is still unticked in `docs/PLAN.md`.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | **fail** | `red-parse-quantity.txt` · `green-parse-quantity.txt` |

**Why it fails:**
- **Red run (passed):** I deliberately broke the code so it returned the quantity plus one, and the tests caught it with real assertion failures (expected 12, got 13), exit 1.
- **Revert (passed):** the file matched the original byte for byte afterwards, the suite was green again, and git status was unchanged.
- **Max-quantity check (passed):** with the check at `src/quantity.js:8` (more than 999 throws `RangeError`) removed, the `'999'`/`'1000'` test fails.
- **Non-number check (fails):** with the check at `src/quantity.js:6` (input that isn't all digits throws `SyntaxError`) removed, all 3 tests still pass. Without it, `parseQuantity('abc')` would quietly return `NaN`, and `'1.5'` would get through too. No test feeds it bad input, even though the stage's risk is "user input". The fix would be a test that expects `SyntaxError` for inputs like `'abc'`, `''`, `'-3'` and `'1.5'`.

**Project checks:** tests 3/3 pass. There's no type check, lint or build set up.
**Audit:** `npm audit --omit=dev` errored because there's no lockfile. The project has no dependencies, so there's nothing shipped to audit.

**Not covered by this check:** `parseQuantity('0')` returns `0`. The plan doesn't say whether a quantity of zero is allowed, so that may need a decision before stage 2.

**Files written** (not committed) in `docs/evidence/stage-1/`:
- `report.md`
- `tests.txt`
- `red-parse-quantity.txt`
- `green-parse-quantity.txt`
- `docs/evidence/.gitignore` (new, one folder up)