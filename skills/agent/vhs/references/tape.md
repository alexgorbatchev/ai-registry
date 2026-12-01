# Tape and settings contract (VHS v0.12.1)

Non-obvious syntax, settings, synchronization, key, output, and include behavior for VHS v0.12.1.

## Lexical rules

- Command and setting names are case-sensitive CamelCase (`Wait+screen`, `True`, `type` fail).
- Strings use `"`, `'`, or `` ` `` and are literal until the closing delimiter or newline: **backslash does not escape the delimiter** and `\n` is not converted to a newline by VHS. Pick an unused delimiter or split typing across consecutive `Type` lines without `Enter`. Strings cannot span lines; JSON theme objects may span lines, but the lexer stops at the first `}` (flat objects only).
- Quote `#RRGGBB` colors, paths with spaces or leading `/`, values starting with digits, and reserved keywords used as data.
- VHS has no tape variables, string interpolation, loops, conditionals, assertions, `Exec`, or mouse/resize commands (`$VAR` in `Output` stays literal; generate distinct tapes externally when needed).

## Settings and block order

- Place `Output`, `Require`, and all `Set` directives (including those expanded via `Source`) in one initial contiguous block. The first other command — **including `Env`** — ends that block; later `Set` directives warn and are ignored except `Set TypingSpeed`.
- `Env` and `Set Shell` anywhere in the expanded tape are pre-scanned before shell startup. To change a variable mid-session, type the shell's native assignment command (`export`, `set -gx`, `$env:...`).
- **`Shell`** accepts only `bash` (Unix default), `zsh`, `fish`, `nu`, `osh`, `xonsh`, `powershell`, `pwsh`, or `cmd` (Windows default) — arbitrary paths/arguments are rejected. Rendering starts with a stock colored `> ` prompt and omits interactive rc/profiles and history (bash/zsh/fish/pwsh/osh/xonsh); interactive aliases/dotfiles are absent unless loaded explicitly under `Hide`.
- **Geometry**: `Columns`/`Rows` derive even pixel dimensions from measured browser font/grid; **cannot combine `Width`+`Columns` or `Height`+`Rows`** in either order (mixing `Columns`+`Height` or `Width`+`Rows` is allowed). Explicit pixel `Width`/`Height` (defaults `1200`/`600`) must be **even** for `yuv420p` MP4/WebM; usable area subtracts `2*Padding` (default `60`), `2*Margin` (default `0`, applied only when `MarginFill` is nonempty), and `WindowBarSize` (default `30` when `WindowBar` is set).
- **Exact types and defaults**:
  - `WindowBar`: `Colorful`, `ColorfulRight`, `Rings`, `RingsRight`, or `""` (exact case).
  - `CursorBlink`: unquoted `true` or `false` (default `true`; set `false` for stills).
  - `TypingSpeed`: default `50ms`; accepts `ms`, `s`, or bare seconds (**rejects `m`** — use `60s`).
  - `LetterSpacing`: quote negative values if used.
  - `WaitTimeout`: default `15s`. `WaitPattern`: default `/>$/`.
  - `LoopOffset`: **percent** 0–100 (`20` and `20%` both mean 20%, not frame count or seconds); rotates all video outputs sharing the capture sequence.
  - `PlaybackSpeed`: output timestamp multiplier; does not make typed commands finish sooner.
  - `Theme`: exact-case name from `vhs themes` (despite case-insensitive listing) or flat JSON **replacement** object (omitted keys become empty strings rather than inheriting defaults). `Set Theme` does not update `MarginFill` (default `"#171717"`).
  - `FontFamily`: does not download fonts; pin and install the same font locally and in CI when exact dimensions matter.
- **Unsupported settings** (do not invent): `MaxColors`, `CursorStyle`, `Scrollback`, `WorkingDirectory`, `Quality`, `Set Output`.

## Commands, keys, and synchronization

