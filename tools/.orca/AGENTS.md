# Orca

Disabled. To enable it, rename `tools/.orca` to `tools/orca`, run `just build`, and apply it with `just bootstrap -y` from the primary checkout. Enabled, it still applies only on machines where Orca's installer created `~/.orca/agent-hooks` (`requires` in `tool.json`).

Tool overlay for the [Orca](https://github.com/stablyai/orca) agent IDE: its agent status hooks, its Claude Code keybinding, and its bundled skills.

## Parts

- `harnesses/claude-code/settings.json` and `harnesses/codex/hooks.json` hold the agent status hooks Orca's setup adds to Claude Code and Codex; `harnesses/claude-code/keybindings.json` holds its Claude Code agent-view keybinding (`ctrl+alt+g`, `command:orca-agent-view`). The hooks run scripts in `~/.orca/agent-hooks/`, which belong to Orca's installer.
- `tool.json` owns settings values containing `.orca/agent-hooks` or `orca-agent-view`, so Orca's hook and keybinding edits sync into `harnesses/` here.
- `skills/agent/` holds Orca's bundled skills. They ship to the shared `~/.agents/skills` (Codex, Pi, OpenCode, and the other agents Orca drives through that folder) and to Claude Code, so Orca's setup screens find them for every agent.

## Bundled skills

- The current copies come unmodified from `skills/` at upstream tag `v1.4.263` (commit `131f209f7703e21c9b4d933920abe766d0d12820`) under the upstream MIT license, and every file matches the SHA-256 digests in the app's `Contents/Resources/skills/current-manifest.json`.
- Copy skills unmodified from the `skills/` directory of the upstream `stablyai/orca` tag matching the installed app (`CFBundleShortVersionString` in `/Applications/Orca.app/Contents/Info.plist`). Verify every file against the SHA-256 digests in `/Applications/Orca.app/Contents/Resources/skills/current-manifest.json` before committing, and record the tag and commit above.
- Do not add `author` frontmatter or extra files. Orca recognizes a skill only under its upstream name, as a real folder holding just `SKILL.md` with a digest it knows.
- When Orca updates its skills, it writes the new versions through `~/.agents/skills` and `~/.claude/skills` into the generated output; the next build recovers them into `skills/agent/`. Verify the recovered files against the new app's manifest and update the tag and commit above before committing them.
