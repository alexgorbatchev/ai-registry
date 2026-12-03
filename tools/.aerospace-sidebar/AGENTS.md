# Aerospace sidebar notifications

Disabled. To enable it, rename `tools/.aerospace-sidebar` to `tools/aerospace-sidebar`, run `just build`, and apply it with `just bootstrap -y` from the primary checkout.

Pushes an aerospace-sidebar card with the agent's final message when a Claude Code or Codex turn ends in a T3 Code thread or a Herdr pane.

## Parts

- `hooks/turnNotification.ts` is a `Stop` hook shared by Claude Code and Codex; `harnesses/claude-code/settings.json` and `harnesses/codex/config.toml` run it with the agent (`claude` or `codex`) as its argument. `hooks/readT3Thread.ts` reads the T3 thread and ships beside it.
- Both scripts import the harness's shared Herdr and T3 Code helpers from `../../../harnesses/claude-code/hooks/` (`herdr.ts`, `t3.ts`). A change to those helpers can break this hook while it is disabled, because nothing checks it then.
- `tool.json` owns `turnNotification.ts`, so harness edits to these entries sync back here.

## Behavior

When `aerospace-sidebar` is on `PATH` and the session runs in a T3 Code thread or a Herdr pane, the hook pushes a card with the agent's final message (`last_assistant_message`) as its markdown body and the agent's icon. The body (`--markdown`) keeps line breaks with at most one blank line in a row and is cut to 300 characters where no link, code, emphasis or strikethrough span is left open. An `aerospace-sidebar` older than an option exits 64 for it, and the hook then pushes again without it: first without `--key`, then also without `--markdown` (v0.0.1 has neither), skipping an attempt that would repeat the last. Outside T3 and Herdr, or without the CLI, it does nothing; it exits 1 only when the agent argument is missing or the push fails.

- **T3 Code** (`resolveT3Session` finds a thread; it wins over Herdr): the hook reads the thread with `"$T3CODE_CLI_PATH" thread show <thread> --json --messages 0`, falling back to `t3` on `PATH`. The card is titled with the thread's title, else the session folder, keyed `t3:<thread>` (`t3:codex:<session>` for a top-level Codex thread), and clicking it opens the thread through `--open t3code://threads/<environment>/<thread>`, built from the thread's hosted `link`. When the hook cannot name the thread (a top-level Codex thread) or the T3 server does not answer, clicking runs `open -b "$__CFBundleIdentifier"` to bring the app forward.
- **Herdr** (`HERDR_PANE_ID` set and the pane runs the hook): the card is titled with the project (the Herdr workspace label, else the session folder, as in the recap title), keyed to the pane (`--key herdr:<pane>`) so each pane keeps one card that later turns replace, and clicking it runs `herdr agent focus <pane>` and then `open -b "$__CFBundleIdentifier"` to bring the terminal forward.

## Tests

Root `just tools` and `just typecheck` skip this directory while it is disabled. Run `just -f tools/.aerospace-sidebar/justfile check` to check formatting, lint and the tests in `__tests__/`, with 90% line and function coverage over every script in `hooks/`.