- `Env KEY "value"` takes no `=`. `Type[@duration] "a" "b"` joins consecutive strings with one space and does not press `Enter`.
- `Hide` pauses frame capture only (never hides secrets from tapes, logs, shell side effects, or env). After setup and `Ctrl+L` under `Hide`, leave a brief settle `Sleep` (e.g., `200ms`) before `Show` so browser redraw finishes; verify the first rendered frame.
- Teardown kills the shell and `ttyd` immediately at tape completion: wait for long-running work/TUI exit and add deliberate final reading `Sleep`.
- **Unsupported keys**: NO `Home`, `End`, `F1`–`F12`, `Cmd`, or `Meta` (use verified app bindings such as `Ctrl+A`/`Ctrl+E`). Modifier commands (`Ctrl`, `Alt`, `Shift`) reject `@duration` and repeat counts.
- **Key chords**: `Ctrl[+Alt][+Shift]+key` supports single characters, `Enter`, `Space`, `Backspace`, arrows, `-`, `@`, `[`, `]`, `^`, `\` (modifiers before non-modifiers); **`Ctrl+Tab` and `Ctrl+Escape` are rejected**. Standalone `Alt`/`Shift` accept string chars, `Enter`, `Tab`, `[`, `]` — not arrow keys (use `Ctrl+Shift+Left`, not `Shift+Left`).
- `PageUp`/`PageDown` send keys to the terminal app; `ScrollUp`/`ScrollDown` move xterm's scrollback viewport only.
- `Copy`/`Paste` use the host clipboard (fail headlessly without a clipboard service); `Paste` emits raw characters without `TypingSpeed` and does not emulate bracketed paste.
- **Durations** (`Sleep`, `@duration`, `WaitTimeout`) accept `ms`, `s`, `m`, or bare seconds — no composite durations like `1m30s`.
- **`Wait[+Line|+Screen][@duration] [/regex/]`**: Polls every 10ms using Go `regexp` syntax (no lookaround/backrefs, no JS `/i` suffix — use inline `(?m)`/`(?i)` and escape `/` as `\/`).
  - `Wait+Line` (default) right-trims the current cursor line, so stock `> ` becomes `>` — use `/^>\s*$/`, never `/^> $/`.
  - **`Wait+Screen` scrollback bug**: Reads buffer indices `0..term.rows-1` without offsetting by scrollback base; after scrolling, clear/reset or use `Wait+Line`.
  - Anchor output patterns (e.g., `/(?m)^ready$/`) so echoed commands or stale prompts do not satisfy a wait prematurely.

## Outputs, screenshots, and `Source`

- **Slot model**: One destination per slot (last wins, no default output; unknown suffixes fall into GIF): `.gif` (256-color palette), `.mp4` (`libx264` `yuv420p` CRF 20), `.webm` (`yuv420p` CRF 30), `.txt`/`.ascii`/`.test` (terminal buffer snapshots after each visible command with separators), and `dir/` (trailing `/` required for extensionless raw-frame directory containing separate `frame-text-*.png` and `frame-cursor-*.png` layers).
- **`Output image.png` selects raw-frame export, not a screenshot.** Use `Screenshot "path.png"` (lowercase `.png` only) for a composed still.
- **`Screenshot` quirks**: Async with one pending slot (repeating a path overwrites). Unlike media outputs, screenshot encoding does **not** create parent directories (`mkdir -p` beforehand). Request only while visible (`Show`), leave `Sleep 200ms` after each request, use distinct paths, and avoid nonzero `LoopOffset` (frame rotation invalidates recorded screenshot indices).
- **Raw-frame export**: Moves a temp directory at teardown and ignores rename errors; choose an absent destination on the same filesystem and verify both layer sequences exist. Never present a raw text layer as a composed screenshot.
- **`Source "path.tape"`**: Resolves against process CWD (even from a tape in a subdirectory), requires a readable nonempty `.tape`, strips included `Output` directives, and expands in place (put settings-only includes in the initial block). Keep includes one level deep and acyclic — v0.12.1's recursive parser lacks reliable nesting/cycle protection.
