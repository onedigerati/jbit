# Stage 1 review: check-change gate

Reviewer: fresh agent that built none of the change (jbit:review, with the security pass because the risk line is user input).
Scope: the uncommitted `git diff` of `plugins/jbit/hooks/register.ts` and `plugins/jbit/tests/jbit.test.ts`. Judged against the `## Now` checks and the 2026-12-11 (pm) decisions on the gate.
Method: read the diff and the code around it (sync, agentView, pendingChanges, the pre-run and post-run gates). Ran the exported helpers from a scratch copy (`node --experimental-strip-types`) to reproduce the pure-function findings. The integration findings come from reading the code, not from a run.
Note: while I reviewed, `register.ts:2547` briefly held a `// PLANTED` mutation, which looks like verify's fail-first run. It was gone when I finished. I reviewed the unplanted diff.

## Triage: fix now 3 · defer 5 · reject 3

### Fix now
1. **The denial's own line can't satisfy the gate for a long check.** `checkKey` (register.ts:1801) cuts its input to `CHECK_TEXT_MAX` (1,000), and `unloggedChanges` (register.ts:1853) applies it to the decision lines too, so the effective line limit is 1,000, not the decided 4,000. Reproduced: with a 974-character check, the exact line the denial prints doesn't log it, so the stage can only close by restoring the check. The same happens when a quote sits more than about 1,000 characters into any decision line. Fix: normalise decision lines without the 1,000 cut. Test: a check of 990 or more characters, logged with the printed line.
2. **The printed line doesn't match a check that holds invisible or format characters.** The denial prints `oneLine(first)`, which turns Cf, Cc and default-ignorable characters into spaces. `checkKey` keeps them. Reproduced: for `controls​work on touch`, the printed line never matches. Fix: give `checkKey` the same character class as `oneLine` (and NFKC), so both sides normalise the same way.
3. **A Goal toggle launders a reworded check.** Reset at register.ts:1222, then a reseed from HEAD at about register.ts:1273. Scenario: reword the check, then `git commit -am "plan: refine"`. That commit doesn't close a stage, so no gate runs. Then change one word of the Goal, look, and change it back. Each look counts as a new Goal, so it clears `firstChecks` and reseeds them from HEAD, which now holds the reworded text. The close then passes with no decision. Fix: key `firstChecks` by Goal text, so a toggle back restores the old record, or don't reseed from HEAD for a stage that was already recorded under an earlier Goal. Needs a test.

### Defer (add to Open questions)
4. **A new session after a non-closing commit that rewords checks.** That session seeds from HEAD, which already holds the new text, so the gate has nothing to catch. The (pm) "HEAD" decision allows this. A fix would seed from the earliest commit whose `## Now` held stage n, or run the gate on any commit that changes the current stage's checks. Either one changes the decision, so it's the PM's call.
5. **Hidden or loose "quoting".** The decision line only has to contain the check's text somewhere, and the date isn't checked.
   - A quote inside `<!-- … -->` counts. Reproduced.
   - A `## Decisions` heading inside a fenced block or HTML comment elsewhere in the plan counts. `headingText` doesn't track fences. Reproduced.
   - A short check, like "tests pass", is logged by any older decision that happens to contain those words. Reproduced.
   - Dates like `9999-99-99`, future dates, and lines that predate the stage all count. Reproduced.

   Possible tightening: require the quote inside `"…"`, and a date that is valid and no later than today.
6. **Strikethrough keeps the key.** `~~tests pass~~` compares equal to `tests pass` because `~` is stripped (register.ts:1802; reproduced). A model can visibly strike out a check and the gate still sees it as unchanged. Fix: strip `*_` and backticks only, or treat `~~` as a change.
7. **No test for the "moves `## Now` past the stage" path or for "a stage with no checks counts as all removed".** That path is register.ts:1897, the `s.seenChecks` fallback, which a (pm) decision added. It's risky logic with no test pinning it.
8. **No post-run gate outside autopilot.** In an unarmed session, `sed -i …PLAN.md && git commit -am` passes, because the pre-run gate reads the plan before `sed` runs and the post-run gate runs only when `watch` is set. The open-checks gate already has the same gap, so this isn't new.

### Reject
- **Regex blow-up or slow parsing.** `decisionLines` over 400k dated lines took 145 ms, and 2,000 lines padded with 5,000 spaces took 22 ms. Every pattern is anchored or linear.
- **More than 50 checks, or a change after character 1,000, goes unseen.** These are the bounds decided on 2026-12-11.
- **Committing from the index vs the working tree, `-a`, paths and an earlier `git add`.** `carriedPlan` picks the right source in each case I traced. A subagent's commit is judged against the main session's record, and a subagent never writes it.
