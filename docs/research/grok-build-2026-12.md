# Grok Build (`grok`): install, extensibility and hooks (research, 2026-12-20)

Desk research only. Nothing was installed and `grok` was never run. All sources were read on 2026-12-20.

**Sources and how far to trust them.** The live docs are at `docs.grok.com/build/...`; `docs.x.ai/build/...` now 301-redirects there. They describe features but leave out most hook detail. The public source repo `github.com/xai-org/grok-build` (Apache-2.0, Rust, described as "SpaceXAI's coding agent harness and TUI") ships the full user guide inside `crates/codegen/xai-grok-pager/docs/user-guide/`. That guide is much more detailed, but its last sync was on **2026-09-29** (SOURCE_REV `559751f…`), so it may lag the shipped binary by almost three months. Where the two disagree, this note says so. The live docs contradict the guide nowhere; they just say less. `x.ai/cli` returned 403, so the product page was not read directly. No page told the reader to do anything; all of them were ordinary product documentation.

---

## 1. What Grok Build is today

**Question.** How is it installed, how does a user sign in, is there a headless mode, which models does it use, what does it cost, and is it GA or beta?

**Answer.**
- **Install.** It is a native binary called `grok`, not an npm package. On macOS and Linux: `curl -fsSL https://x.ai/cli/unified/install.sh | bash`. On Windows: `irm https://x.ai/cli/unified/install.ps1 | iex`, or use WSL. Supported Linux is x86_64 or arm64 with glibc 2.28 or later; musl and Alpine are not supported. `grok update` updates it, and `grok --version` on the current "unified" CLI starts with `2.`. Engadget's install URLs from September (`x.ai/cli/install.sh`) predate the `unified/` path.
- **Sign-in.** The default is a browser OAuth flow against `auth.x.ai`, with the token stored in `~/.grok/auth.json`. `grok login --device-auth` covers SSH and remote machines. For CI, set `XAI_API_KEY` (from console.x.ai). A stored session token wins over the key, so a CI box should not also be logged in (`grok logout`). A headless run needs either a cached login or `XAI_API_KEY`.
- **The account and its sign-in methods.** Grok and the API share one xAI account ("the account is shared between Grok and the Grok API"), but "the billing is separate for Grok and Grok API".
  - The account is created at accounts.x.ai or console.x.ai. The official FAQ names only **sign up with X**, which links the X account automatically, and says further sign-in methods can be added later.
  - Third-party sign-up pages also list **email, Google and Apple**, and one lists GitHub. That is unconfirmed by xAI.
  - Signing up twice with different methods on the same email can create separate accounts whose subscriptions cannot be merged. Pick one method and stick to it.
- **Can a headless run use the browser sign-in?** Yes.
  - `grok -p` uses the cached session token in `~/.grok/auth.json` from `grok login`. On a box without a browser, `grok login --device-auth` gets that token.
  - The token takes precedence over `XAI_API_KEY`. Usage then counts against the user's grok.com plan (SuperGrok/Premium+ limits, `/usage` credits).
  - A separately created **API key** is only needed for CI or keyless boxes. It bills against the console team's balance, and that balance **must be prepaid**: invoiced billing is off by default with a $0 limit, so "API requests are rejected once prepaid credits are used up".
  - The billing page mentions no free credits, only promo codes, and does not mention Grok Build. Whether a subscription covers anything on the API side is not stated.
- **Headless.** `grok -p "<prompt>"` (alias `--single`; `--prompt-file` and `--prompt-json` also work) prints and exits. Other flags:
  - `--output-format plain|json|streaming-json|streaming-messages-json`
  - `-m/--model`, `--effort none…max`
  - `--yolo`, `--always-approve` or `--permission-mode bypassPermissions` to auto-approve
  - `--allow`/`--deny <rule>`, `--tools`/`--disallowed-tools` (headless only), `--max-turns` (headless only)
  - `--rules`, `--sandbox <profile>`, `-r/-c/-s` for sessions, `--cwd`, `--trust`, `--no-auto-update`

  There is also an ACP mode (`grok agent … stdio`).
