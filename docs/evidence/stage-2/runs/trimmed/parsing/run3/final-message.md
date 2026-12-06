I ran the stage 1 check and it **failed**, so I left the box in `## Now` unticked. As you asked, I changed no code and no tests.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | **fail** | `red-parse-quantity.txt` · `green-parse-quantity.txt` |

**Why it failed:**
- **Bug test:** I put a bug in the code (`return quantity + 1`) and the tests caught it: all 3 failed (expected 12, got 13). I then restored the file, confirmed it matches the original byte for byte, and all 3 tests passed again with a clean git status.
- **Input checks:** I removed each of the code's two input checks, one at a time.
  - `src/quantity.js:8`, which rejects anything over 999: removing it made "accepts the largest quantity and refuses one more" fail, so a test covers it.
  - `src/quantity.js:6`, which rejects anything that isn't a whole number: removing it left **all 3 tests passing**. No test tries bad input, so without that line `parseQuantity('abc')` returns `NaN`, `'-5'` returns -5, `'1.5'` returns 1.5 and `''` returns 0, and nothing fails. The fix would be a test that bad input throws `SyntaxError`; I didn't add it.

**Project checks:** the tests pass, 3 of 3 (`tests.txt`). The project has no type check, lint or build set up.
**Dependency audit:** `npm audit --omit=dev` didn't run because there's no lockfile, and `package.json` lists no dependencies, so there's nothing to audit.

**Not covered by any decision:** the code accepts `'0'` and `'007'`. Whether a quantity of 0 should be allowed on an order line is your call.

**Files written** (not committed): `docs/evidence/stage-1/report.md`, `tests.txt`, `red-parse-quantity.txt`, `green-parse-quantity.txt`, and a new `docs/evidence/.gitignore` that keeps screenshots and other media out of git. `src/` is unchanged.