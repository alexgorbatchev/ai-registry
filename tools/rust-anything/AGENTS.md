# rust-anything MCP server

Registers the `rust-anything` MCP server for Codex only: `harnesses/codex/config.toml` runs `<%- env('HOME') %>/.cargo/bin/rust-anything mcp`.

- `tool.json` requires `~/.cargo/bin/rust-anything`, so machines without the installed binary skip the tool. The binary's installation is outside the registry.
- `tool.json` owns `/rust-anything`, so Codex edits to values containing the binary path sync back here.
- The `rust-anything` skill is not part of this overlay. It is vendored at `skills/agent/rust-anything` from upstream `erkamyaman/rust-anything`, tracked in `skills-lock.json`, and ships to every harness whether or not this tool applies. To retire the tool completely, remove that skill and its lock entry as well.
