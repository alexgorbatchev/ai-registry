---
created_on: 2026-11-10 11:33
last_modified: 2026-12-25 07:35
status: current
---

# Registry harness mappings

For agents modifying or diagnosing these contracts. Paths are relative to the repository root.

Each native prompt starts with the rendered `system/system.md` and receives the [dynamic sections](registry-generation.md#system-injectors) enabled for its harness.

## Codex Harness Mapping

The Codex harness writes `system/system.md` to `AGENTS.md`, renders `harnesses/codex/config.toml` into `config.toml` as a synced settings file, copies `harnesses/codex/rules/`, and stages Codex-only skills under `skills/`; registry skills reach Codex through `~/.agents/skills`. It packages every registry command as a native skill bundle in `skills/`, preserving command content as `SKILL.md` and setting `policy.allow_implicit_invocation: false` in `agents/openai.yaml`. Commands require YAML frontmatter with a non-empty `description`. An explicit frontmatter `name` determines the skill name; otherwise names use `command-<filename>` with leading hyphens removed and repeated hyphens collapsed. Names must be lowercase kebab-case and at most 64 characters; duplicate command names and collisions with staged or shared skills fail the build. Invoke these workflows with `$<skill-name>` or `/skills`. Codex outputs have no managed `prompts/` directory. Runtime files such as `auth.json` remain Codex-owned under `CODEX_HOME`. No `codex` wrapper is generated.

## Codex Project Trust (`AI_REGISTRY_CODEX_TRUSTED_DIRS`)

Codex matches project trust by exact checkout path, so a trusted parent folder covers nothing beneath it. Read a PATH-style list of folders (home and registry-relative paths expand; missing paths warn and are skipped) and trust every git checkout found beneath them: every repository outside checkouts, skipping hidden folders, `node_modules`, and symlinks, plus the submodules each checkout declares in `.gitmodules`. Write the entries into the generated Codex `config.toml` only; `projects` entries are live-only, so they never reach the registry source, and an entry Codex already records, including `untrusted`, keeps its live value.

## Pi Harness Mapping

The Pi harness writes `system/system.md` to `APPEND_SYSTEM.md`, maps registry commands plus `harnesses/pi/prompts/` to `prompts/` (a name collision fails the build), stages Pi-only skills under `skills/` (registry skills reach Pi through `~/.agents/skills`), syncs `settings.json` and optional `mcp.json` (MCP server environment values and headers stay local), and copies `models.json`, `web-search.json`, and `extensions/` when `harnesses/pi/` ships them. Bootstrap also links `web-search.json` to `~/.pi/web-search.json`. The output `bin/` directory contains the `pi-install`, `pi-update`, and `pi-uninstall` helpers. No `pi` wrapper is generated, because the real `pi` binary already reads `${PI_CODING_AGENT_DIR:-~/.pi/agent}`.

## Claude Code Harness Mapping

The Claude Code harness writes `system/system.md` to `CLAUDE.md`, maps registry commands to `commands/`, stages registry and Claude Code-only skills under `skills/`, and copies every file shipped under `harnesses/claude-code/` except `skills/` into the output root. No `claude` wrapper is generated, because the real `claude` binary already reads `~/.claude`. It generates the `cll` helper for launching Claude Code through an on-prem or remote LiteLLM proxy.

## Antigravity Harness Mapping

The Antigravity harness writes `system/system.md` to `AGENTS.md`, which Antigravity loads as a global rule, and stages every registry skill plus Antigravity-only skills from `harnesses/antigravity/skills/` under `skills/`; harness skills win a name collision, because Antigravity reads neither `~/.agents/skills` nor `~/.claude/skills`. It packages every registry command as a skill bundle named as for Codex, with `disable-model-invocation: true` injected into the frontmatter; the Antigravity CLI turns each skill into a slash command. A command skill named like any other skill fails the build. Sync-back strips the injected key before recovering an edited command skill into its command. `mcp_config.json` syncs with `harnesses/antigravity/mcp_config.json` but is not linked into `~/.gemini/config`; bootstrap writes its `mcpServers` entries into the live file, keeping `headers` and `env`. `hooks.json` is handled the same way with its top-level hook names as the entries, so other tools' named hooks in `~/.gemini/config/hooks.json` survive; the public file declares none, and tool overlays layer their named entries. No `agy` wrapper is generated. Links that give T3 Code's per-provider `--gemini-dir` folders the live rule, MCP servers and hooks are the `t3code-antigravity` tool overlay's, not the harness build's.

## OpenCode Harness Mapping

The OpenCode harness copies `harnesses/opencode/` into the output root, syncs `opencode.jsonc` as a settings file, merges registry commands into `commands/` (a collision with a harness command fails the build), stages OpenCode-only skills under `skills/` (registry skills reach OpenCode through `~/.agents/skills`), and generates the `air-opencode-*` helpers. It generates no agents. OpenCode loads the generated global `AGENTS.md`. Reserve `instructions` in `opencode.jsonc` for additional files.
