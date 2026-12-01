---
name: codex-config
description: Use when configuring Codex local clients, project `.codex/` layers, profiles, providers, approvals, permissions, hooks, MCP servers, or enterprise policy files, including `~/.codex/config.toml`, `.codex/config.toml`, `requirements.toml`, and Codex configuration precedence or override behavior.
author: alexgorbatchev
metadata:
  created_on: 2026-09-28 13:58
  last_modified: 2026-12-01 11:00
  status: current
---

Ground answers in the checked-in snapshot under `<%- repo_root %>/harnesses/codex/docs/`, then verify against the linked OpenAI docs (`https://developers.openai.com/codex/config-reference`) when current release behavior matters.

## Workflow

1. Select the config surface: `config.toml` for user, project, profile, provider, tool, sandbox, MCP, and UI settings; `requirements.toml` for admin-enforced policy constraints; `hooks.json`, `.codex/`, and `AGENTS.md` for layered project behavior.
2. Resolve precedence (highest to lowest):
   - CLI flags and `--config` overrides
   - Selected profile (`--profile <name>`)
   - Trusted project `.codex/config.toml` from project root down to cwd (closest wins)
   - User `~/.codex/config.toml` -> system `/etc/codex/config.toml` -> built-in defaults
   - Admin `requirements.toml` can still forbid values allowed by lower layers.
3. Choose the narrowest scope: project `.codex/config.toml` for repo-specific behavior, user `~/.codex/config.toml` for cross-repo personal defaults, and `[profiles.<name>]` for repeatable modes.
4. Load [references/configuration.md](references/configuration.md) when you need exact TOML key families, named permission-profile syntax, provider/MCP/tool knobs, or `requirements.toml` policy constraints.
5. Load [references/harness-maintenance.md](references/harness-maintenance.md) before changing checked-in Codex harness policies, synced settings, exec rules, hooks, or Codex-only skills under `<%- repo_root %>/harnesses/codex/`.

## Working rules

- Treat `config.toml` and `codex --config ...` values as TOML, not JSON.
- Approval policy and sandbox mode are separate controls, and `default_permissions` / `[permissions.<name>]` further tighten or expand filesystem and network access beyond the coarse sandbox label. Do not recommend `approval_policy = "never"` with `sandbox_mode = "danger-full-access"` unless the user explicitly accepts that risk (with an external trust or isolation boundary) and no admin policy forbids it.
- Untrusted projects skip project-local `.codex/config.toml`, hooks, and rules entirely while user and system config still load.
- Relative paths in a project `.codex/config.toml` resolve from the `.codex/` directory containing that file.
- Keep persistent configuration distinct from mutable `CODEX_HOME` runtime state (`auth.json`, `history.jsonl`, logs, caches).
- For built-in OpenAI routing changes, prefer `openai_base_url` over defining a duplicate custom provider.
- In a single config layer, define hooks in either `hooks.json` or inline `[hooks]`; if both exist, Codex loads both and warns.
- In this registry, edit Codex harness source under `<%- repo_root %>/harnesses/codex/` and run `just build`; never hand-edit `<%- output_dir %>/codex/`.
