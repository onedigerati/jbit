# Stage 2 · Plan page and verify — review

Two fresh reviewers (Agents: wide): one on correctness, one security pass (risk: user input). 10 findings: 6 fix now, 2 deferred, 2 rejected. The verifier's guard step added one more fix: a redundant guard.

## Fix now
1. The committed plan page is stale: verify writes `index.html` during the last stage, but the stage is ticked and its decisions logged afterwards, at commit. `jbit:stage` now re-runs `report.mjs plan` right before the last stage's commit.
2. Under `Agents: wide` the main session writes `report.md` from the verifier's rows but was never told to render it. `jbit:stage` now runs `report.mjs stage` whenever it writes `report.md`.
3. Security: repeated stage numbers in `## Stages` re-render one large report each time (200 × a 2 MB report ran out of memory). Repeats are dropped, and stages and rows per report are capped.
4. Indented sub-items in `## Stages` were parsed as stages. Now only top-level lines count.
5. A text proof the report marks `(local)` (git-ignored) was still inlined into the page, which is committed. Now it's linked but not inlined.
6. The Copilot and Codex report-script lines didn't repeat "never a path inside the project".
Also from the guard step: `evidenceFile`'s redundant `r &&` is removed, and two tests that ran in the repo root now run in a temp folder (with a guard removed, one wrote `docs/evidence/index.html` into the repo).

## Deferred
- Nested lists in Decisions render flat (cosmetic).
- A line of 2 million `[` takes about 4 s (`matchLink` scans up to 1,000 characters per `[`): slow, not a hang.

## Rejected
- Linking a stage's own `report.html` (both reviewers): it is the script's own output, and the one `.html` the pages link by design; anything able to plant it could rewrite `index.html` too.

## Held up
Escaping everywhere (title, Goal, stage names and summaries, decisions, open questions, report cells); link rebasing (`./../docs/evidence/../evidence/…`, `evidence/../../x`, encoded escapes, symlinks, schemes, absolute paths, `.html` targets, symlinked stage folders); the stage path's earlier fixes after the refactor; byte-identical host copies; no way for report text to reach the shell command line; archiving keeps links working.
