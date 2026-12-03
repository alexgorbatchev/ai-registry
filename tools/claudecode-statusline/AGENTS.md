# Claude Code status line script

Replaces the registry's Claude Code status line with a script installed outside the registry, on machines that have it.

- `harnesses/claude-code/settings.json` sets `statusLine.command` to `bun "$HOME/.claude/statusline.js"`. The value replaces the public `jq` status line in `harnesses/claude-code/settings.json`, which applies only on machines where this tool is skipped.
- `tool.json` requires `~/.claude/statusline.js`, which the status line's own installer writes; the registry does not ship or version that script. A machine without it skips the tool and keeps the `jq` status line.
- `tool.json` owns `/.claude/statusline.js`, so a Claude Code edit to a status line command containing that path syncs back here instead of into the public settings.
