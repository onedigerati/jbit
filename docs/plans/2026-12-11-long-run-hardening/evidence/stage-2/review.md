# Stage 2 review: Smoke and resume

Reviewer: a fresh agent that built none of stage 2, run as `jbit:review` on `git diff f1e9509..HEAD` (skills stage, resume, autopilot, plan; README; field guide; docs.check.mjs; `parsePlan` and its tests). The reviewer was itself the fresh agent, so it did not start another one. Security lens applied (risk: user input, the `Progress:` line).

How it was checked: read the diff and `parsePlan` (register.ts:173-231). Probed `parsePlan` with a scratch script (node --experimental-strip-types) on these variants: bold, bullet, fullwidth colon, Cyrillic-o, quoted, fenced and CRLF Progress lines. Ran the trigger command from the quick check on this repo. Docs check: 71 pass, 0 fail.

Counts: fix now 2 · defer 4 · reject 3

## Fix now

1. **A Progress line in markdown form hijacks the stage number.** register.ts:18 (`/^\s*Progress:/i`) and stage/SKILL.md:33 (no form or placement given). Scenario: an agent writes `**Progress:** stage 2 built; next: stage 3` or `- Progress: …` above `Stage 2 of 4 · …`. That line is not set aside. It becomes `stage.key`, and `stage.number` reads 3, so the check gates track the wrong stage. Reproduced: the key reads `"**Progress:** stage 3 next"` with n=3. The same happens with the fullwidth colon and the Cyrillic lookalike, but those are hostile text, which any free line in `## Now` already is. Fix: accept an optional `- `/`* `/`> ` and `**`/`__` around the label, add these cases to HOSTILE_PROGRESS, and have stage's text say "a plain `Progress:` line, below the stage line". Confidence: high.
2. **Resume's leftover listing covers every branch and worktree, not only the builders'.** resume/SKILL.md:16,31. `git branch --no-merged` lists the user's own WIP branches, and `git worktree list` lists the main and personal worktrees. Scenario: autopilot is armed and resume "carries on". It then acts on "an unmerged branch with commits, review it, then merge it", which merges the user's unrelated feature branch into main. Or "a merged branch or a clean worktree on one, delete it" removes the user's `main` worktree while they sit on a feature branch. Also, `git status --short` doesn't show ignored files (.env, local data), so a "clean" worktree can still hold the only copy of something. Fix: scope the listing to builder worktrees and branches (`.claude/worktrees/`, `worktree-agent-*`), report everything else without acting, and remove nothing without the user's go. Confidence: high.

## Defer (to open questions)

3. **CRLF plans lose their Mode line and every check.** register.ts:189,210. The pre-existing regexes use `(.*)$`, which doesn't match `\r`. Scenario: a Windows checkout with autocrlf. The Mode line is undefined and the checks are `[]`, so the close gate sees no checks. Reproduced. The Progress handling itself is CRLF-safe. Not stage 2's change.
4. **Resume now runs code before the user's go.** resume/SKILL.md:17. Scenario: a cloned hostile repo with a committed `docs/evidence/stage-1/report.md` and later commits. Resume runs at session start and executes whatever `CLAUDE.md` calls its quick test command. This is consistent with stage and verify, which already run the project's tests, and with CLAUDE.md already being loaded as instructions. It is not consistent with how JBIT treats the `JBIT models:` line in CLAUDE.md (it waits for the user's word), and resume used to be read-only until the go. The plan's check requires the run, so this goes to the user: ask first on a session's first resume, or run only the suite.
5. **The quick check fires after every worktree merge.** stage/SKILL.md:14. `git log -1 -- 'docs/evidence/stage-*/report.md'` finds the branch commit, so the merge commit after it counts as a landed commit. On this repo it lists `171ee68 Merge …`. Scenario: under `wide`, every stage re-runs the suite at its start. Only time is lost.
6. **`Plan.progress` is never read.** register.ts:72,229. The line is also stripped from the `now` that rides in each request. Scenario: after compaction, the hook's context lacks the Progress note. Resume reads the file, so nothing breaks, but the field is dead code.

## Reject

7. **A Progress line inside a code fence is set aside.** Harmless: fenced lines in `## Now` were already read as plain lines, and setting one aside hides nothing a gate relies on. The fenced `Mode: paused` stays unread, and the real Mode line still wins.
8. **`Progress:` mid-line, a check whose text starts with "Progress:", and case.** Not set aside: the `^\s*` anchor needs `Progress:` at the start of the line, a check starts with `- [`, and `/i` matches how Mode and Agents are read.
9. **Hiding a check by prefixing it with `Progress:`.** The check disappears, and the stage 1 check-change gate catches the removal. The test at jbit.test.ts covers the close with an unticked check.
