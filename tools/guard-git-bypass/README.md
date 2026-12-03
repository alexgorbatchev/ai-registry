# Git hook bypass guard

Tool overlay with a `PreToolUse` hook that blocks Claude Code and Codex Bash calls which skip Git hooks (`--no-verify` or `-n`), change or override `hook.*` configuration, replace the Git configuration that holds the hooks through `GIT_CONFIG_*` variables, write GitHub gists, or change Gitleaks exceptions. A blocked call returns the reason to the agent and tells it to fix the finding or ask the user to run the command.

- The build ships `hooks/guardGitBypass.ts` into `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/`; `harnesses/claude-code/settings.json` and `harnesses/codex/config.toml` run it from there.
- It catches flags later in a command, config overrides and shell wrappers, which the argv-prefix rules in the Codex harness's `rules/default.rules` cannot.
- Codex runs untrusted hooks only after approval: approve this one once per machine with `/hooks`, and again after it changes.
- `tool.json` lists the script name under `owns`, so settings sync routes harness edits to these entries back here.

Tests in `__tests__/` run with `just test` in this directory and through root `just test` (`just tools test`); `just coverage` gates `hooks/`. Delete this directory to remove the guard.
