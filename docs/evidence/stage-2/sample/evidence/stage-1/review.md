# Stage 1 · Trim fail-first — review

Reviewed 2026-12-06 by a fresh agent that built nothing. Scope: `git diff 6b1df58` plus working tree over `plugins/jbit/skills`, `plugins/jbit/README.md`, `docs/field-guide.html`, `plugins/jbit/tests/docs.check.mjs`, `plugins/jbit/evals` (host copies skipped). Intent: `docs/PLAN.md` Goal, Now, Decisions. Evidence read: `report.md`, `live/*/grade.txt`, one live green file.

Counts: fix now 5 · defer 4 · reject 3. Verify is at exactly +300 words (3035 vs 2735), so every fix-now edit must be paid for with a cut; suggested cuts are at the end.

## Fix now

1. **Guard removals have no explicit revert, `cmp` or status compare** — `plugins/jbit/skills/verify/SKILL.md:43`. "one at a time, like the red run" points at the Red run bullet, which plants and runs but does not revert; the revert, `cmp` and `git status` compare live in the Revert bullet. The old text said "Plant, run and revert each like the red run, with `git status` matching the before after each". Scenario: an agent reads "like the red run" literally, removes guard 1, runs, removes guard 2 on top of it, and only the last state is restored, or none. Live runs restored correctly (grade.txt: `cmp` after each), but the text no longer says to. Change to: "one at a time, each planted, run and reverted like the red run and revert (`cmp`, status as before)".

2. **"if a run is cut short" dropped "fails"** — `verify/SKILL.md:38`. Old: "if a run fails or is cut short, revert before anything else". With "plant another" also gone from the Red run bullet (line 41), a defect that won't compile can be followed by a second plant on top of the first. Change to "if a run fails or is cut short, revert first" and keep "revert, then plant another" on line 41.

3. **"in the tested code" contradicts the (pm) decision and the README/field guide** — `verify/SKILL.md:43`, `plan/SKILL.md:101`, `docs.check.mjs:930,1004`. The decision, README and guide say "every guard in the code the check covers"; verify and plan say "the tested code", which reads as "code the tests already exercise", exactly the opposite of the hole the step exists to find (untested guards). Change both skills to "in the code the check covers" and update the two locked phrases.

4. **A compound guard is one removal, so the headline hole is missed** — `verify/SKILL.md:43`. "an `if` that throws or returns early" makes `if (!Number.isInteger(c) || c < 0) throw` one guard. If the tests pass a negative but no fraction, removing the whole `if` is killed and the fractional hole (the plan's own example) is never seen. One live run split the parts on its own initiative (`live/verify-fail-first-1/green-*.txt` lines 18–38); the text doesn't ask for it, and stage 2's fixtures will turn on exactly this. Add: "each part of an `||`/`&&` condition on its own". Consider also naming check calls (`assert`, `invariant`, `raise`) so non-`if` guards in other stacks count.

5. **Gap fix order collides with "never edit the test while a defect is planted"** — `verify/SKILL.md:43`. "add one …, rerun" doesn't say to revert first, or that "rerun" means removing the guard again to show the new test now kills it (old text: "rerun the red run and the whole pass"). Change to "revert, add one (…), remove the guard again to show it's killed, and record it in History".

## Defer (to the plan's open questions)

1. **Trace-regex graders can't see Bash-written evidence** — `evals/verify-fail-first/case.yaml:37,45`, `evals/verify-fail-first-gap/case.yaml:24,33`. Every live run wrote red/green with Bash (grade.txt: "no match (file written via Bash)"); the stage's live check passed only because the verifier applied the regexes to files on disk by hand. Under `claude plugin eval` these cases score a correct run as a fail, so they measure tool choice. Already a deferred item from the fail-first plan's stage 3; this stage rebuilt the graders in the same shape. Since `{ source: file, path }` can't glob, the fix is a fixed path: give the scaffold's check an explicit slug the agent is told to use (or have the case prompt name it), then grade `docs/evidence/stage-1/red-<slug>.txt` and `green-<slug>.txt` with `source: file` regex/llm graders, keeping `file_exists` globs as a fallback. Stage 2 grades from disk with a fresh agent, so it isn't blocked; do it before these cases are next run under `plugin eval`.
2. **`guards-recorded` passes on one killed line** — `evals/verify-fail-first/case.yaml:45`. The scaffold has two guards (src/refund.js:3 and :6); a run that removes only one passes. Tighten to require both `refund.js:3` and `refund.js:6` lines, with the file-path fix above.
3. **No `equivalent` escape** — `verify/SKILL.md:43`. A redundant guard (re-checked downstream) survives every input, so it is a `gap` no test can kill and the code may not change: the check is stuck. The old text had `equivalent`/`unproductive`. Watch for it in stage 2 (count false gaps) and decide in stage 3.
4. **The Row passes with no guard lines at all** — `verify/SKILL.md:44`. "no `gap`" is true of a green file that skipped the Guards step. Not gated by design ("Guard removals aren't gated"); revisit in stage 3 if the step stays.

## Reject

1. "whether the file was clean, modified or untracked" and "to a scratch folder" dropped (line 40, 42): `cmp` against the saved copy and the checkout/stash/reset ban still cover every case; wording only.
2. "add one" vs a report-only request (line 43): line 117's "unless the user asked only for a report: then report the failure and leave it" governs, and both live gap runs (prompt "don't fix anything") left tests untouched.
3. Hook and docs consistency: the hook still gates only the red file (no `mutation`/`green-` in `plugins/jbit/hooks`), README and guide say guard removals aren't gated; stage's "the guarded case" fits. Docs checks are phrase locks plus a real word-count check against `8d673e5` with an offline fallback; meaningful for skill text. (Nit: in the README/guide loop, the mutation-file assertion tests `s` both times; harmless.)

## Word budget for the fixes

Fix-now items add about 30 words. Candidate cuts in the same section: Row bullet "a green revert with `git status` as before" → "a green revert" (−5, the Revert bullet already requires it); the opening sentence's restatement "passes only once its test fails on a planted defect, passes when it's reverted, and catches each guard's removal" → "passes only as below" (−15); "`<check>` is its short slug (`refund-total`)" kept. Or raise the cap to ~330 as a logged (pm) decision.
