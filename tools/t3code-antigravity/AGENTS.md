# T3 Code Antigravity links

Gives Antigravity sessions that T3 Code starts the same global rule, MCP servers and hooks as `agy` run from a terminal. The tool is only `tool.json`; it has no skills, hooks or settings layers.

T3 Code runs Antigravity as `agy acp --gemini-dir <provider folder>` with a private folder per provider instance under `${T3CODE_HOME:-~/.t3}/<userdata|dev>/providers/antigravity/`, and links only `config/skills` from `~/.gemini/config`. `agy acp` reads the rule, MCP servers and hooks from `<gemini-dir>/config/` (verified against CLI 1.5.21).

- `tool.json` declares three `links` that make bootstrap point `AGENTS.md`, `mcp_config.json` and `hooks.json` in each existing provider folder's `config/` at the live `~/.gemini/config` files, so entries bootstrap writes there and later `agy` edits reach T3-hosted sessions too.
- Bootstrap replaces an empty file, which T3 creates for `mcp_config.json`, and keeps a file with content or a directory with a warning.
- A provider folder T3 creates after a bootstrap gets the links on the next one.
- Deleting this directory stops linking. Links an earlier bootstrap made stay in the provider folders until they are removed by hand or T3 recreates the folder.

There are no tests here; the link contract (glob targets, replacement rules) is tested in registry-cli and described under Tool Overlays in the [generation contracts](../../docs/internal/references/registry-generation.md#tool-overlays-tools).
