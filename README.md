<h1 align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/assets/jbit-hero-dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/jbit-hero-light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/jbit-hero-dark.webp">
    <img src="docs/assets/jbit-hero-light.webp" width="900" alt="JBIT. Just build it. Plans it. Proves it. Sees it through. A terminal where the user types “JBIT, just build it. Autopilot, lean.” and stages 1 to 3 tick off as proven and committed.">
  </picture>
</h1>

**JBIT** (*jay-bit*, for Just Build It) is a Claude Code plugin for long, multi-stage work, on new projects and existing ones. You bring the goal and JBIT **plans it**. Approve the plan, say `JBIT, just build it.`, and it **proves it** and **sees it through**, stopping before anything it can't take back. All state lives in one plan file plus git. Packages for GitHub Copilot CLI, OpenAI Codex CLI, Google Antigravity CLI and xAI Grok Build CLI are generated from the same source.

For a visual walkthrough with an interactive autopilot simulation, open the [field guide](https://onedigerati.github.io/jbit/) ([source](docs/field-guide.html)).

## From goal to done

1. **You state a goal**, or point Claude at a spec.
2. **One plan.** `/jbit:plan` writes `docs/PLAN.md`: stages with a risk line and checks you can observe, plus dated decisions. Questions only outside facts can answer get a research note in `docs/research/`, or a `Spike:` stage with a throwaway prototype.
3. **Build a stage.** `/jbit:stage` builds the next stage, fanning independent parts out to subagents.
4. **Verify it.** `/jbit:verify` proves each check against the running product and saves the evidence to `docs/evidence/stage-<n>/`.
5. **Review it.** Anything beyond UI gets a fresh-eyes review by an agent that didn't write it, with a security pass where it matters.
6. **Commit it.** One commit per stage, evidence included. Hooks refuse a commit that closes a stage without its evidence or carries a secret.
7. **Autopilot.** `JBIT, just build it.` (or `/jbit:autopilot`) runs every remaining stage without stopping in between, with a short progress note after each one.
8. **Next plan.** When the goal is met, the plan and its evidence are archived and the next plan starts fresh.

Also: `/jbit:fix` for small, low-risk changes, `/jbit:charter` to turn a large PRD into a roadmap of milestones, and `/jbit:resume` after a break. Any command also works by name at the start of a message: "JBIT plan a CSV tool", "JBit, resume".

## Who's in charge

Once you've seen the plan, your own command runs autopilot unattended: `/jbit:autopilot`, or a message made only of command words, such as "JBIT, just build it. Autopilot, lean." Claude settles open decisions itself and logs each one for you.

- Say `attended` and it stops before risky stages (auth, money, personal data, your own risk words) and for decisions only you can make.
- Say `outward` to allow push, publish and deploy; otherwise they stay blocked. Migrating or deleting real data and spending money always pause.
- Plain words without the name ("just build it", "take it from here") never set the level: they run at the one that stands.

Autopilot removes waiting, not checks. Verification, the commit gates, the secret guard and security reviews all stay on.

## In short

- **State.** One plan file plus git. A PRD too big for one plan gets `docs/ROADMAP.md` with milestones and a requirement ledger.
- **Evidence.** Every verified stage leaves a per-check report, committed with it. No report, no close.
- **Agents.** `Agents: lean | wide` in the plan trades tokens for wall-clock time.
- **Models.** A line such as `Models: build sonnet/medium · review opus/high` sets the model and effort for each agent role. Only you set effort.
- **Your rules.** `JBIT risk:` and `JBIT outward:` lines in `CLAUDE.md` add your own hold words and outward commands.

## Install

### Claude Code

```
claude plugin marketplace add onedigerati/jbit
claude plugin install jbit@jbit-local
```

### Other hosts (Copilot CLI, Codex CLI, Antigravity CLI, Grok Build)

These need Node 22.18 or later.

- **GitHub Copilot CLI**: invoke as `/jbit:<name>` (bare `/plan`, `/review` and `/autopilot` are Copilot's own).
  ```
  copilot plugin marketplace add onedigerati/jbit
  copilot plugin install jbit@jbit-local
  ```
- **OpenAI Codex CLI**: invoke as `$jbit:<name>`, and trust the plugin's hooks on first startup and after each update (`/hooks` → "Trust all").
  ```
  codex plugin marketplace add onedigerati/jbit
  codex plugin add jbit@jbit-local
  ```
- **Google Antigravity CLI (`agy`)**: invoke as `/jbit:<name>`. Install by the package path, never the repo root.
  ```
  agy plugin install /path/to/jbit/plugins/jbit-antigravity
  ```
- **xAI Grok Build CLI (`grok`)**: sign in with `grok login` (it goes through cursor.com), then install by the package path. Invoke as `/jbit-grok:<name>`: bare `/plan` and `/resume` are Grok's own, and JBIT doesn't read a bare form as its command.
  ```
  grok plugin install /path/to/jbit/plugins/jbit-grok --trust
  ```
  Then, in `~/.grok/requirements.toml`, pin the sandbox, without which JBIT's shell guard is only best-effort (proven on Linux; macOS from Grok's docs only):
  ```toml
  [sandbox]
  profile = "workspace"
  ```
  To reinstall or update JBIT later, move `requirements.toml` aside for that one command: with the pin in place, Grok leaves the reinstalled `jbit-grok` disabled with no hooks (`grok inspect` shows `(user, disabled)`, and `grok plugin enable` fails with "Resource busy"), so no gate runs. Check `grok inspect` after every install.
  And in `~/.grok/config.toml`, load JBIT's rules file, and, if JBIT is also installed for Claude Code, turn that copy off, since Grok loads Claude-installed plugins and runs the hooks in `~/.claude/settings.json` too:
  ```toml
  [paths]
  extra_rule_dirs = ["/path/to/jbit/plugins/jbit-grok/rules"]

  [plugins]
  disabled = ["jbit"]
  ```
  For headless `grok -p`, pass `--always-approve` (only with the `workspace` sandbox pinned, since it turns Grok's own prompts off), or Grok's own permission layer refuses compound shell commands it can't ask about; JBIT's hooks still judge every call. Grok can't show the plan's `## Now` before a prompt's first tool call, gives subagents no plan context, and caps autopilot's carry-on at 8 continues per turn.

These hosts support a little less than Claude Code does. See [docs/hosts.md](docs/hosts.md) for each one's gaps and setup details.

## Further reading

- [plugins/jbit/README.md](plugins/jbit/README.md): the full reference for every skill and hook, guardrails, evidence, roadmaps, Agents, Models and evals.
- [docs/hosts.md](docs/hosts.md): setup, headless use and known gaps for the other hosts.
