# Session Management

Persistence, idle-shutdown, and shared-browser tab-pinning contracts. Run `agent-browser session --help` and `agent-browser tab --help` for flags and syntax.

## Worktree session IDs

`agent-browser session id --scope worktree --prefix <name>` resolves in order: Git worktree root -> Git repository root -> canonical current directory. Session and restore names accept Unicode letters and numbers, hyphens, and underscores only (spaces are rejected).

## Persistence (`--session` vs `--restore`)

- `--session` alone isolates the daemon/browser context and does **not** persist state — closing or shutting down discards transient state and tabs.
- `--restore` (with no value, uses `--session` as the restore key) loads saved cookies and storage before navigation and saves on `close`, daemon shutdown, idle timeout, compatible relaunch, and periodically after commands settle — including while idle, capturing background token refreshes — at most once per `AGENT_BROWSER_AUTOSAVE_INTERVAL_MS` (default `30000`; set `0` to save on close only).
- `--restore-save auto` (default) skips auto-save if restore or `--restore-check-url` / `--restore-check-text` / `--restore-check-fn` validation failed. `never` also disables periodic autosave.
- Diagnose restore or launch issues with `agent-browser --session "$SESSION" session info --json`.
- Do not construct manual file paths under `~/.agent-browser/sessions/`; use `--restore` for managed agent persistence or explicit `state save` / `state load` / `--state <path>` for portable JSON files.

## Idle shutdown

The daemon exits after 1 hour without commands or dashboard input by default (`--idle-timeout <time>` or `AGENT_BROWSER_IDLE_TIMEOUT_MS`; `0` disables; values overflowing milliseconds warn and are ignored). Headed, Safari/iOS WebDriver, and user-attached browsers are exempt from the default timeout; provider-owned cloud browsers are not exempt.

## Shared browser (`--cdp`, `--auto-connect`, `connect`) and `--pin-tab`

Full isolation applies only when each session launches its own browser. Sessions attached to one Chrome via `--cdp` or `--auto-connect` share cookies and storage; only tab selection separates them, and without `--pin-tab`, `open` navigates the shared active tab so concurrent sessions collide.

Pass `--pin-tab` (`AGENT_BROWSER_PIN_TAB=1`) on the first command of every session sharing one Chrome:

- Every session persists its bound CDP `targetId` across daemon restarts. With `--pin-tab`, attaching with no existing binding opens a fresh tab instead of adopting an existing one.
- If the bound tab is closed, commands fail with `tab_gone` instead of falling back to another tab. JSON output includes `"code": "tab_gone"`, `data.targetId`, and optional sanitized `data.lastUrl` (HTTP(S) URLs with credentials, query strings, and fragments stripped, or `about:blank`; opaque URLs such as `data:` are omitted; in `batch --json`, the recovery object is under `result` instead of `data`). Recover with `tab new <url>` or `tab list`.
- Other sessions' `tab <ref>` cannot steal a pinned tab while the pinning session runs — the switch fails with `tab_locked` naming the owner.
- `--pin-tab` is sticky per session across daemon restarts. `close` releases the pin; `--no-pin-tab` turns it off explicitly.
- Use `targetId` from `tab list --json` when referencing tabs across sessions or daemon restarts (`t<N>` IDs are per-daemon counters).
- `connect <port|url>` waits up to 2 seconds if the debugging port is not open yet and keeps the session attached until `close`; if the external browser exits, later commands fail rather than launching a local browser.
