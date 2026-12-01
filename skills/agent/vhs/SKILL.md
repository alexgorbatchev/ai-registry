---
name: vhs
description: Use when operating Charmbracelet VHS, writing or debugging .tape files, or creating terminal recordings, screenshots, demos, and golden tests.
author: alexgorbatchev
metadata:
  created_on: 2026-10-02 04:35
  last_modified: 2026-12-01 10:58
  status: current
---

Targets VHS **v0.12.1** (`24fa225`). Check `vhs --version` and verify upstream changes before relying on features from another release. Use `vhs --help` and `vhs <command> --help` for standard CLI syntax.

## Resources

| Task | Load |
| --- | --- |
| Write, edit, or debug any `.tape` file | [tape and settings contract](references/tape.md) |
| Build golden integration tests, CI workflows, or GIF publication | [workflows and CI](references/workflows.md) |
| Install/verify dependencies, run in Docker, or operate `vhs serve` | [setup and remote rendering](references/setup.md) |

Starter templates: [assets/demo.tape](assets/demo.tape) (multi-format demo) and [assets/screenshot.tape](assets/screenshot.tape) (composed still). Run them from a writable scratch directory; their outputs use relative paths.

## Workflow

1. Inspect the target CLI's `--help` and a manual run; build/install it and prepare clean fixtures with no credentials, personal data, private paths, or proprietary names. Inspect every `Type`, `Paste`, and `Source` before running — tapes execute real shell commands with host filesystem and environment access.
2. Verify `vhs --version`, `ttyd --version`, `ffmpeg -version`, and target executables on `PATH` (see [setup](references/setup.md) if missing).
3. Check inherited `VHS_PUBLISH` before rendering. `--publish`, `vhs publish`, and `VHS_PUBLISH=true` upload the GIF externally; use them only when publication is explicitly requested.
4. Confirm input files are readable (`test -r <file>`), run `vhs validate <file>` from the intended working directory, then render with `vhs <file>`.
5. Inspect exit status, nonempty artifacts, media metadata, application output, and actual first, key intermediate, and final frames/screenshots for clipping, wrapping, leaked setup, wrong commands, or premature cutoff. Fix and rerender until clean.
6. Report tape and artifact paths, VHS version, executed validation/render/comparison commands and results, and remaining limitations. Never describe an unrendered tape as verified, fabricate imagery, or claim a golden test passed without an explicit comparison.

## CLI and operational quirks

- **`vhs validate`** accepts literal filenames (the shell expands unquoted globs despite `--help`), **silently skips unreadable files and exits 0**, and checks only syntax and `Source` parsing — never executables, numeric bounds, themes, runtime commands, or encoders.
- **`vhs new <name>`** silently truncates an existing `<name>.tape`.
- **`-o` / `--output`** recognizes only lowercase `.gif`, `.mp4`, and `.webm`, updating only those format slots after execution without clearing other tape `Output`s (last path per format wins).
- **Working directory and streams**: All relative paths (inputs, `Output`, `Source`, `MarginFill` images, typed commands) resolve against process CWD, not the tape's directory. Shell command failures inside `Type` do **not** fail VHS. Execution trace writes to stdout; general logs, `vhs themes`, and encoder messages write to stderr (main errors can also print to stdout) — capture both streams and rely on exit code.
- **`VHS_NO_SANDBOX`**: Any nonempty value — **including `0`** — disables the Chromium sandbox. Use only when required by the environment; it does not sandbox tape shell commands.
- **Untrusted tapes**: Neither headless Chromium nor `Hide` sandboxes the shell; run untrusted tapes only in an isolated environment.
- **`vhs record`**: Emits tape to stdout and interactive session to stderr, sets `VHS_RECORD=true`, defaults `-s` to `$SHELL` (rendering defaults to `bash`/`cmd`), and can emit unsupported `Home`/`End` tokens and noisy sleeps — edit, validate, and rerender before use.
