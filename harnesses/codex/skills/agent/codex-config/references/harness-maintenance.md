# Codex harness maintenance

Edit Codex harness sources under `<%- repo_root %>/harnesses/codex/`, then run `just build` from `<%- repo_root %>` and `just bootstrap` to apply `<%- output_dir %>/codex/` to `${CODEX_HOME:-~/.codex}`. Restart Codex afterward because config and rules load at startup.

## Synced settings and live-only keys

- `harnesses/codex/config.toml` is a synced settings file reconciled with `${CODEX_HOME:-~/.codex}/config.toml` on every build, preserving comments (`/model`, MCP, and feature edits made in Codex flow back into source).
- Live-only keys stay in the live file and never sync back to source: `projects.*`, `notice`, `skills.config`, `hooks.state`, `notify`, `marketplaces.openai-bundled`, `marketplaces.openai-primary-runtime`, `mcp_servers.cua_repl`, `tui.model_availability_nux`, `mcp_servers.*.env`, `mcp_servers.*.http_headers`, and `mcp_servers.node_repl` — except `mcp_servers.node_repl.env.NODE_REPL_TRUSTED_SERVICES`, whose registry JSON entries merge into the live object only while the app-written server declares a `command` or `url` transport (otherwise no `node_repl` table is emitted because Codex refuses to start on a transportless server).
- The build trusts every git checkout under folders listed in `AI_REGISTRY_CODEX_TRUSTED_DIRS` by adding live-only `projects.<path>.trust_level = "trusted"` entries so generated and Codex-recorded trust merge.
- `harnesses/codex/hooks.json` is also a synced settings file so installer-added hooks show up as registry changes. Keep registry-owned hooks in `harnesses/codex/config.toml`.

## Exec rules and hooks

- Use `harnesses/codex/rules/default.rules` for argv-prefix command rules (`decision = "allow" | "prompt" | "forbidden"`), which need no trust step. Prefer `forbidden` for disallowed commands and `prompt` only when user review should remain possible. Include `match` and `not_match` examples for startup validation, and verify with:
  ```bash
  codex execpolicy check --pretty --rules harnesses/codex/rules/default.rules -- <command...>
  ```
- Prefix rules do not catch flags later in a command, config overrides, or shell wrappers; those rely on the shared `guardGitBypass.ts` hook registered in `harnesses/codex/config.toml` (alongside `recapTitle.ts`). The `tools/aerospace-sidebar/` overlay adds the `turnNotification.ts` Stop hook.
- Codex runs hooks registered in `config.toml` only after each hook is approved once per machine with `/hooks`, and again after any edit.
- Keep project-local `.codex/config.toml` and `.codex/rules/` in target repositories unless this registry itself needs them; add `requirements.toml` only for enforced policy boundaries.

## Codex-only skills and output contract

- Place Codex-only skills at `harnesses/codex/skills/{agent,user}/<skill-name>/SKILL.md` (use `skills/{agent,user}/` for cross-harness skills). Load `skill-writer` for authoring, metadata, and review rules.
- A Codex-only skill sharing a name with a registry skill fails the build because Codex loads both `${CODEX_HOME:-~/.codex}/skills` and `~/.agents/skills`.
- The build stages `system/system.md` to `AGENTS.md`, packages registry commands as explicit-invocation skills (`agents/openai.yaml`), merges harness skills, and leaves Codex's unmanaged `skills/.system/` untouched.
- Validate changed Codex skills with `bun <%- repo_root %>/skills/agent/skill-writer/scripts/quick-validate.ts harnesses/codex/skills/{agent,user}/<skill-name>`, then run `just build` and inspect `<%- output_dir %>/codex/`.
