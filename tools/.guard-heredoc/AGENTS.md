# Heredoc guard

Disabled. To enable it, rename `tools/.guard-heredoc` to `tools/guard-heredoc`, run `just build`, and apply it with `just bootstrap -y` from the primary checkout.

Blocks shell heredocs in Claude Code and Codex Bash calls and tells the agent to write the content with its file tools (Write or Edit in Claude Code, `apply_patch` in Codex) and pass the file path instead.

## Parts

- There is no script. `harnesses/claude-code/settings.json` and `harnesses/codex/config.toml` each declare one `PreToolUse` hook on Bash: an inline shell command that runs one `grep -E` over the JSON payload on stdin and starts no interpreter. A match exits 2 with the reason on stderr, which both harnesses treat as a block and return to the agent.
- The two declarations carry the same pattern with harness-specific messages. Change the pattern in both, and keep `heredocs are disabled` in both messages: `tool.json` owns that text, so settings sync routes harness edits to these entries back here.
- Codex runs untrusted hooks only after approval: approve this one once per machine with `/hooks`, and again after it changes.

## Matching

- A command is blocked when it contains `<<` (not part of a `<<<` here-string), followed by an optional `-`, an optional space and a delimiter that starts with a letter, `_`, a backslash or a quote, and the command contains a newline after it. A literal `\n` in the command text, such as one inside a quoted string, does not count. Single-line uses of `<<`, such as bit shifts, and here-strings pass. A multi-line command with `<<` followed by a word, such as a bit shift in an inline script, is also blocked.
- Keep matching in `grep`. Shell `case` and `${var%pattern}` matching backtrack quadratically on long lines: a 100 KB command full of `<<` took seconds to minutes in bash 3.2 and zsh, past the hook's timeout. `grep -E` decides the same input in milliseconds.

## Tests

Root `just tools` skips this directory while it is disabled. Run `just -f tools/.guard-heredoc/justfile check` to run `__tests__/heredocGuard.test.ts`, which reads the command from both harness files and runs it under every available shell (`/bin/sh`, `bash`, `zsh`, `dash`) against blocked and allowed samples; there is no `coverage` recipe because there is no script to measure.
