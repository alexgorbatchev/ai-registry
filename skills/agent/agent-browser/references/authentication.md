# Authentication

Non-obvious auth behaviors, personal-browser/2FA boundaries, and plugin contracts. Run `agent-browser auth --help`, `state --help`, and `plugin --help` for flags and syntax; see [trust-boundaries.md](trust-boundaries.md) for secret-handling rules and [session-management.md](session-management.md) for `--restore` persistence.

## Choosing an auth mechanism

- **Auth vault (`auth save` / `auth login`)**: preferred for reusable password logins so credentials stay out of CLI args and transcripts. Always save with `--password-stdin`.
- **File-based cookie import (`cookies set --curl <file>`)**: preferred when authenticating from a user's browser request; auto-detects JSON, Copy-as-cURL, and bare Cookie headers without echoing cookie values on error.
- **Browser state import (`--auto-connect state save <path>` + `--state <path>`)**: reuses cookies and storage from an already-logged-in Chrome (covers SSO/OAuth/2FA). Inspecting a user's personal browser requires explicit user approval; `--remote-debugging-port` exposes full browser control on localhost, so close that Chrome instance when done.
- **`--profile <name|path>` vs `--restore`**: `--profile` persists the full Chrome user-data directory (cookies, IndexedDB, service workers, cache), whereas `--restore` persists cookies and storage only.

## Storage restoration quirks (`state load`, `--state`, `--restore`)

Saved `localStorage` and `sessionStorage` are written through Chrome DevTools (not page JavaScript) and only while the page is on the saved origin. If an origin redirects elsewhere or fails to load, its storage is skipped while remaining origins still load:

- `state load` reports skipped entries under `skippedOrigins`.
- Launch-time `--state` and `--restore` report them under `restoreSkippedOrigins` in `session info --json`.

## `auth login` and `--no-navigate`

- `auth login` filters candidate controls by layout size, computed visibility and opacity, and disabled/readonly state, including custom CSS selectors. If a matched credential field is replaced or redirects focus before entry, login fails without submitting.
- Use `--no-navigate` when the login form is reached through stateful steps (in-page click, consent dismissal, challenge clearance). It requires an existing active top-level HTTP(S) page and checks that its scheme, host, and effective port match the effective credential URL before filling (paths, queries, and fragments may differ; submit-triggered navigation still runs).
- Command-level `--url` overrides stored profile or credential-provider URL metadata. With `--no-navigate`, `--url` serves as the expected-origin constraint rather than a navigation target (use this for hosted identity-provider redirects).

## Two-factor authentication (2FA)

Never circumvent personal-session 2FA boundaries. Launch `--headed`, stop after primary login, and have the user complete 2FA manually in the browser window while waiting for the post-login destination with an extended `--timeout` (for example `--timeout 120000`), then persist state with `state save` or `--restore`.

## Credential and capability plugins

- Configure plugins in `~/.agent-browser/config.json` or an explicitly loaded `--config <path>` (`"plugins": [{"name", "command", "capabilities"}]`, speaking `agent-browser.plugin.v1` over stdio JSON). Auto-discovered `./agent-browser.json` ignores `plugins` with a warning.
- Resolve vault secrets just-in-time with `auth login <name> --credential-provider <plugin> --item <ref>` (combinable with `--no-navigate`, `--url`, and selector overrides). The secret stays in memory and does not enter process args or normal output.
- Gate plugin capabilities separately with `--confirm-actions plugin:<name>:<capability>` (for example `plugin:vault:credential.read`, `plugin:cloud-browser:browser.provider`, `plugin:stealth:launch.mutate`).
- `plugin run` is for `command.run` and custom capabilities only; core capabilities use their dedicated commands (`auth login`, `--provider`, local launch).
- Diagnostic redaction vs trust: credential resolution, browser launch/cleanup, and launch-mutation errors omit plugin response error text and unsupported protocol values from diagnostics, whereas manifest discovery and `plugin run` keep detailed errors. Plugins remain trusted local executables and are not sandboxed — never put vault tokens or passwords in plugin command args (use the vault vendor's own session or external environment).
