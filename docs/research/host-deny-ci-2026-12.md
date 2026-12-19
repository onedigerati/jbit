# Host deny rules and sandboxes; waiting on CI from an agent (research, 2026-12-19)

Scope: two questions for the next plan. A: what each other host offers in place of Claude Code's committed deny rules and OS sandbox. B: how an agent can wait on CI robustly, and what Claude Code's own PR features do. Earlier notes (`codex-cli-2026-11.md`, `copilot-cli-2026-11.md`, `antigravity-*-2026-11.md`) were read first; this file fills gaps only. Local sources are the installed CLIs: Codex 0.177.1, Copilot CLI 1.0.129, gh 2.46.0 (Ubuntu package, older than the online manual). Web text was treated as data.

---

## A1. OpenAI Codex CLI

**Answer.**
- **Committed deny for commands: yes, if the project is trusted.** Exec-policy rules are `.rules` files in a `rules/` folder of any active config layer. A repo can commit `<repo>/.codex/rules/*.rules`, but they "load only when the project `.codex/` layer is trusted". Syntax is `prefix_rule(pattern=["git","push"], decision="forbidden", justification=...)`, with decisions `allow`/`prompt`/`forbidden` and "forbidden > prompt > allow". Plain `&&`/`||`/`;`/`|` chains in `bash -lc` are split and checked command by command; scripts with redirects, substitution, variables or control flow are judged as one invocation. Test a file with `codex execpolicy check --pretty --rules <file> -- <cmd>`. Note: rules govern commands "outside the sandbox", i.e. what needs approval. They are not a read filter.
- **Committed deny for reads (.env): yes, also trust-gated.** A project `.codex/config.toml` loads only when the project is trusted. Permission profiles `[permissions.<name>.filesystem]` take path/glob keys, and `"deny"` denies reads, for example `"**/*.env" = "deny"`. `default_permissions` selects the profile; it is not to be combined with `sandbox_mode` / `[sandbox_workspace_write]`. The docs give no `~/.ssh` example; an absolute or home path key is plausible but unconfirmed.
- **Sandbox.** `sandbox_mode` is `read-only` | `workspace-write` | `danger-full-access`. `approval_policy` is `on-request` | `never` | a granular table (`untrusted` is unsupported, `on-failure` deprecated). `codex exec` defaults to read-only. In workspace-write, `.git`, `.codex`, `.agents` and `.aws` under a writable root stay read-only, so destructive git that writes `.git` fails in the sandbox.
- **Detect sandbox: partly.** The binary contains `CODEX_SANDBOX` and `CODEX_SANDBOX_NETWORK_DISABLED`. The second is set for sandboxed shell calls without network (source commit #879). Neither is in the official docs. A local `codex sandbox linux -- env` probe panicked on this WSL2 machine, so this is not observed.

**Sources.** learn.chatgpt.com/docs/agent-configuration/rules (redirect from developers.openai.com/codex/rules), read 2026-12-19; learn.chatgpt.com/docs/config-file/config-reference (first 100k chars), read 2026-12-19; learn.chatgpt.com/docs/agent-approvals-security.md, read 2026-12-19; GitHub issues openai/codex #10390 and #13373, and a mirror of commit #879 (search results only), read 2026-12-19; strings in the local Codex 0.177.1 binary, 2026-12-19; `codex-cli-2026-11.md` §6, read 2026-12-19.

**Confidence.** High: rules syntax, the trust gate, modes. Medium: read-deny profiles (doc only, untested). Low: the env vars for detection.

**What it changes in the plan.** JBIT can ship `.codex/rules/jbit.rules` (forbid `git push --force`, `git reset --hard`, `git clean`, `rm -rf`) and a profile that denies `**/.env*`. Both are dead until the user trusts the project, so a doctor check must report trust. Sandbox detection should not rely on env vars. Use a behavioural probe instead, such as a write outside the workspace or a read of a denied path, run from a hook or skill.

## A2. GitHub Copilot CLI

**Answer.**
- **No committed permission deny list.** `--deny-tool` / `--allow-tool` take `kind(arg)` patterns: `shell(git push)`, `shell(git:*)`, `write(path)`, `read(path)` (relative paths match trailing components, so `read(.env)` matches any `.env`), `url(...)`, `memory`, `<mcp>(tool)`. "Deny rules win over every allow, including --allow-all-tools." They "last for that run". Saved approvals go to `~/.copilot/permissions-config.json`, which is per user and per location. Repo `.github/copilot/settings.json` exists, but the help lists no permission-rule keys. `deniedUrls` is the only deny-list setting, and `permissions.disableBypassPermissionsMode` blocks YOLO.
- **Committed route = hooks.** Repo hooks in `.github/hooks/*.json`, and also hooks from `.claude/settings.json`, can deny via preToolUse. They need a trusted folder; `trustedFolders` is in `~/.copilot/config.json`.
- **OS sandbox: yes, off by default.** Enable it with `/sandbox enable`, `--sandbox` or `sandbox.enabled`. Shell commands run in MXC (bubblewrap on Linux, Seatbelt on macOS). Built-in file edits are not OS-sandboxed. `sandbox.userPolicy.filesystem.deniedPaths` (globs allowed) can deny `~/.ssh` and `.env` for sandboxed commands. Whether repo settings may set `sandbox.*` is not stated. The environment is inherited apart from a blocklist.
- **Detect sandbox:** no env var is documented. `/sandbox policy`, `footer.showSandbox` and `/sandbox enable session` (a host-support check) are for people, not for the agent.

**Sources.** `copilot help permissions`, `copilot help sandbox`, `copilot help config`, `copilot help environment` (CLI 1.0.129), read 2026-12-19; docs.github.com/en/copilot/reference/cli-command-reference (first 100k chars), read 2026-12-19; `copilot-cli-2026-11.md` §hooks, read 2026-12-19.

**Confidence.** High: flag syntax and sandbox facts (local help). Medium: that repo settings cannot carry permission rules (absence of evidence).

**What it changes in the plan.** On Copilot, the committed guard has to be JBIT's preToolUse hook, which fails closed on a crash, plus documented `--deny-tool` flags for headless runs. JBIT can recommend `sandbox.enabled` and `deniedPaths` in user settings but cannot enforce them from the repo. Detection works only by probe.

## A3. Google Antigravity CLI (`agy`)

**Answer.**
- **Deny rules exist** as `permissions.{allow,ask,deny}` with `read_file(path)`, `write_file`, `command(...)`, `read_url`, and so on. Deny beats ask beats allow. A probe saw a deny hold under `--dangerously-skip-permissions`. Denying `read_file` also blocks `write_file`. Under the sandbox the docs say to use absolute paths or `*`, and `~` expansion is not documented.
- **Not committable.** The docs place the lists in global `~/.gemini/antigravity-cli/settings.json`. No workspace file is documented; `--settings` applies per run. The committed route is `.agents/hooks.json` (PreToolUse deny), which loads only for a trusted workspace.
- **Sandbox:** on Linux, `auto` mode or `--sandbox` uses namespaces with no network, and `.env` and `~/.git-credentials` are blocked.
- **Detect:** the status line JSON carries `sandbox.enabled`, which follows the flag. No env var is documented for commands.

**Sources.** antigravity.google/docs/permissions.md, read 2026-12-19; `antigravity-hooks-2026-11.md` §5, `antigravity-headless-2026-11.md` §2–3 and `antigravity-spike-2026-11.md` §9–10, read 2026-12-19.

**Confidence.** High on rule syntax. Medium on "no workspace-level rules" (docs silent).

**What it changes in the plan.** The guard is the hook, as on Copilot. `read_file`/`command` denies go in install docs as an optional user-level step. A sandbox check can read `sandbox.enabled` from status-line input or probe.

## B1. Waiting on CI with gh

**Answer.**
- **`gh pr checks [--watch] [--fail-fast] [-i N] [--required] [--json ...]`.** Exit 0 when all pass, 8 when checks are pending (documented), 1 on failure. The generic code 1 covers "fails for any reason", so failing checks and errors can't be told apart. `--watch` blocks until all finish. `--fail-fast` exits on the first failure. `-i` defaults to 10s. `--required` shows required checks only. The `bucket` JSON field gives `pass|fail|pending|skipping|cancel`. **No checks reported** (no workflows, or checks not yet registered just after a push) exits non-zero with "no checks reported". `gh pr view --json statusCheckRollup` returns `[]` there and is the safer probe.
- **`gh run watch <run-id> [--exit-status] [-i N, default 3] [--compact]`.** Without `--exit-status`, it exits 0 even when the run fails. It needs a run id (interactive picker otherwise), and it polls. It does not work with fine-grained PATs (no `checks:read`). The online manual also mentions `gh event listen` for push-style waiting; the local gh 2.46 lacks it.
- **Logs:** `gh run view <id> --log-failed` (failed steps only), `--job <id> --log`, `--exit-status`.
- **Timeouts:** gh has no timeout flag. Wrap the call in `timeout <secs> gh pr checks --watch --fail-fast`; exit 124 means it timed out. After a push, retry for "no checks reported" briefly before concluding there is no CI.

**Sources.** cli.github.com/manual/gh_pr_checks, gh_run_watch, gh_help_exit-codes, read 2026-12-19; local `gh pr checks --help`, `gh run watch --help`, `gh run view --help` (2.46.0), 2026-12-19; electron/electron PR #49630 via search (no-checks exit), read 2026-12-19.

**Confidence.** High: flags, exit 8, `--exit-status`. Medium: exit 1 on failure and the no-checks case (secondary source).

**What it changes in the plan.** A CI-wait helper should: (1) poll `gh pr view --json statusCheckRollup` until it is non-empty or N minutes pass ("no CI", not a failure); (2) `timeout T gh pr checks --watch --fail-fast -i 15 [--required]`; (3) read the outcome from `--json name,bucket`, not the exit code; (4) on fail, `gh run view <id> --log-failed | tail`. Pin with tests using a fake `gh`.

## B2. Claude Code auto-fix and "merge when ready"

**Answer.**
- **Auto-fix pull requests** (cloud sessions): it needs the Claude GitHub App. Turn it on with the `/autofix-pr` command on the PR branch (it detects the PR via `gh` and spawns a cloud session), the ⋯ menu in the Changes card, or by asking. Claude gets PR events (CI failures, review comments), pushes clear fixes, asks about ambiguous ones, and replies under the user's name, labelled. It can't see base-branch conflicts. It is unavailable where PR Steward is active.
- **`/ship` and `/steward`** (local, Claude Code ≥ v2.1.333 for GitHub, gh ≥ 2.63): `/ship` opens the PR, runs `/code-review`, then a "watch". `/steward` starts only the watch. The watch fixes failing checks (it reads Actions logs and re-runs failed jobs), conflicts and comments, and ends after merge, close or 7 days. **There is no "merge when ready" feature.** "Merge it yourself", and during a watch Claude Code blocks merge, approve, auto-merge and force-push. A `Bash(git push *)` deny rule stops a watch from starting. GitHub's own auto-merge can still merge once checks pass.

**Sources.** code.claude.com/docs/en/claude-code-on-the-web.md §Auto-fix pull requests, read 2026-12-19; code.claude.com/docs/en/ship.md, read 2026-12-19.

**Confidence.** High (official docs).

**What it changes in the plan.** Don't build a JBIT auto-fix loop for Claude Code. Point to `/steward` or `/autofix-pr` there, and keep the gh-based wait helper for the other hosts and for stage verification. JBIT's deny rule on `git push` would block `/ship` watches; document that trade-off. Merging stays the user's step, which matches CLAUDE.md's "stop before outward steps".