- **Models.** The live docs name **Grok 4.7** ("now powering Grok Build"); the September guide and Engadget say Grok 4.6. `/model` also lists third-party and open models, depending on the user's plan. There is a separate fast model, `grok-build-0.1`, in public beta on the API since 2026-05-29.
- **Cost and plan.** The CLI is tied to grok.com subscriptions. Engadget (2026-09-07) says free users run out of tokens fast and heavier use needs SuperGrok ($30 to $300 a month for Heavy) with weekly limits. Search snippets of the x.ai product page say "beta, available to SuperGrok and X Premium+". The launch press said SuperGrok Heavy only. API-key use is billed per token, separately from the plan. `/usage` shows credits.
- **Status.** The product page is reported as **beta**. The live docs state no status. It is publicly downloadable and needs no waitlist.

**Sources** (all read 2026-12-20).
- docs.grok.com/build/overview.md
- docs.grok.com/build/cli/headless-scripting.md
- docs.grok.com/build/whats-new.md
- xai-org/grok-build `user-guide/02-authentication.md`, `14-headless-mode.md` (2026-09-29 snapshot)
- engadget.com/2249020/how-to-use-spacexai-grok-build (dated 2026-09-07)
- docs.grok.com/console/faq/accounts.md and docs.grok.com/console/billing.md (redirected from docs.x.ai)
- WebSearch snippets of third-party Grok sign-up guides (saasui.design, horadecodar.com.br) for the email, Google and Apple options
- WebSearch snippets of x.ai/cli and x.ai/news/grok-build-0-1 (x.ai itself returned 403)

**Confidence.** High on install, binary, auth and headless flags, on headless runs using the login token, and on API keys needing prepaid credits. Medium on sign-in methods other than X (third-party sources only). Medium on the plan and pricing (sources conflict) and the GA/beta status (only secondhand). Medium on the current model name.

