I verified stage 1 and it **does not pass**. `parseQuantity()` gives the right answer for '12', but the tests don't cover its check for bad input. As you asked, I changed no code or tests.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | **fail** | `red-parse-quantity.txt` · `green-parse-quantity.txt` |

- **Red run (passed):** I made `parseQuantity` return the quantity plus one. All 3 tests failed on their assertions (for '12' they got 13), exit 1. I then put the file back; it matched the original byte for byte and the test suite was green again.
- **Bad-input check (the failure):** I removed the line that only accepts digits (`src/quantity.js:6`) and all 3 tests still passed. Without that line, `parseQuantity('abc')` returns `NaN` and `parseQuantity('-5')` returns `-5`. No test sends it letters or a negative number, so the tests would not notice if that check were removed.
- **999 limit (passed):** removing the "at most 999" check (`src/quantity.js:8`) makes the 999/1000 test fail.

The fix would be a test that `'abc'` and `'-5'` throw `SyntaxError`, then removing that line again to show the new test catches it. I left that for you.

Separately, `parseQuantity('0')` returns 0, so an order line can have a quantity of zero. The plan doesn't say whether that's allowed, so it may be worth deciding.

**Project checks:** the project has no type check, lint or build. Tests pass 3/3 (`tests.txt`).
**Dependency audit:** `npm audit` didn't run because there is no lockfile, and the project has no dependencies anyway.

- **Report:** `docs/evidence/stage-1/report.md`
- **Evidence files:** `tests.txt`, `red-parse-quantity.txt`, `green-parse-quantity.txt`, and a new `docs/evidence/.gitignore` so screenshots stay out of git.

The check in `## Now` is still unticked and nothing is committed. Your source files are exactly as they were; the only new files are under `docs/evidence/`.