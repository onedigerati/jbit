# Grok Build spike — 2026-12-20

This note records what a throwaway probe plugin showed on xAI's Grok Build CLI (`grok` 2.0.25, unified channel). It answers stage 1 of [PLAN.md](../PLAN.md) and the seven questions at the end of [grok-build-2026-12.md](grok-build-2026-12.md).

**Setup.**
- `grok` ran only with `HOME` set to a throwaway home in the scratchpad, signed in through cursor.com (`grok models`: "logged in with cursor.com"). The plan is **Free** with a monthly limit, and the only model is `grok-4.7`, which has no effort levels.
- Runs were headless: `env -i HOME=<throwaway> PATH=<node>:<grok>:/usr/bin:/bin grok -p "<prompt>" --output-format json --max-turns N`, from a scratch git project.
- The probe plugin and how it logs are described in [hosts/grok/spike/README.md](../../hosts/grok/spike/README.md). The real payloads it captured are the fixtures in that folder.
- Run ids (r01–r10) below match that README. Each claim is backed by a run or by `grok inspect` in the throwaway home. `grok inspect` makes no model call.

**Budget.** There were 10 model runs (r01–r10). One of them, r02, was wasted: `node` was missing from the `env -i` PATH. `grok usage` went from **1% to 26%** of the Free monthly limit.
- About 57 model calls were made in all. Each call costs about 12–15k input tokens, almost all of it the system prompt, served from cache.
- The two Stop-cap runs (r06, r07) made 20 of those calls and cost about 19 points of the 25.

## Answers to the seven spike questions

**1 · `UserPromptSubmit` / `SessionStart` context: still dropped. `PostToolUse` context arrives.** Confidence: high.
- In r03, each hook injected a nonce:
  - `SessionStart` sent `hookSpecificOutput.additionalContext` `NONCE-SS-8812` from one handler and plain stdout `NONCE-SSPLAIN-3390` from another.
  - `UserPromptSubmit` sent `additionalContext` `NONCE-UPS-5521`.
  - `PostToolUse` sent `additionalContext` `NONCE-PTU-7713`.
- The model was asked to list every `NONCE-` string in its context. It listed only `NONCE-PTU-7713`.
- `grep -rl` over the throwaway `~/.grok` found no copy of the SS/UPS nonces anywhere.
- In r08, plain `UserPromptSubmit` stdout (`NONCE-UPSPLAIN-4040`) didn't reach the model either.
- This matches the shipped guide, `$HOME/.grok/docs/user-guide/10-hooks.md`, which says: "One current limit: stdout of an allowing hook is discarded (no `additionalContext`)."
- **Also dropped: `SubagentStart` `additionalContext`.** In r05, `NONCE-SA-6060` didn't reach the subagent; the subagent saw only `PostToolUse` context.
  - The guide says it should arrive "except on the daemon route". Every hook's env in these runs had `GROK_AGENT_HOST_BACKEND=1` and `GROK_AGENT_HOST_RUN_KIND=headless` (kept in each fixture's `_spike.env`), so `-p` seems to be that route. That is an inference, not tested.
- **Stop feedback reaches the model.** A Stop `block` reason arrives as a user message, `<user_query>Stop hook feedback:\n- <reason>`. This shows in the transcript `$HOME/.grok/agent-host/projects/<slug>/agent-transcripts/<id>.jsonl`, and the model acted on it (`AGAIN1`).

**2 · Tool names and input shapes.** Confidence: high for the default profile in `-p`.
- **Shell** is `run_terminal_command` (not `run_terminal_cmd`), with input `{command, description}`.
- **New file** is `write`, with `{file_path, content}`.
- **Edit** is `search_replace`, with `{file_path, old_string, new_string}`.
  - So write and edit are **two tools**, not one as the research note said. The default profile is not `apply_patch`.
