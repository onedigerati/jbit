# Stage 4 review: All four hosts

Reviewer: a fresh agent that built none of stage 4. Scope: the uncommitted diff on b3d3110 (the 2.3.0 bump, a new substitution in three `capability.json` files, the regenerated Copilot, Codex and Antigravity packages, two new parity scenarios, and the Claude mock's index read and pinned clock). Risk line: user input. The security lens was applied.

## How it was checked
- `node hosts/build.mjs <host> --check` for copilot, codex and antigravity: all report "up to date" (29, 32 and 32 files).
- Each host's `scripts/hooks/register.ts` and `skills/verify/scripts/capture.mjs` were diffed against `plugins/jbit/`: they are byte-identical. The Progress line parser, the check-change gate (`unloggedChanges`, `decisionLines`, `carriedPlan`) and capture's step validation are all present and unchanged on every host. The diff doesn't touch `hosts/*/map.mjs`, `handler.mjs` or `hosts/core/`, so no host-specific shim was added in front of the gate.
- Version strings: all eight carriers read 2.3.0 (`plugins/jbit/.claude-plugin/plugin.json`, the three hosts' plugin.json and GENERATED.json, `.github/plugin/marketplace.json`, and the field guide's header and footer). Nothing outside archived evidence still says 2.2.0.
- Host parity (`node --test 'hosts/**/*.test.mjs'`): 233 pass. Claude parity (`node hosts/parity/run-claude.mjs`): 26 pass. Docs check: green.
- Mutation tests, run in a scratch clone with the packages rebuilt each time:
  - A. No decision ever counts (`logged = []`): the "passes once a dated decision quotes" scenario fails on Copilot, Codex, Antigravity and Claude.
  - B. The gate is off (`return []`): the "is denied, naming the check" scenario fails on all three command hosts.
  - D. `carriedPlan` reads `HEAD:` instead of the index: the deny scenario fails on all three command hosts. The index read matters, and the real-git hosts guard it.
  - E. The "after today" filter is removed: no parity scenario fails. Only the unit test `comments, fenced code, future dates and impossible dates log nothing` (`plugins/jbit/tests/jbit.test.ts:7773`) catches this.
  - With the clock left unpinned, Claude's "passes" scenario fails. The pin is needed: `mock.clock` starts at epoch 0, which falls in 1969 in local time, so every dated line counts as future.

## Findings

### Fix now
None.

### Defer
1. **No parity scenario covers the future-date filter.** `hosts/parity/scenarios.mjs:50-63` and `hosts/parity/claude.test.ts:15`. Pinning Claude's clock is correct, but no host scenario asserts that a decision dated after today is ignored. Mutation E passes all parity tests. Failure scenario: a host clock adapter that returned a wrong or zero time would go unnoticed per host. Today only the shared unit test guards the logic. Suggested fix: add a scenario whose decision is dated 2999-01-01 and expect a deny. Confidence: high that the gap exists, low that it matters (all hosts run identical gate code).
2. **The parity scenarios only exercise the HEAD fallback for first-seen checks.** No user step comes before the commit in `hosts/parity/scenarios.mjs:50-63`, so `first` comes from `committedChecks(HEAD)` (`plugins/jbit/hooks/register.ts:2029`), never from the session's stored first-seen record. That record persists differently on each host (the engine's dataDir on command hosts, the mock store on Claude). Failure scenario: a host that lost `firstChecks` between hook processes would launder a check that was reworded and committed earlier in the session, and no parity test would notice. Confidence: medium.

### Reject
- **The resume substitution changes meaning** (`hosts/{copilot,codex,antigravity}/capability.json`, the new line). It narrows "worktrees under `.claude/worktrees/`" to "worktrees on `worktree-agent-*` branches". Those hosts create no builder worktrees ("No worktree isolation"), so the step stays scoped to builder leftovers. A worktree off that pattern (for example a detached Codex app worktree) falls into "the user's" pile, which is the safe direction. "Remove or merge nothing without the user's go, under autopilot too" is unchanged on all three hosts (resume SKILL.md:31). The build fails on a substitution that matches nothing (`hosts/build.mjs:48`), so source drift can't silently drop it.
- **The index mock isn't faithful to git** (`hosts/parity/runner.mjs:136-140`). `:<path>` now reads the index and any named ref reads HEAD's tree. Every `git show` form the hook uses (`:path`, `HEAD:path`, `<sha>:path`) is covered, and the fixture has a single commit. Unused forms (`:0:path`, paths containing `:`) would be misread, but nothing calls them.
- **Backdated decision lines (the LOGGED line is dated 2020-01-01) are accepted.** This is by design: the gate demands a dated, quoted line, not a date after the check first appeared. An agent could equally write today's date.

## Counts
Fix now 0 · defer 2 · reject 3.
