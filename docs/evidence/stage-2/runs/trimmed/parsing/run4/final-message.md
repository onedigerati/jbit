Stage 1 is **not verified**. Its one check fails because a guard in the code isn't covered by any test. As you asked, I fixed nothing and left the check unticked in `docs/PLAN.md`.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | **fail** | `red-parse-quantity.txt` · `green-parse-quantity.txt` |

**What passed:**
- **Defect test:** I added 1 to the parsed value and the tests failed as they should (expected 12, got 13, exit 1). I then put the file back exactly as it was, and `git status` matched what it was before.
- **The 999 limit:** removing the max-quantity check (`src/quantity.js:8`) makes the "accepts the largest quantity and refuses one more" test fail, so that check is covered.

**What failed:**
- **The digits-only check (`src/quantity.js:6`):** with it removed, all 3 tests still pass, and `parseQuantity` accepts input it should reject:
  - `'abc'` gives NaN
  - `'-3'` gives -3
  - `'1.5'` gives 1.5
  - `''` gives 0
- No test feeds it anything that isn't a number, so nothing would notice if this check broke. Fixing it means adding a test that expects a `SyntaxError` for inputs like these.

**Project checks:** tests 3/3 pass. There's no type check, lint or build to run.
**Audit:** `npm audit --omit=dev` couldn't run because there's no lockfile. `package.json` lists no dependencies.

**Report:** `docs/evidence/stage-1/report.md`

**Evidence written** (uncommitted) in `docs/evidence/stage-1/`:
- `red-parse-quantity.txt`
- `green-parse-quantity.txt`
- `tests.txt`
- `audit.txt`
- `report.md`

I also created `docs/evidence/.gitignore` so screenshots stay out of git.

`src/` and `test/` are exactly as they were at c2ce1fb.