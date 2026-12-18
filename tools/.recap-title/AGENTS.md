# Recap title

Disabled. To enable it, rename `tools/.recap-title` to `tools/recap-title`, run `just build`, and apply it with `just bootstrap -y` from the primary checkout.

A `UserPromptSubmit` hook for Claude Code and Codex that injects instructions for retitling the Herdr pane running the session. T3 Code thread retitling is disabled inside the script to preserve manually set titles.

## Parts

- `hooks/recapTitle.ts` is the hook. When enabled, the build ships it into `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/`; `harnesses/claude-code/settings.json` and `harnesses/codex/config.toml` register it on `UserPromptSubmit`.
- It imports the harness's shared Herdr and T3 Code helpers from `../../../harnesses/claude-code/hooks/` (`herdr.ts`, `t3.ts`). A change to those helpers can break this hook while it is disabled, because nothing checks it then.
- `tool.json` owns `recapTitle.ts`, so harness edits to these entries sync back here.
- Codex runs untrusted hooks only after approval: approve this one once per machine with `/hooks`, and again after it changes.

## Behavior

- **Herdr** (`HERDR_PANE_ID` set and the pane runs the hook): injects an instruction to end each turn by setting the Herdr pane title with `herdr pane report-metadata <pane> --source recap --title '<project>: <recap>'`. The hook writes the project itself, from the pane's workspace label (`herdr workspace get`) or else the session directory name, so the agent supplies only the recap. It writes the pane ID, binary, and socket into the command literally because Codex's `shell_environment_policy.inherit = "core"` withholds Herdr variables from the agent's shell, while hook processes still receive them.

## Tests

Root `just tools` and `just typecheck` skip this directory while it is disabled. Run `just -f tools/.recap-title/justfile check` to check formatting, lint and the tests in `__tests__/`, with 90% line and function coverage over every script in `hooks/`.
