# Git hook bypass guard

A `PreToolUse` hook that blocks Claude Code and Codex Bash calls which would skip the publication checks Git hooks run. A blocked call returns `Blocked: <reason>` to the agent and tells it to fix the finding or ask the user to run the command.

## Parts

- `hooks/guardGitBypass.ts` is the guard. The build ships it into `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/`; `harnesses/claude-code/settings.json` and `harnesses/codex/config.toml` run it there on Bash calls.
- `tool.json` owns `guardGitBypass.ts`, so settings sync routes harness edits to these entries back here.
- The Codex harness's `harnesses/codex/rules/default.rules` forbids hook-skipping, gist and Gitleaks exception commands by argv prefix, which needs no trust step. This hook catches what prefixes cannot: flags later in a command, config overrides and shell wrappers. When the set of blocked commands changes, review both.
- Codex runs untrusted hooks only after approval: approve this one once per machine with `/hooks`, and again after it changes.

## What it blocks

`findViolation` parses the command with `shell-quote` into simple commands, one per control operator and per line, strips wrappers (`command`, `env`, `exec`, `nohup`, `sudo`, `time`, `xargs` and leading variable assignments), and blocks:

- `--no-verify` after any Git subcommand, and a short flag group containing `n` for `git commit` and `git am`.
- `-c` or `--config-env` with a `hook.*` key before the subcommand, and `git config` writes to `hook.*` keys (reads such as `--get` and `--list` pass).
- `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM`, `GIT_CONFIG_NOSYSTEM`, `GIT_CONFIG_COUNT`, `GIT_CONFIG_PARAMETERS` and `GIT_CONFIG_KEY_<n>`/`GIT_CONFIG_VALUE_<n>` assignments.
- Gist writes: `gh gist create|edit|new|rename`, and `gh api` calls on a `gists` path whose method is not `GET` (a body field implies `POST`).
- Gitleaks exception changes: a `gitleaks-disable*` executable or the dotfiles' `tools/gitleaks/disable.ts`.

It recurses into `eval` and `sh`/`bash`/`zsh`/`dash -c` scripts. Heredoc bodies are dropped unless a shell reads them. When `shell-quote` rejects a valid expansion, the guard splits on whitespace and control characters instead, so the words are still inspected. Malformed hook input exits 2.

## Tests

`__tests__/guardGitBypass.test.ts` runs with `just test` in this directory and through root `just test` (`just tools test`); `just coverage` gates `hooks/` at 90% of lines and functions. `shell-quote` resolves from the repository root's `node_modules` in the installed copy, so keep it in the root `package.json`.
