# Stage 1 · review

Two fresh reviewers worked in parallel (Agents: wide): one on correctness, one with the security lens (risk: user input). The main session checked each finding against the code before triage.

Fix now (all fixed in round 1, with tests, re-verified in [report.md](report.md)):
- Security: any `.git` counted as the git top, whoever owned it, so a planted `/tmp/.git` with a marker and `node_modules` would widen the lookup for a project under `/tmp`. Now a `.git` or marker counts only when the current user owns it (POSIX).
- Security: a `node_modules` that is itself a link widened the allowed folder to its target. It's now dropped.
- Tests missing for boundaries: the `node_modules-evil` sibling prefix, `main` pointing out of the package via `..`, a linked `node_modules`. All added, and the builder confirmed each one fails when its guard is removed (except the linked-`node_modules` filter, which the real-path check already covers).
- Correctness: `workspaces: []` counted as a marker (the research note requires a non-empty array). Now it needs a non-empty array; `pnpm-workspace.yaml` must also be a file.
- Correctness: the walk started from the path as typed, so a project reached through a symlink missed its repo. It now starts from the real path.
- Tests: the `NODE_PATH` test passed on code that honoured `NODE_PATH`; it now points `NODE_PATH` into an allowed folder, so it fails there. Also added: the project as its own workspace root, and the app's own Playwright winning over the root's.

Defer (in the plan's open questions):
- Only Playwright's entry is bounded: its own `require` chain resolves normally (this was true before this plan).
- The cache branch's `startsWith(lib)` has no real path or separator (JBIT's own folder, low risk).
- A `package.json` with a byte order mark quietly isn't a workspace root (stage 2's messages could name it).

Reject:
- Swapping a link between the check and the `import()`: whoever can write the project's `node_modules` already controls project code.
