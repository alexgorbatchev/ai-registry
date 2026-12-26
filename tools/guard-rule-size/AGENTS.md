# Rule-file size guard

A `PreToolUse` ratchet guard that caps protected rule files at 24,000 UTF-8 bytes in Antigravity and Claude Code. It takes `antigravity` or `claude_code` as its first argument.

## Parts

- `hooks/guardRuleSize.ts` is the guard. The build ships it into `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/`.
- `harnesses/antigravity/hooks.json` registers top-level `"guard-rule-size"` on `PreToolUse` (`write_file|edit_file`) with `antigravity`; bootstrap writes that entry into `~/.gemini/config/hooks.json`.
- `harnesses/claude-code/settings.json` registers `PreToolUse` (`Write|Edit|MultiEdit`) with `claude_code`.
- `tool.json` owns `guardRuleSize.ts`, so settings sync routes harness edits to these entries back here.

## Behavior

- **Protected paths:** basename `AGENTS.md`, `GEMINI.md`, or `CLAUDE.md`, or paths matching `/(?:\.agents|\.agent|_agents|_agent)/rules/[^/]+\.md$` (relative paths resolve against the hook input's `cwd`). Any other path is allowed immediately.
- **Ratchet rule:** allows writes and edits whose resulting UTF-8 byte length is `<= 24,000` bytes. If an existing file already exceeds 24,000 bytes, allows edits that strictly reduce its byte size (`newBytes < oldBytes`) and denies edits that keep or increase its size.
- **Edit simulation:** computes the resulting byte length in memory for Antigravity `write_file` (including `Append: true`) and `edit_file` (`Target`/`Replacement` and `Edits`), and for Claude Code `Write`, `Edit` (`replace_all`), and `MultiEdit`. Missing files or unmatched/unparseable edits are allowed so the tool reports its own error.
- **Harness output and fail-open:** Antigravity always receives valid JSON (`{"decision":"allow"}` or `{"decision":"deny","reason":...}`) and exit code `0`, including on invalid input or unexpected errors, because Antigravity blocks tools on `{}` or nonzero exit. Claude Code prints nothing on allow, prints `hookSpecificOutput` JSON on deny, and exits `1` (non-blocking error) with a message on stderr on unexpected errors.

## Tests

`__tests__/guardRuleSize.test.ts` runs with `just test` in this directory and through root `just test` (`just tools test`); `just coverage` gates `hooks/` at 90% of lines and functions.
