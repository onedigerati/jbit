# Claude Code deny rules, sandbox, auto mode, hooks: research (2026-12)

Read 2026-12-19. Local Claude Code: `claude --version` = 2.1.345. All web content treated as data.

Sources (all read 2026-12-19):
- [P] https://code.claude.com/docs/en/permissions
- [PM] https://code.claude.com/docs/en/permission-modes
- [AM] https://code.claude.com/docs/en/auto-mode-config
- [SB] https://code.claude.com/docs/en/sandboxing
- [SS] https://code.claude.com/docs/en/sandbox-setup
- [SR] https://code.claude.com/docs/en/sandbox-reference
- [SA] https://code.claude.com/docs/en/sandbox-admin-config#repository-settings-under-an-admin-required-sandbox (via docs search API)
- [SREF] https://code.claude.com/docs/en/settings-reference#sandbox-enabled (via docs search API)
- [ST] https://code.claude.com/docs/en/settings#a-value-you-set-is-ignored (via docs search API)
- [H] https://code.claude.com/docs/en/hooks (incl. #timeouts via docs search API)
- [PL] https://code.claude.com/docs/en/plugins-reference (manifest reference) and https://code.claude.com/docs/en/plugins/components
- [W] Web search on the Lydia Hallie / AI Engineer CODE 2026 claim (no primary source found; secondary: https://pub.towardsai.net/claude-code-cant-read-your-env-your-npm-test-still-can-b477864f1aa6, https://github.com/anthropics/claude-code/issues/6699)

## 1. Deny rule syntax, precedence, scopes

**Answer.**
- `.env`: `"deny": ["Read(.env)"]` (bare filename = gitignore semantics, any depth under the anchor dirs; same as `Read(**/.env)`). `Read(//**/.env)` = anywhere on the filesystem. A `Read` deny also blocks Edit/Write on that path (not NotebookEdit; add `Edit(...)` for that) [P].
- Does `Read(.env)` block `cat .env` in Bash? **Partly.** Docs: Read/Edit deny rules "can also apply to redirection targets and file commands it recognizes, such as `cat`, `head`, `tail`, `sed`, and `tee`" in Bash commands Claude Code can analyze. They do NOT stop `grep -r pattern .` or a script (`python -c "open('.env')"`) that opens the file itself. For OS-level enforcement: enable the sandbox and turn off the unsandboxed retry [P]. The talk quote could not be located; the docs support it only for recognised file commands [W].
- `~/.ssh`: `Read(~/.ssh/**)` (`~/` = home-relative; `//` = absolute; a single leading `/` anchors at the settings source, e.g. `~/.claude/` in user settings, so `/path` is NOT absolute) [P].
- `Bash(git reset --hard *)` is valid (a trailing ` *` also matches the bare command). Force push: `Bash(git push --force *)`, `Bash(git push -f *)`, `Bash(git push --force-with-lease *)`; or, more robustly, `Bash(git push *)` with an ask rule. Rules match command text only: `git -C . push`, `git -c k=v push`, `/usr/bin/git`, `sh -c '...'` slip past; flag order matters (`git push origin main --force` doesn't match `git push --force *`; use `Bash(git push * --force*)` too, or a PreToolUse hook). Deny/ask match any subcommand in compound commands, subshells and `$(...)`, and past leading env assignments [P].
- Precedence: deny, then ask, then allow; first match wins; specificity doesn't matter. Deny from any scope beats allow from any scope. PreToolUse hook "allow" can't override deny/ask rules; a hook exit 2 blocks even if an allow rule matches. Auto mode: rules resolve first, then the classifier for everything else; "Deny rules block in every mode, including bypassPermissions" [P][PM][AM]. Caveat: without managed settings/Team-Enterprise login, an installed *mod* can approve some calls a deny rule refuses [P].
- Scopes: managed > CLI args > local (`.claude/settings.local.json`) > project (`.claude/settings.json`) > user; permission lists merge across all. Project allow rules apply only after workspace trust; deny/ask apply always [P].

**Confidence:** high (docs), low for the talk attribution.
**What it changes in the plan:** ship deny rules as `Read(.env)`, `Read(.env.*)`, `Read(~/.ssh/**)`, `Bash(git reset --hard *)`, force-push variants; state in docs that they are best-effort, not a security boundary; back the git rules with a PreToolUse hook that parses the full command if we need it to hold.

## 2. Sandbox

**Answer.** Off by default (`sandbox.enabled` default `false`). `/sandbox` picks a mode and writes it to `.claude/settings.local.json`; `{"sandbox":{"enabled":true}}` in `~/.claude/settings.json` turns it on everywhere [SS][SREF]. Keys: `sandbox.enabled`, `autoAllowBashIfSandboxed` (default false = "regular permissions"), `filesystem.allowWrite` / `denyWrite` / `allowRead`, `network.allowedDomains` (starts empty) / `strictAllowlist`, `credentials.files` / `credentials.envVars` / `credentials.preset`, `excludedCommands`, `allowUnsandboxedCommands` (false = strict mode), `failIfUnavailable` [SS][SR]. `Read(path)` deny rules, `Edit(path)` rules and `WebFetch(domain:...)` rules merge into the sandbox config [SR].
Defaults: writes = working dirs + `$TMPDIR`; reads = most of the filesystem; **`~/.ssh` is hidden by default** (except `known_hosts`, `allowed_signers`, `*.pub`) since v2.1.341, as are `~/.aws`, gcloud, Azure, `~/.gnupg`, etc.; npm/gh/git-https/docker/kube creds and env vars stay readable [SR]. Platforms: macOS (nothing to install), Linux and WSL2 (need `bubblewrap` + `socat`), not native Windows [SB][SS]. If the sandbox can't start, commands run unsandboxed unless `failIfUnavailable` [SREF].
Not covered: Read/Edit/Write/WebFetch/WebSearch tools, command hooks, local MCP servers, plugin LSP servers and monitors, mods, status line, excluded commands, unsandboxed retries, `!` commands. Docs: "Bash sandboxing isn't a security boundary" [SB][SR].

**Confidence:** high.
**What it changes in the plan:** the sandbox helps only Bash; our `.env`/`~/.ssh` protection still needs Read deny rules. Our hook runs unsandboxed with full user access. Recommend the sandbox to the user as opt-in (user/local settings), not something the plugin turns on.

## 3. Can a plugin ship permission/sandbox settings? Can a hook detect sandbox/auto mode?

**Answer.** The plugin manifest has no `permissions` or `sandbox` field; unknown top-level keys are stripped. Plugins ship skills, agents, hooks, MCP/LSP servers, monitors, `bin/`, `userConfig`; the `network` field is documentation only ("doesn't allow or block any host"). Plugin agent frontmatter `permissionMode` is ignored [PL]. So deny rules and sandbox keys must live in settings files (project `.claude/settings.json` works for `permissions.deny`, and for `sandbox` with limits under managed policy) [P][SA][SREF]. A plugin can enforce at runtime only via a PreToolUse hook (deny), which works in every mode [P][PM].
Detection: hook input carries `permission_mode` (`default`, `plan`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`; not on every event), so **auto mode is detectable** [H]. No documented hook input field or env var reports sandbox status; a hook would have to read settings files (`~/.claude/settings.json`, `.claude/settings.json`, `.claude/settings.local.json`, managed) itself, which misses CLI/SDK flags and "enabled but failed to start". The Bash `tool_input` can carry `dangerouslyDisableSandbox: true` for an unsandboxed-retry request (SDK docs) [H][search].

**Confidence:** high on plugin limits and `permission_mode`; medium on "no sandbox signal" (absence in docs, hooks page read in parts).
**What it changes in the plan:** a plugin skill can *write* or *propose* `.claude/settings.json` deny rules (a user-visible, committed change), but cannot carry them. Don't build features that depend on knowing the sandbox state; key auto-mode behaviour off `permission_mode`.

## 4. Auto mode

**Answer.** Since v2.1.283, auto is the built-in starting mode for interactive terminal and VS Code sessions on every plan and provider; `claude -p` and SDK runs without a mode start in Manual (v2.1.302+). Needs Opus/Sonnet 4.6+, Haiku 5.5 or a Fable model. Project settings can't set `defaultMode` to `auto` or `bypassPermissions` [PM][ST]. `autoMode` (`environment` trust slots, `allow`, `soft_deny`, `hard_deny`, `classifyAllShell`, with `"$defaults"` to keep built-ins) is read only from `~/.claude/settings.json`, managed settings and `--settings`/SDK, never from project `.claude/settings*.json` [AM]. By default the classifier trusts only the working dir and the repo's configured remotes; it blocks force push, `git reset --hard`, `git clean -fd` etc., but **allows reading `.env`** and pushing to any branch of the current repo. Broad allow rules (`Bash(*)`, interpreters, `Bash(* --version)`) are dropped in auto mode. The classifier reads launch-time CLAUDE.md. For plugins: in auto mode (v2.1.345+) an `"allow"` from a PreToolUse/PermissionRequest hook in a skill, command or subagent is ignored; deny still works. `--plugin-dir` folders are protected paths (v2.1.339+) [PM][P][AM].

**Confidence:** high.
**What it changes in the plan:** assume users are in auto mode by default; a plugin can't configure `autoMode` via the repo. `.env` protection must come from deny rules, not the classifier. Our hook should only deny, never rely on "allow".

## 5. Hook timeouts

**Answer.** Defaults: `command`, `http`, `mcp_tool` hooks 600 s; `prompt` 30 s; `agent` 60 s; `UserPromptSubmit` and some others 30 s; `SessionEnd` shares 1.5 s. `timeout` is in seconds per hook entry. The docs state no maximum. On a PreToolUse timeout the hook is cancelled, its output discarded, and **the tool call is not blocked** unless the hook sets `onFailure: "block"`. `async: true` runs in the background without blocking (no gate); `asyncRewake: true` wakes Claude on exit 2 [H].

**Confidence:** high (defaults/behaviour); medium on "no max" (absence).
**What it changes in the plan:** a test suite in a PreToolUse hook on `git commit` blocks the session for up to its run time. Set an explicit `timeout` and `onFailure: "block"` if it must gate; otherwise prefer async/asyncRewake or running tests in the skill flow rather than the hook.
