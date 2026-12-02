# T3 Code Antigravity links

Tool overlay that gives Antigravity sessions T3 Code starts the same global rule, MCP servers and hooks as `agy` run from a terminal.

T3 Code runs Antigravity as `agy acp --gemini-dir <provider folder>` with a private folder per provider instance under `${T3CODE_HOME:-~/.t3}/<userdata|dev>/providers/antigravity/`, and links only `config/skills` from `~/.gemini/config`. `agy acp` reads the rule, MCP servers and hooks from `<gemini-dir>/config/` (verified against CLI 1.5.21).

`tool.json` therefore declares links that make bootstrap point `AGENTS.md`, `mcp_config.json` and `hooks.json` in each existing provider folder's `config/` at the live `~/.gemini/config` files, so entries bootstrap writes there and later `agy` edits reach T3-hosted sessions too. Bootstrap replaces an empty file, which T3 creates for `mcp_config.json`, and keeps a file with content or a directory with a warning. A provider folder T3 creates after a bootstrap gets the links on the next one.

Delete this directory to stop linking. Links an earlier bootstrap made stay in the provider folders until they are removed by hand or T3 recreates the folder.
