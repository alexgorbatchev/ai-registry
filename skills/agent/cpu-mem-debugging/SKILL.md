---
name: cpu-mem-debugging
description: Use when profiling, debugging, benchmarking, bisecting, or gating CPU usage, memory consumption, RAM leaks, wake-ups, or resource regressions in Linux or macOS processes, including CLIs, daemons, TUIs, and desktop apps, or adding CI CPU and memory gates.
author: alexgorbatchev
metadata:
  created_on: 2026-12-01 09:57
  last_modified: 2026-12-01 10:22
  status: current
---

Use the bundled scripts under `scripts/` (resolved relative to this skill's directory) with `python3` instead of writing one-off profiling harnesses; run `<script> --help` and `<script> <subcommand> --help` for flags. Browser DevTools JS heap profiling, shader frame capture, and Windows processes are outside this skill's scope.

## Policy and discipline

- Measure release builds; add symbols or frame pointers in a separate release/profiling target directory when capturing stacks.
- Pass `--isolate-env` (or `--isolate-home`) for clean-state runs. Write disposable recordings, logs, and JSON reports to the target project's `.tmp/` and remove them when done.
- When comparing builds or revisions, report every individual run in execution order alongside min/median/max (never only an average) so host-load drift is visible.
- Never weaken host security settings (`kernel.perf_event_paranoid`, `kptr_restrict`).

## Bundled scripts and non-obvious contracts

- [scripts/measure.py](scripts/measure.py) — standalone single-file measurer and CI gate (zero sibling imports). Exit codes: `0` pass, `1` budget exceeded, `2` crash, readiness timeout, unreadable metric, or invalid args.
  - Linux `--mode xvfb` allocates its own private display via `-displayfd`, unsets `WAYLAND_DISPLAY`/`WAYLAND_SOCKET`, and tears down both `Xvfb` and the target process group; do not wrap it in `xvfb-run`.
  - Linux falls back from `/proc/<pid>/smaps_rollup` to `/proc/<pid>/status` (`VmRSS`), leaving PSS unset so `--max-pss` exits `2`.
  - macOS prefers `peak_footprint_bytes`/`--max-footprint`, querying `vmmap --summary` once at window end normally; passing `--max-footprint` polls `vmmap` every `--interval` (suspending the process and perturbing CPU, so do not reuse those CPU numbers for CPU comparisons). Use `--mode plain` for macOS GUIs, and build local unsigned or `get-task-allow`-entitled release binaries when SIP/Hardened Runtime blocks `vmmap`/`sample`.
- [scripts/compare.py](scripts/compare.py) — runs 2+ candidates via `measure.py` in mirrored order (`--order mirrored`, default) and computes deltas plus `memmap_diff`.
- [scripts/sweep.py](scripts/sweep.py) — runs `series` or `bisect` inside an isolated detached temporary `git worktree` (leaving dirty checkouts untouched and removing the worktree on exit).
  - `bisect` auto-skips (`125`) build/launch/readiness failures and aborts (`128`) on fatal config or wrong-platform errors; `--max-delta` / `--max-ratio` auto-measure `--good` first.
  - `--build-cmd` runs under `sh -c` in `{worktree}`; `--run-cmd` is `shlex`-split and exec'd directly without a shell (no shell operators or env prefixes). Literal placeholders: `{worktree}`, `{rev}`, `{short_rev}`, `{out_dir}`, `{cache_dir}`.
- [scripts/stacks.py](scripts/stacks.py) — `capture` + offline `analyze` auto-detect Linux `perf script` and macOS `sample`. Default Linux unwinder is `fp` (`--unwinder dwarf` only without frame pointers; `--sudo` for passwordless `sudo -n perf`). `analyze bursts` requires Linux `perf` timestamps and exits `2` on macOS `sample`.

## CI gates (vendoring into projects)

When project policy or a task requests a CI CPU/memory gate for supported Linux or macOS tooling:

1. Copy [scripts/measure.py](scripts/measure.py) verbatim into the project (e.g. `scripts/profile/measure.py`, `chmod +x`) rather than writing a shell harness or depending on this skill in CI. Preserve its `Source: ai-registry cpu-mem-debugging/scripts/measure.py` header, CLI flags, and `0`/`1`/`2` exit semantics.
2. Copy sibling scripts (`compare.py`, `sweep.py`, `stacks.py`) beside it only if checked-in local regression or stack tooling is also requested.
3. Put the gate in a dedicated `justfile` recipe separate from fast unit tests, with `--memmap` (and `--output` without `--json` when both readable CI logs and a JSON artifact are wanted). Gate memory in CI; on shared runners use `--max-cpu` only as a wide busy-loop guard, not a tight ceiling.
4. Verify `python3 -I <copied-path> --help` and run the gate against a release build before closing.

## Recovery

- If a required OS tool or privilege is missing, fall back to available read-only signals or report the exact missing prerequisite; never fabricate measurements.
- If `sweep.py bisect` returns `ambiguous_skips`, report its `candidate_commits` and narrow with `series` or a targeted build-fix patch.
