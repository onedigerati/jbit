# Stage 1 review · Fail-first skills

Reviewed 2026-12-06 by a fresh-eyes agent that wrote none of it. Change: `git diff 8d673e5 -- plugins/jbit/skills plugins/jbit/README.md docs/field-guide.html plugins/jbit/tests/docs.check.mjs`. Intent: `docs/PLAN.md` Goal, Now, Decisions; `docs/research/mutation-operators-2026-12.md`, `docs/research/mutation-tools-2026-12.md`. Live run: `docs/evidence/stage-1/live/`.

Counts: fix now 5 · defer 2 · reject 4.

## Fix now

1. **The revert misses the normal case: uncommitted or untracked code.** `plugins/jbit/skills/verify/SKILL.md:40-42`. Verify runs before the stage commits (`stage/SKILL.md:35,44`), so the code under test is usually modified or untracked, not clean. For an untracked file `git diff -- <file>` is empty and `git checkout -- <file>` errors, so the "matches the saved diff" check passes trivially and nothing guarantees the defect comes out. For a modified file, the red file's "planted edit as a short diff" taken with `git diff` also carries the whole uncommitted stage diff. The live run didn't test this: its `refund.js` was committed (`6a8c84e`) before verify ran. Confidence: high.
   Change it to: **Before.** "Record `git status --short`, and copy the file you'll plant in to a scratch folder outside the repo." **Red run:** "the planted edit as `diff -u <copy> <file>`". **Revert:** "Copy the saved file back, and confirm with `cmp <copy> <file>` that it matches byte for byte, whether the file was clean, modified or untracked." Keep the never-`checkout .`/`stash`/reset sentence.
2. **"Never touch the test" contradicts how a `gap` gets fixed.** `verify/SKILL.md:38` and `:52`. Line 52 says a `gap` fails "until a test kills it", and lines 20 and 127 say to fix a failure openly. The live verifier added a test to close a gap, which is the right move but breaks the literal rule. Confidence: high.
   Change line 38 to: "Never edit the test while a defect is planted." Add to line 52: "Fix a `gap` like any failing check: add a test that kills it (never change the code to suit the mutant, never weaken a test), then rerun the red run and the whole pass, and record the gap and its fix in History."
3. **Verify's own evidence writes change `git status`.** `verify/SKILL.md:40,42` and the mutation bullet. Writing `red-`/`green-` files can create `?? docs/evidence/stage-<n>/`, so "matches the before" either fails falsely or teaches the agent to wave off status differences. The live run dodged this by running `mkdir` before recording status. Confidence: medium.
   Change it to: "compare `git status --short -- . ':!docs/evidence'`" (one pathspec, used everywhere status is compared).
4. **A defect that breaks the build counts as red.** `verify/SKILL.md:41` and the mutation result. A syntax or type error exits non-zero and "kills" a mutant without testing anything. Confidence: medium.
   Add: "It counts only when the check's test fails on an assertion; a defect that won't compile or load proves nothing, so plant another."
5. **Missing pieces from the decisions.**
   - `verify/SKILL.md:53` omits the decision that `mutant` (Ruby) needs the user's word on its licence. Add: "`mutant` is paid for closed-source use: run it only with the user's word on its licence."
   - `plugins/jbit/README.md:247` lists the red and mutation files but not `green-<check>.txt`, which the `(pm)` decision added and verify links. Add it, and add a docs-check phrase for it.

## Defer

- **No recovery if a session dies with a defect planted.** "Revert before anything else" (`verify:38`) works only while the agent is alive. `jbit:resume` doesn't look for a planted defect. With fix 1's saved copy kept at a known path, resume could compare and restore. This belongs in the plan's open questions.
- **"Editing one line" (`verify:41`) is too narrow for a removed guard.** The mutation pass plants "like the red run", but removing an `if` block spans several lines. Loosen it to "one small edit". Defer: this is wording, and the operators make the intent clear.

## Reject

- **The in-place mutation tool almost never runs, because the tree is dirty at verify time.** That's intended: the text falls back to hand-planting, which is safe.
- **`git stash` at `verify:16` versus the new "never `git stash`".** They cover different steps: baseline comparison versus a planted defect. Fix 1's copy-aside makes the mix-up harmless.
- **README and guide claim the gate is shipped.** They don't. Neither mentions the hook, and the docs check guards against it.
- **The docs tests only pin phrases.** That's appropriate for skill text, and the live run covers behaviour. The negative regex for gate claims is narrow but adequate.