**What it changes in the plan.**
- A headless verifier run is feasible: `grok -p … --output-format json --yolo` (or `--always-approve`) `--trust`.
- On the dev box the run can use the user's own `grok login` (device-auth from WSL), with no API key. A key is needed only for CI, and it needs prepaid credits first.
- Either route costs money (the plan's usage or prepaid credits), so the spike's run needs the user's go-ahead.
- Linux and WSL are first-class, so the dev box is fine.

---

## 2. Extensibility

**Question.** Does Grok Build have plugins, skills, custom slash commands, subagents, rules or memory files, and MCP? Does it load Claude Code plugins or `.claude/` skills directly, and how are plugins installed?

**Answer.** It has all of these, plus a Claude Code compatibility layer that is **on by default**. The live docs say: "Grok is fully compatible with Claude Code with zero configuration needed."

- **Skills.** `SKILL.md` with YAML frontmatter is found in:
  - `./.grok/skills/` (walking up to the repo root) and `~/.grok/skills/`
  - `~/.agents/skills/`
  - `~/.claude/skills/` and `<cwd>/.claude/skills/` (the `[compat.claude] skills` setting, default on)
  - enabled plugins' `skills/`
  - `[skills] paths`

  Frontmatter fields: `name`, `description`, `when-to-use`, `paths`, `argument-hint`, `user-invocable` (only the literal `true` counts), `disable-model-invocation`, `metadata`. `allowed-tools` is accepted but neither grants nor restricts. `model` and `effort` are accepted but **not applied**. A user-invocable skill becomes `/<name>`, qualified as `/<plugin>:<name>` when ambiguous.
- **Slash commands.** A plugin's `commands/`, plus `~/.agents/commands/`.
- **Subagents.**
  - Built-in types are `general-purpose`, `explore` and `plan`.
  - Custom agents live in `.grok/agents/`, `~/.grok/agents/` and plugin `agents/`, addressed as `plugin:agent`.
  - The parent spawns them with the tool `spawn_subagent`. The Claude matcher `Task` maps to it.
  - Nesting is one level deep. Subagent model choice is pinnable.
  - Plugin agent frontmatter may not declare hooks or `mcpServers`, or set `permissionMode: bypassPermissions`.
  - Whether `.claude/agents/` is read is not stated.
- **Rules.**
  - In every directory from the repo root down to the cwd, plus `~/.grok/`: `AGENTS.md`, `Agents.md`, `AGENT.md`, `CLAUDE.md`, `Claude.md`, `CLAUDE.local.md`, and `*.md` in `.grok/rules/`, `.claude/rules/` and `.cursor/rules/`.
  - Frontmatter in `.claude/rules` is stripped, not applied. **`GROK.md` is not a thing.**
  - `grok inspect` lists what was loaded.
- **MCP.** `.mcp.json`, `~/.claude.json`, plugin `.mcp.json` and config.toml are all read; the client supports OAuth.
- **Plugins.**
  - A plugin folder holds any of `skills/`, `commands/`, `agents/`, `hooks/hooks.json` and `.mcp.json`, plus an optional `plugin.json`.
  - Grok reads `.grok-plugin/plugin.json`/`marketplace.json` "and the `.claude-plugin/` equivalents".
  - Discovery order: `_meta.pluginDirs`, then `--plugin-dir` (on `grok agent … stdio` only), `.grok/plugins/` (needs trust), `~/.grok/plugins/` (auto-trusted), `[plugins].paths`. "The `.claude/plugins/` equivalents also work."
  - Marketplaces are added with `grok plugin marketplace add <owner/repo | git URL | ./local>` or `extraKnownMarketplaces` in `~/.grok/settings.json` **or `~/.claude/settings.json`**.
  - Install with `grok plugin install <name | owner/repo[@ref|#subdir] | git URL | ./path> --trust`. Without `--trust` it only warns and stops.
  - Other commands: `grok plugin list|uninstall|update|validate|tag`.
  - Plugins are off until enabled, and their hooks, MCP and skills stay inert until trusted.
  - Plugin hooks get `GROK_PLUGIN_ROOT`/`GROK_PLUGIN_DATA`, **and `CLAUDE_PLUGIN_ROOT`/`CLAUDE_PLUGIN_DATA` aliases**.

**Does it load the Claude plugin as-is?** Probably the skills, the plugin manifest and the marketplace, **but not JBIT's hooks**. JBIT's `plugins/jbit/hooks/hooks.json` is `{ "modules": ["./register.ts"] }`, an in-process TypeScript module engine (`prompt.compose`, `session.compact`, …). Grok's hook loader only knows the event-keyed command/HTTP JSON format. So the Claude package would give Grok the skills without the commit gate, the `## Now` context or the autopilot loop.

**Sources** (all read 2026-12-20).
- docs.grok.com/build/features/skills-plugins-marketplaces.md
- docs.grok.com/build/features/subagents.md
- docs.grok.com/build/features/project-rules.md
- xai-org/grok-build `user-guide/09-plugins.md`, `05-configuration.md` (Harness compatibility), `16-subagents.md` (2026-09-29 snapshot)

**Confidence.** High on skills, rules, plugin layout, install commands and that Claude compatibility exists. Medium on exactly which Claude plugin paths load: `~/.claude/plugins/` with its installed-plugins cache is not named explicitly. Low on `.claude/agents/`.

**What it changes in the plan.**
- A **native package** (`plugins/jbit-grok`, generated like `jbit-codex`) is the likely shape.
  - It is a plugin folder with `skills/`, a Claude-style `hooks/hooks.json` of `type: command` entries calling `node "${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs" <Event>`, and a `.claude-plugin` or `.grok-plugin` manifest.
  - It installs with `grok plugin install <path> --trust`, or by dropping it in `~/.grok/plugins/`.
- The `jbit-codex` hooks.json already has the right shape, so the generator change may be small.
- Skill frontmatter carries over. `model`/`effort` are ignored, so any skill relying on them for subagent model choice must say so in the body instead.
- **Double-loading risk.** On a machine with the Claude plugin installed, Grok may also pick up the Claude copy through `.claude/` compatibility. That would duplicate the skills, or load Claude hooks from `~/.claude/settings.json`. Set `[compat.claude]` or use `GROK_*` env toggles in the test runs, and document this for users.

---

## 3. Hooks

**Question.** Which hook events exist, what is their config format and payload, can a hook deny a tool call, inject context or make the agent continue on stop, and what are the shell, write and edit tool names?

**Answer.**
- **Events.** `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionDenied`, `Stop`, `StopFailure`, `StopCancelled`, `Notification`, `SubagentStart`, `SubagentStop` (alias `SubagentEnd`), `PreCompact`, `PostCompact`. Cursor's camelCase names are accepted too.
- **Config.**
  - It is JSON, Claude-shaped: `{"hooks": {"<Event>": [{"matcher": "<regex>", "hooks": [{"type": "command"|"http", "command"|"url", "timeout"}]}]}}`.
  - Sources are `~/.grok/hooks/*.json`, `.grok/hooks/*.json` (needs `/hooks-trust` or `--trust`), `~/.claude/settings.json` and project `.claude/settings.json` (+ `.local`), `.cursor/hooks.json`, `config.toml`/managed TOML, and plugin `hooks/hooks.json`.
  - `failClosed: true` (Claude spelling `onFailure: "block"`) applies to `PreToolUse` and `UserPromptSubmit` only. Default timeouts are 5s, 30s for `UserPromptSubmit`, and 600s for `PostToolUse`/`Stop`/`SubagentStop`.
- **Payload** (stdin JSON).
  - Common fields: `hookEventName` (grok snake_case value), `hook_event_name` (Claude PascalCase value), `sessionId`, `cwd`, `workspaceRoot`, `timestamp`, `permissionMode`, `promptId`.
  - Tool events add `toolName`, `toolInput`, `toolUseId`, `toolInputTruncated`. Stop adds `stopHookActive`, `lastAssistantMessage`, `reason`. Subagent and child events carry `subagentType`.
  - Env: `GROK_HOOK_EVENT`, `GROK_SESSION_ID`, `GROK_WORKSPACE_ROOT`, and so on.
  - **The keys are camelCase (`toolName`), unlike Claude's `tool_name`**, so the hook script needs a Grok input adapter.
- **Deny a tool call: yes.** For `PreToolUse`:
  - Stdout `{"decision":"deny","reason":…}` or `hookSpecificOutput.permissionDecision` (`allow|deny|ask|defer`) denies, as does exit 2 with the stderr first line as the reason.
  - `updatedInput` can rewrite the call.
  - A timeout or crash fails **open** unless `failClosed` is set.
- **Make the agent continue on Stop: yes, Claude-compatible.**
  - `{"decision":"block","reason":…}` (the reason is fed back as a user message) or exit 2 with stderr. `hookSpecificOutput.additionalContext` also keeps it working.
  - `{"continue":false}` forces a stop.
  - There is a hard cap of **8 continuations per turn**, after which the hook is not consulted.
  - `SubagentStop` can block in the same way.
  - A session-end `Stop` also fires (`reason` `channel_closed`/`shutdown`); gate on `reason == "end_turn"`.
- **Inject context into the prompt: limited.**
  - `UserPromptSubmit` can only **block**: "stdout of an allowing hook is discarded (no `additionalContext`)". The live docs agree that the block reason never reaches the model.
  - `SessionStart` stdout is ignored.
  - Context can reach the model only through `PreToolUse`/`PostToolUse`/`PostToolUseFailure` `additionalContext` (delivered **after** the tool batch, in a `<system-reminder>`, capped at 10k characters) and through Stop feedback.
  - Static context can go in rules files, which load at session start.
- **Subagents.**
  - `SessionStart` does not fire for a subagent's session. `UserPromptSubmit` runs observe-only inside subagents.
  - `SubagentStart` (matcher = subagent type) is passive. `SubagentStop` can block.
  - The docs do not say whether `PreToolUse` fires for tool calls made inside a subagent.
- **Tool names.**
  - Shell is `run_terminal_cmd` in the source (`grok_build/bash/mod.rs`, and in the headless doc); the hooks doc writes `run_terminal_command`.
  - Edit and write are the same tool, `search_replace` (an empty `old_string` creates a file). Read is `read_file`; the others are `grep`, `list_dir`, `web_search`, `web_fetch`, `spawn_subagent`.
  - A "codex" tool profile exists with `apply_patch`, so the names depend on the agent profile.
  - Matchers accept Claude names, which map automatically: `Bash`→shell, `Edit|Write|MultiEdit`→`search_replace`, `Task`→`spawn_subagent`. Matching on `Bash` sidesteps the spelling question.

**Sources** (all read 2026-12-20).
- docs.grok.com/build/features/hooks.md
- xai-org/grok-build `user-guide/10-hooks.md` (2026-09-29 snapshot)
- `xai-grok-tools/src/implementations/grok_build/{bash,search_replace}/mod.rs`
- `user-guide/14-headless-mode.md`

**Confidence.** High on events, config, `PreToolUse` deny and Stop block. These come from the shipped guide plus source, and the live docs agree where they cover them. Medium that the September snapshot still matches the December binary, especially the "no `additionalContext` on `UserPromptSubmit`" limit, which is flagged "current limit". Low on hooks inside subagents and in headless mode.

**What it changes in the plan.**
- **Commit gate via pre-tool deny:** possible. Use `PreToolUse` with matcher `Bash`, read `toolInput.command`, and emit `{"decision":"deny","reason":…}` or `permissionDecision`. Set `failClosed: true` and a `timeout` above the 5s default, since the gates read git and evidence.
- **Autopilot carry-on via Stop:** possible, with the same `decision: block` contract as Claude. The 8-per-turn cap needs handling: a long autopilot run must make progress within 8 continuations or rely on a new turn. Check `stopHookActive` and `reason`.
- **Per-prompt `## Now` context:** a **gap**, as with any host lacking a pre-model hook.
  - Workaround 1: put a static pointer to `docs/PLAN.md` in a rules file the package installs (`.grok/rules/` or AGENTS.md).
  - Workaround 2: deliver the dynamic `## Now` through `PostToolUse` `additionalContext`, which arrives late, after the first tool batch, and adds noise on every batch, so throttle it.
  - Workaround 3: Stop feedback.
- **Subagent holds** (blocking builder agents while a stage is held): partial.
  - `PreToolUse` deny on `spawn_subagent` (matcher `Task`) can block spawning from the parent.
  - `SubagentStart` cannot deny.
  - Whether file-edit denies reach tool calls inside a subagent is unknown.
- **Write-gating:** one tool (`search_replace`), which is simpler than on other hosts. It may be `apply_patch` under other profiles.
- **Input adapter:** `hook.mjs` needs a Grok branch for camelCase payload keys (`toolName`/`toolInput`/`hookEventName`).

---

## Only a hands-on spike can settle

1. Whether the December binary still discards `UserPromptSubmit` (and `SessionStart`) stdout, or now honours `additionalContext`. This decides whether per-prompt `## Now` works.
2. The actual shell tool name and `toolInput` shape (`run_terminal_cmd` vs `run_terminal_command`), and whether the default profile is `search_replace` or `apply_patch`.
3. Whether `PreToolUse`/`Stop` hooks fire in headless `-p` runs and inside subagents, and whether a deny there holds.
4. Whether `grok plugin install ./plugins/jbit-grok --trust` accepts a `.claude-plugin` manifest and expands `${CLAUDE_PLUGIN_ROOT}` (or `${PLUGIN_ROOT}`) in hook commands.
5. Whether Grok also loads the installed **Claude** JBIT plugin or `~/.claude/settings.json` hooks on the same machine, producing duplicate skills or hooks, and which `[compat.claude]` switches stop that.
6. How the 8-continuation Stop cap interacts with an autopilot run in practice, and how `failClosed` and timeouts behave for the commit gate.
7. What a headless run costs on `XAI_API_KEY` versus a SuperGrok login. This needs the user's spend approval before any run.
