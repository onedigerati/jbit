Stage 1 passes. Its one check works, and I changed no code.

| Check | Result | Evidence |
|---|---|---|
| `parseQuantity()` parses a quantity like '12' into 12 (proof: test, fail-first) | pass | `tests.txt`: the test passes. `fail-first.txt`: I broke the parser in a scratch copy (`return quantity + 1`) and the test then failed (expected 12, got 13). |

- **Project checks:** all 3 tests pass. The project has no type check, lint or build set up.
- **Dependency audit:** `npm audit` couldn't run because there's no lockfile. `package.json` lists no dependencies, so there's nothing to audit.

**Decision for you:** `parseQuantity('0')` and `('00')` both return 0, so the form would accept an order line for zero items. The plan doesn't say whether that's allowed. If zero shouldn't count, it needs a decision in the plan and a fix. I left it alone as you asked.

Other inputs I tried were handled correctly: negatives, decimals, `1e2`, empty strings, full-width digits, text after the number, null and undefined are all rejected. Anything over 999 is rejected too, which matches the 999-per-line limit.

**Files written (none committed):**
- `docs/evidence/stage-1/report.md`
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/fail-first.txt`
- `docs/evidence/stage-1/inputs-sample.txt`
- `docs/evidence/stage-1/audit.txt`
- `docs/evidence/.gitignore` (new; keeps screenshots out of git)
- `docs/PLAN.md`: I ticked the check under `## Now`. I left stage 1 unticked under `## Stages` because it's a risky stage and still needs its security review before it closes.