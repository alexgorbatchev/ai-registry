---
name: continue-session
description: Use when resuming, continuing, taking over, or auditing a task started by another agent via session transcript inspection (.jsonl), structured handoffs, or log analysis.
author: alexgorbatchev
metadata:
  created_on: 2026-09-28 10:39
  last_modified: 2026-12-01 10:58
  status: current
---

Applies only to continuing prior agent sessions — not general system logs, `git log`, or fresh tasks.

## Reader and fallback

Use `agent-print-session <harness> <subcommand> <session-id-or-path> [flags]` after checking `agent-print-session --help` and `<harness> print --help` for supported harnesses (such as `pi`, `claude`, `codex`) and filters. `<session-id-or-path>` accepts a session UUID/prefix (auto-resolved) or a `.jsonl` path (`--path`).

If `agent-print-session` is unavailable or does not support the transcript format, use a reader verified against local source, documentation, or command help, or recover sufficient context from verified durable task state. Never invent command flags, transcript schemas, adapters, or missing decisions. If required context remains unavailable, record the missing input, suspend only dependent work, and continue independent authorized work.

## Session discovery

When the session ID or path is omitted, locate recent `.jsonl` transcripts ordered by modification time:
- **Pi Coding Agent:** `~/.pi/agent/sessions/--<escaped-cwd>--/` (or `$PI_SESSIONS_DIR`).
- **Claude Code:** `~/.claude/projects/` and `~/.claude/sessions/` (or `$CLAUDE_PROJECTS_DIR`, `$CLAUDE_SESSIONS_DIR`).

## Continuation protocol

1. **Identify harness and target:** Determine the prior harness and session from verified task state, transcript metadata, or scoped discovery. Use the `agent-print-session` steps below only for supported harnesses; otherwise use the verified fallback to recover the same context before dependent actions.
2. **Triage with `handoff`:** Run `agent-print-session <harness> handoff <session-id-or-path>` first to extract `INITIAL_OBJECTIVE`, `FINAL_ASSISTANT_NOTE`, `CWD`, and `RECENT_ERRORS` without flooding context.
3. **Inspect deltas and breakpoints:** Before dumping everything, run `print` with targeted filters — `--files`, `--errors`, and `--last-turn` (check `<harness> print --help` for other filters). Run `print --all` only if ambiguity about past decisions, user instructions, or subtle bugs remains.
4. **Ground against workspace reality:** Never assume transcripts match disk state:
   - Check `git status` and `git diff`, and confirm files from `--files` exist with the expected edits.
   - Inspect relevant scratch files, background processes, and locks without removing or taking over unowned state. Preserve session transcripts and runtime data; continuation does not authorize cleanup.
   - Reuse prior check results only when source revision, checked scope, environment, and outcome still apply. Run required checks affected by subsequent changes or unresolved failures; do not rerun the full suite or build merely because a session resumed. Honor explicit user limits (including paused builds) and record deferred checks and material verification limits without claiming they passed.
5. **Resume execution:** Summarize what is done vs remaining, do not repeat verified completed work, and address failing checks, unresolved errors, or remaining user requirements.
