# Command guards

Tool overlay for `PreToolUse` hooks that block shell commands in Claude Code and Codex before they run and tell the agent what to do instead.

## Heredoc guard

Blocks shell heredocs and tells the agent to write the content with its file tools (Write or Edit in Claude Code, `apply_patch` in Codex) and pass the file path instead.

- `harnesses/claude-code/settings.json` and `harnesses/codex/config.toml` each declare it as an inline shell command that runs one `grep -E` over the JSON payload on stdin and starts no interpreter. A match exits 2 with the reason on stderr, which both harnesses treat as a block and return to the agent.
- Matching stays in `grep` because shell `case` and `${var%pattern}` matching backtrack quadratically on long lines: a 100 KB command full of `<<` took seconds to minutes in bash 3.2 and zsh, past the hook's timeout. `grep -E` decides the same input in milliseconds.
- A command is blocked when it contains `<<` (not part of a `<<<` here-string), followed by an optional `-`, an optional space and a delimiter that starts with a letter, `_`, a backslash or a quote, and the command contains a newline after it. A literal `\n` in the command text, such as one inside a quoted string, does not count. Single-line uses of `<<`, such as bit shifts, and here-strings pass. A multi-line command with `<<` followed by a word, such as a bit shift in an inline script, is also blocked.

## Git hook bypass guard

`hooks/guardGitBypass.ts` blocks commands that skip Git hooks (`--no-verify` or `-n`), change or override `hook.*` configuration, replace the Git configuration that holds the hooks through `GIT_CONFIG_*` variables, write GitHub gists, or change Gitleaks exceptions. The build ships it into `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/`; `harnesses/claude-code/settings.json` and `harnesses/codex/config.toml` run it from there. It catches flags later in a command, config overrides and shell wrappers, which the argv-prefix rules in the Codex harness's `rules/default.rules` cannot.

## Maintenance

- Codex runs untrusted hooks only after approval: approve each guard once per machine with `/hooks`, and again after it changes.
- `tool.json` lists each guard's marker under `owns`, so settings sync routes harness edits to these entries back here.
- Tests in `__tests__/` run with `just test` in this directory and through root `just test` (`just tools test`); `just coverage` gates the scripts in `hooks/`. Delete this directory to remove every guard.
- `.state/` is ignored and holds local research data, such as harness approval prompts collected from session history. It contains machine paths and must stay out of commits and fixtures.