- **Read** is `read_file`, with `{target_file}`.
- **Subagent** is `spawn_subagent`, with `{description, prompt, background}`. No `subagent_type` was given; it defaulted to `general-purpose`.
- Every payload carries camelCase keys and, beside them, Claude snake_case copies of the ones it has. All of them have `hook_event_name` (PascalCase value), `session_id` and `permission_mode`. Tool events add `tool_name`, `tool_input` and `tool_use_id`, and `PostToolUse` adds `tool_response`. Stop adds `stop_hook_active` and `last_assistant_message`.
  - `transcript_path` is on 17 of the 21 fixtures. `SessionStart`, `UserPromptSubmit` (parent and subagent) and the Claude-settings `SessionStart` lack it.
  - **`agent_id` is only on `SubagentStart` and `SubagentStop`.** Events from inside a subagent (its `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `SessionEnd`) carry no `agent_id`. They carry `subagentType`/`agent_type`, and their `session_id` is the **child's own id**.
  - The fixtures show how the ids link (placeholders kept consistent across files):
    - `SubagentStart` has the parent's `session_id` (`session-parent-4`) and `agent_id` = `subagentId` = the child id (`session-child-1`).
    - The child's tool calls and its `SessionEnd` have `session_id` = `session-child-1` and a `transcript_path` of `…/agent-transcripts/session-parent-4/subagents/session-child-1/session-child-1.jsonl`, which names both ids.
    - `SubagentStop` has `session_id` = `agent_id` = `session-child-1`, and shares `promptId` `prompt-5` with the child's `UserPromptSubmit`.
    - The parent's `PreToolUse`/`PostToolUse` on `spawn_subagent` carry no child id. Matching the spawn call to its child is by order only, and is untested.
  - `hookEventName` is snake_case (`pre_tool_use`).
  - `toolUseId` contains a newline.
  - File-tool `PreToolUse` events add `resolvedPath`.
  - Payloads in a subagent add `subagentType`.

**3 · Hooks in `-p` and in subagents: they fire, and a deny holds in both.** Confidence: high.
- **Untrusted folder.** Plugin hooks fire in `-p` even in a folder that isn't trusted (r01, r03). `grok inspect` labels them "an interactive session waits for folder trust", so only the interactive TUI waits.
- **Deny in `-p` (r03).**
  - `PreToolUse` `{"decision":"deny","reason":…}` on `echo DENYME` held. The model got `probe deny: input contained DENYME`, and the later handlers in the chain didn't run.
  - The run still exited 0 with `end_turn`, so a scenario must judge a run by the deny text, not the exit code.
- **Deny on the spawn tool (r04).** A deny on `spawn_subagent` blocked the spawn.
- **Inside a subagent (r05).**
  - `SubagentStart`, the subagent's `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `SubagentStop` and a child `SessionEnd` all fired, carrying `subagentType: general-purpose`.
  - The deny on `echo DENYME` inside the subagent held, and `echo sub-ok` ran.
  - `SessionStart` didn't fire for the child.

**4 · Install by path, the manifest, plugin variables and skills.** Confidence: high.
- **Install.** `grok plugin validate <dir>` accepted the `.claude-plugin/plugin.json` manifest. `grok plugin install <dir> --trust` copied the plugin to `$HOME/.grok/installed-plugins/<dir>-<hash>/`, wrote `[plugins] enabled = ["jbitprobe"]` to `config.toml`, and printed no prompt.
- **Variables.** `${CLAUDE_PLUGIN_ROOT}` and `${GROK_PLUGIN_ROOT}` both expand in `command`.
  - The hook env holds `GROK_PLUGIN_ROOT`, `CLAUDE_PLUGIN_ROOT` and `CURSOR_PLUGIN_ROOT` (all the installed copy), plus `GROK_PLUGIN_DATA` and `CLAUDE_PLUGIN_DATA` (`$HOME/.grok/plugin-data/user/<hash>/<plugin>`), `CLAUDE_PROJECT_DIR`, `GROK_WORKSPACE_ROOT`, `GROK_HOOK_EVENT` and `GROK_HOOK_NAME`.
  - The hook's cwd is the **workspace**, not the plugin folder, so `node ./hook.mjs` never ran.
  - Hooks inherit the launching process's whole environment. r01 saw this session's own `CLAUDE_CODE_*` variables.
- **Skills.**
  - `grok inspect` lists the plugin skill as `probe-skill  plugin: jbitprobe`.
  - In r08 the model found it and read its SKILL.md with `read_file`, then answered with its word, which only that file holds.

**5 · Claude compatibility loads Claude's installed plugins, settings hooks and skills; the compat switches cover only some of them.** Confidence: high (`grok inspect`, r08–r10). Tested in the throwaway home:
- **Skills.** A skill in `$HOME/.claude/skills/` loaded (`dummy-claude-skill user [claude]`), and in r08 the model used it.
- **Home settings hooks.** A `SessionStart` hook in `$HOME/.claude/settings.json` fired in `-p` in an untrusted folder (r08, r09).
- **Project settings hooks.** A hook in the project's `.claude/settings.json` fired only once the folder was trusted: `--trust` in r09, which **persists** (`grok inspect` then says "Project trusted: yes").
- **Claude-installed plugins.**
  - A fake **Claude Code-installed plugin**, recorded in `$HOME/.claude/plugins/installed_plugins.json` with its files under `$HOME/.claude/plugins/cache/<mkt>/<name>/<ver>/`, was discovered as `(user, disabled)`.
  - Once `$HOME/.claude/settings.json` had `"enabledPlugins": {"<name>@<mkt>": true}`, it became `enabled` and its skill loaded (`plugin: fakeclaudeplug [claude]`).
  - JBIT's own `hooks/hooks.json` shape (`{"modules": ["./register.ts"]}`) validates and is listed as "hooks". No event in it can run.
- **Switches.**
  - `GROK_CLAUDE_HOOKS_ENABLED=false` (or `[compat.claude] hooks = false`) stopped both the home and the project Claude settings hooks (r10).
  - `GROK_CLAUDE_SKILLS_ENABLED=false` disables `~/.claude/skills/` skills **and** that plugin's skills.
  - The Claude **plugin** stays `enabled` under every `GROK_CLAUDE_*=false`. Only `[plugins] disabled = ["<name>"]` in `config.toml` turned it off, and `grok inspect` confirmed it.
  - The guide says the same in `08-skills.md`: "The `[compat.claude] skills` cell does not stop any of these plugins; disable one by name under `[plugins] disabled`."
  - Grok stops reading `enabledPlugins` after `/import-claude` is confirmed or dismissed.

**6 · Stop cap, `--max-turns`, `failClosed`.** Confidence: high.
- **Cap.** One turn honoured **8** Stop blocks (r06, and again in r07).
  - The hook was consulted exactly 8 times with `reason: end_turn`. The 9th end of turn didn't call it, and the turn ended `end_turn`.
  - Every fire after the first carried `stopHookActive: true`.
- **`--max-turns` does not bound Stop continuations.** r07 ran with `--max-turns 3` and reported `num_turns: 11`: 2 tool rounds plus 8 continuations plus the final turn. Cost control can't rely on `--max-turns` while a Stop hook blocks.
- **Session end.** A separate `Stop` with `reason: shutdown` fires with `SessionEnd` at session end. Gate on `reason == "end_turn"`.
- **`failClosed`.**
  - With `failClosed: true, timeout: 2`, a hang denied the call. The model saw `fail-closed hook '…pre_tool_use[1].hooks[0]' failed … timed out after 2000ms` (r07).
  - A crash denied it too: exit 127, `node: not found`, in r02.
  - The same crash in a handler **without** `failClosed` failed open (r02: only `[1]` was named).

**7 · Cost.** Confidence: medium. This account is not SuperGrok and not `XAI_API_KEY`: it is a **Free Cursor-backed login** with a percentage-of-month limit. An API key was not tried.
- `grok usage` moved 25 points for about 57 model calls, roughly 0.4–0.5% per call.
- A one-word reply is one call: about 15k input tokens (r09: 89 uncached + 14,976 cached), under 2 s.
- So a single full live run of several turns would use a few percent of the free month, and an autopilot run that leans on Stop continuations about 9% for each capped turn.

## What it changes in the plan (stage 2: adapter and package)

**Contradicts the plan or the research.**
- **Write and edit are two tools:** `write` (`file_path`, `content`) and `search_replace` (`file_path`, `old_string`, `new_string`). The research said one, `search_replace`.
  - Whether an `Edit|Write` matcher catches `write` is **untested**: the probe used no matcher, and the alias table in `10-hooks.md` maps `Edit`/`Write` to `search_replace` only.
  - Recommend `PreToolUse`/`PostToolUse` groups with **no matcher**, filtering by `tool_name` in the script.
- **Disabling Claude compatibility is not enough on a machine where JBIT is installed for Claude.**
  - Grok follows `~/.claude/plugins/installed_plugins.json` and `enabledPlugins`, so it loads the Claude JBIT plugin's skills. Its `modules` hooks file loads but does nothing. The `[compat.claude]` cells and the `GROK_CLAUDE_*` env switches don't stop the plugin.
  - Only `[plugins] disabled = ["jbit"]` does. That list goes **by name**, so the Grok package must not also be named `jbit` (for example `jbit-grok`), or disabling the Claude copy disables it too.
  - Live runs in a throwaway `HOME` that holds only the `grok` install, its sign-in and the host's own state are unaffected, since no Claude plugin is there. Still set `GROK_CLAUDE_HOOKS_ENABLED=false` and `GROK_CLAUDE_SKILLS_ENABLED=false` as the plan says.
- **`SubagentStart` `additionalContext` does not reach subagents in `-p`,** although the docs say it does (except on the daemon route). Don't rely on it for subagent holds. `PreToolUse` deny inside subagents works and is the hold mechanism.
- **`--max-turns` doesn't cap Stop continuations.** The live-run rules (stage 3) need a Stop hook that stops blocking itself (`stopHookActive`, its own counter), not only `--max-turns`.

**How `## Now` reaches the model.**
- `UserPromptSubmit` and `SessionStart` output is dropped (q1), so per-prompt `## Now` is not possible. Per the plan's decision, the fallback is:
  - (a) A rules pointer to `docs/PLAN.md`. `AGENTS.md`/`CLAUDE.md` in the repo are read as rules. The research says the same for `.grok/rules/*.md`; this spike didn't test it.
  - (b) Throttled `PostToolUse` `additionalContext`, which arrives after the first tool batch.
  - (c) Stop `block`/`additionalContext` feedback, which arrives as a user message.
- **Gap to document:** a turn with no tool call gets no `## Now` beyond the static rules pointer.

**Adapter facts.**
- The payload already carries Claude's snake_case keys (`tool_name`, `tool_input`, `hook_event_name` in PascalCase), so the Grok branch of `hook.mjs` may need only tool-name mapping, not key mapping.
- Map these tools: `run_terminal_command`→Bash, `write`→Write, `search_replace`→Edit, `read_file`→Read, `spawn_subagent`→**Agent**. The core keys on `Agent` (`plugins/jbit/hooks/register.ts`), as the Codex and Copilot adapters already map it.
- **Subagent identity.** JBIT tells subagent calls apart by `agentId` (`register.ts` `sync`, `hosts/core/dispatch.mjs`). Grok gives child tool calls no `agent_id`, so the adapter must derive it. Two ways, both from what the fixtures show; neither is built or tested:
  - Treat a tool event that carries `subagentType`/`agent_type` as a subagent call, with `agentId` = its `session_id`. That id equals the `agent_id` that `SubagentStart` reported in the parent's session.
  - Or parse `transcript_path` (`…/<parent>/subagents/<child>/<child>.jsonl`) to recover both ids. That is an undocumented path layout.
  - Recording `SubagentStart`'s (`session_id`, `agent_id`, `agent_type`) in plugin state lets the adapter tie a child back to its parent session. Untested.
  - Only general-purpose children, one level deep, were seen.
- Read paths from `tool_input.file_path`, or from `resolvedPath`, which is already absolute.
- Use `${CLAUDE_PLUGIN_ROOT}` in `hooks.json` commands. The cwd is the workspace, not the plugin.
- Hooks inherit the caller's environment, so host detection must not key on `CLAUDE_*` variables. Use `GROK_HOOK_EVENT` or `GROK_AGENT=1`.
- `PreToolUse` deny: `{"decision":"deny","reason":…}` holds in `-p` and in subagents.
- Commit gate: `failClosed: true` with a timeout above 5 s works as the plan says; both a timeout and a crash refuse.

**Package and install.**
- `grok plugin install <path> --trust` accepts a `.claude-plugin/plugin.json` manifest and enables the plugin in one step, with no prompt.
- Plugin hooks run in untrusted folders in `-p`. Interactive sessions wait for folder trust, so the user docs must say "trust the folder".

**Stop / autopilot.**
- The 8-per-turn cap is real. Autopilot must make progress within 8 continuations per turn, or end the turn and rely on a new prompt.
- Gate only on `reason == "end_turn"`, and ignore the `shutdown` fire.

## Commands run

All `grok` commands ran with `HOME=<throwaway>`, mostly under `env -i` (see the README). `grok` never ran with the real home.

- **Free (no model call):**
  - `grok --help`, `grok plugin --help`, `grok plugin install --help`
  - `grok plugin validate <probe>`, `grok plugin install <probe> --trust`, `grok plugin list`, `grok plugin details jbitprobe`
  - `grok inspect`, `grok inspect --json`, alone and with `GROK_CLAUDE_SKILLS_ENABLED=false`, `GROK_CLAUDE_HOOKS_ENABLED=false`, or all five `GROK_CLAUDE_*=false`
  - `grok usage` before and after
- **Model runs:**
  - r01 `-p "Reply with exactly: PONG" --max-turns 2` (inherited env)
  - r02/r03 the four-step deny/context prompt `--max-turns 8 --always-approve`
  - r04/r05 the subagent prompt `--max-turns 6 --always-approve`
  - r06 `-p "Reply with exactly: OK" --max-turns 15` with Stop blocking up to 12 times
  - r07 `-p "Run the shell command: echo hi . Then reply DONE." --max-turns 3 --always-approve` with the fail-closed handler hanging and Stop blocking
  - r08 the skills prompt `--max-turns 4 --always-approve`
  - r09 `-p "Reply with exactly: PONG" --max-turns 1 --trust`
  - r10 the same, with `GROK_CLAUDE_HOOKS_ENABLED=false` and no `--trust` (the folder stayed trusted from r09)
- **Real home:** `~/.grok` does not exist, before or after.
  - The builder's own `~/.claude` listing checksum changed during the spike, and the builder kept no per-path record of the change.
  - The full, per-file checksum is the verifier's: [rerun-real-home.txt](../evidence/stage-1/rerun-real-home.txt), with [real-home.txt](../evidence/stage-1/real-home.txt) for the first pass. It shows only Claude Code's own session transcripts changed in `~/.claude`, and that `grok` wrote token-free lock files under `/tmp/grok-file-lock-<uid>/`.
