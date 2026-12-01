---
name: termctrl
description: Use when operating or testing interactive terminal applications, inspecting TUI screens, or capturing terminal screenshots and recordings.
author: alexgorbatchev
metadata:
  created_on: 2026-10-08 13:49
  last_modified: 2026-12-01 10:58
  status: current
---

Check `termctrl --version` and `termctrl <command> --help` for the installed interface, and consult [Terminal Control documentation](https://github.com/anomalyco/terminal-control) for additional capabilities. If `termctrl` is missing or a required operation is unsupported, inspect authorized alternatives and use one only when its verified capabilities satisfy the same required interaction and evidence and the request does not explicitly require `termctrl` or a specific session. Report the method used and its limitations; command logs alone cannot substitute for required rendered-screen or visual verification. If no suitable alternative exists, record the missing capability and exact provisioning needed, suspend only dependent checks or actions, and continue independent authorized work. Never claim an unrun check passed or take over another owner's terminal session.

## Session lifecycle and ownership

- Choose the right mode: `show -- <cmd>` / `save -- <cmd>` terminate the launched process tree after a disposable capture; `start NAME` keeps a background PTY alive (macOS/Linux); `run NAME -- <cmd>` runs visibly and interactively in the user's terminal while the agent controls the same session.
- Inspect `termctrl list --json` before picking a session name. Never stop, restart, or reuse an unrelated session; control an existing session only when the task identifies it.
- Read the initial screen before choosing `wait` text; never invent a wait target. After `send` or `mouse`, wait for the expected visible transition and inspect the resulting screen — a zero exit code from `send` does not prove the app accepted the input. On timeout, inspect `status` and `show` before deciding; never blindly resend input.
- Stop every session created for the task when finished, including after failures, unless the user asks to retain it.

## Non-obvious TUI behaviors

- `logs NAME` reads retained normal-screen output and does not represent the visible state of a full-screen alternate-screen TUI; use `show NAME` for the visible screen.
- Named `show` reads return immediately by default (`--settle-ms 0`); wait for specific visible text with `wait` rather than sleeping, and add `--settle-ms`/`--deadline-ms` only when waiting for quiet output is the intended condition.
- `mouse` requires the application to enable mouse reporting; inspect the screen first to derive zero-based column/row coordinates.
- Launch OpenTUI applications with `--host opentui`. `show NAME --format semantic` reads optional application-provided semantics; an empty snapshot does not prove an empty UI.

## Evidence and reporting

- Save only the formats needed under the task's artifact directory (e.g., `.tmp/termctrl/`). Inspect generated PNG images before claiming visual correctness; terminal text alone does not verify colors or layout.
- For recordings (`start --record`, `mark`, `video`), add each marker only after verifying the desired screen live. Recordings retain all terminal output and input — avoid recording secrets and inspect artifacts before sharing.
- Report the observed outcome, method used, artifact paths, and any failed wait, unsupported operation, or deferred required check. Distinguish completed checks from checks awaiting a tool, session, or access; never declare completion while required verification remains deferred.
