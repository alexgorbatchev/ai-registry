# Approval prompt guard

A `PreToolUse` hook that blocks Bash calls the harness itself would stop for approval, and tells the agent how to rewrite them so the command runs without a prompt. Each harness has its own rules: the script takes `claude_code` or `codex` as its first argument.

## Parts

- `hooks/guardApprovalPrompts.ts` is the guard. The build ships it into `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/`; `harnesses/claude-code/settings.json` and `harnesses/codex/requirements.toml` run it there on Bash calls.
- It parses commands with `web-tree-sitter` and the `tree-sitter-bash` wasm grammar, the grammar both harnesses use for their own checks. Both packages are pinned in the root `package.json` because the installed copy resolves imports from the repository root's `node_modules`; keep `tree-sitter-bash` on the minor version Codex pins (`codex-rs/Cargo.toml`). Loading the grammar adds about 25 ms per call.
- `tool.json` owns `guardApprovalPrompts.ts`, so settings sync routes harness edits to these entries back here.
- Bootstrap installs the layered Codex `requirements.toml` into `/etc/codex/requirements.toml` so Codex loads this hook as `Managed` without `/hooks` approval.

## What it blocks

Codex (`findCodexPrompt`) mirrors Codex's dangerous-command check (`codex-rs/shell-command/src/command_safety/is_dangerous_command.rs`): an `rm` whose literal options include `-f` or `--force` before `--`, found in any command of a script that parses without errors, including behind `sudo`, `env` assignments, a `trap` action and a `bash`, `sh` or `zsh` `-c`/`-lc` script. Like Codex it reads only words whose spelling is their runtime value, and treats more than eight nested wrappers as dangerous. Codex asks for these even with sandbox approvals off.

Claude Code (`findClaudePrompt`) covers the triggers of its removal safety check that can be told from the command text:

- zsh parameter flags such as `${(f)...}` in a command tree-sitter-bash cannot parse. Claude Code asks for every command it cannot parse; other parse errors are not blocked, because Claude Code's parser accepts many commands this grammar rejects.
- An `rm` target that starts with a command substitution.
- An `rm` target that starts with an unguarded `$VAR` or `${VAR}`, has an unquoted glob, and names a variable the hook's environment does not set. The fix the guard suggests, `"${VAR:?}"`, is the rewrite Claude Code's own message says passes the check.

Claude Code decides variable targets partly from runtime state: the same `rm -f $C/*.png` is stopped in one session and passes in another. The last rule therefore also blocks commands Claude Code would have run. Before changing it, replay recorded sessions to compare how many prompts a rule prevents with how many commands it blocks needlessly. Claude Code transcripts record each prompt in `permissionDecision` (`source` `user_temporary`, `user_reject` or `user_abort`, `circuitBreaker` `dangerousRemoval`); Codex does not record prompts in its rollouts, but T3 Code keeps them as `command` runtime requests.

## Tests

`__tests__/guardApprovalPrompts.test.ts` runs with `just test` in this directory and through root `just test` (`just tools test`); `just coverage` gates `hooks/` at 90% of lines and functions.
