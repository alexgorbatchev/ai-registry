---
name: cpu-mem-debugging
description: Use when profiling, debugging, benchmarking, bisecting, or gating CPU usage, memory consumption, RAM leaks, wake-ups, or resource regressions in Linux or macOS processes, including CLIs, daemons, TUIs, and desktop apps, or adding CI CPU and memory gates.
author: alexgorbatchev
metadata:
  created_on: 2026-12-01 09:57
  last_modified: 2026-12-01 09:57
  status: current
---

Use the bundled Python 3 stdlib-only scripts under `scripts/` to measure, compare, bisect, and stack-profile Linux and macOS processes without writing one-off per-project harnesses. This skill applies to Linux and macOS processes (CLIs, servers/daemons, TUIs, and desktop apps); browser DevTools JS heap profiling, shader frame capture, and Windows processes are outside its scope.

Load platform or CI references before acting in those areas:

- Linux `/proc`, `Xvfb`, `perf`, GPU driver mappings, or `[vdso]` clock loops: [references/linux.md](references/linux.md).
- macOS `phys_footprint`, `vmmap`, `sample`, `leaks`, or SIP/Hardened Runtime limits: [references/macos.md](references/macos.md).
- Copying scripts into a project for CI CPU/memory gates: [references/ci-gates.md](references/ci-gates.md).

## Measurement discipline

- **Measure release builds.** Never diagnose or report production CPU/RAM from debug builds; add symbols or frame pointers only in a dedicated release/profiling target directory when capturing stacks.
- **Isolate state and match modes.** Pass `--isolate-env` (or `--isolate-home`) so user caches and config do not skew runs. Use `--mode plain` for CLIs/servers, `--mode pty` for TUIs, and `--mode xvfb` for Linux X11 desktop GUIs. Use `--pid <pid>` to attach read-only to an already-running process without terminating it.
- **Include warm-up and report variance.** Allow startup allocations and JIT/caches to settle (`--warmup`), then sample across `--duration`. When comparing revisions, alternate runs in mirrored order (`A, B, B, A`) and report every run alongside min/median/max rather than a single average.
- **Track helper trees when relevant.** Pass `--include-children` whenever the target spawns worker processes, browser renderers, or language servers.
- **Keep artifacts disposable and clean.** Write recordings, logs, and JSON reports to the target project's `.tmp/` (never committed) and remove disposable files after use. Never weaken host security settings such as `kernel.perf_event_paranoid`.

## Workflow by symptom

Resolve `scripts/` paths relative to this skill's directory and invoke them directly with `python3` (zero third-party packages required); run `<script> --help` (and `<script> <subcommand> --help`) for exact flags.

### 1. Baseline CPU, RAM, growth, or memory breakdown

Run [scripts/measure.py](scripts/measure.py):

```bash
python3 scripts/measure.py --isolate-env --warmup 15 --duration 30 --memmap -- ./bin/app
```

- Inspect **per-thread CPU** and **context switches/s** to separate busy threads from wake-up churn.
- Inspect **start → end RSS** and **growth** to distinguish steady-state footprint from leaks.
- Inspect **`--memmap` categories and top mappings** to separate application heap/anonymous memory from binaries, shared libraries, and graphics/GPU drivers.
- Enforce budgets with `--max-rss`, `--max-pss` (Linux), `--max-footprint` (macOS), `--max-growth`, or `--max-cpu`. Exit codes: `0` pass, `1` over budget, `2` crash, readiness timeout, or unreadable metric.

### 2. Verify a fix or compare two or more builds

Run [scripts/compare.py](scripts/compare.py) with mirrored interleaving (`--order mirrored`, default) to cancel host load drift:

```bash
python3 scripts/compare.py \
  --candidate before="./bin/app-old" \
  --candidate after="./bin/app-new" \
  --repeats 2 --isolate-env --warmup 15 --duration 20 --memmap
```

- Check individual runs in execution order before trusting the median delta: if both candidates drift upward in the same pass, host load shifted.
- Read `memmap_diff` to confirm which categories or libraries actually moved.

### 3. Find when a regression entered Git history

Run [scripts/sweep.py](scripts/sweep.py). It always checks out commits in an isolated detached temporary `git worktree`, leaving the active working tree and uncommitted changes untouched, and removes the worktree on exit.

- **Unknown threshold or multi-step drift (`series`)**: build and measure an explicit commit list (`--revs`) or sampled range (`--range A..B --every N --first-parent`) in mirrored order:
  ```bash
  python3 scripts/sweep.py series \
    --repo . --range v1.0..HEAD --every 5 --first-parent \
    --build-cmd 'cargo build --release --locked && cp target/release/app {out_dir}/app' \
    --run-cmd '{out_dir}/app' \
    --cache-dir .tmp/sweep-cache --repeats 2 --warmup 15 --duration 20
  ```
- **Isolate the exact regressing commit (`bisect`)**: drive `git bisect run` with either an absolute `--threshold` or an auto-measured `--good` baseline (`--max-delta` or `--max-ratio`):
  ```bash
  python3 scripts/sweep.py bisect \
    --repo . --good <good-ref> --bad HEAD \
    --metric peak_rss_bytes --max-delta 25MB --repeats 2 \
    --build-cmd 'cargo build --release --locked && cp target/release/app {out_dir}/app' \
    --run-cmd '{out_dir}/app' \
    --cache-dir .tmp/sweep-cache --warmup 15 --duration 20
  ```
  - Commits that fail to build or fail to launch/become ready automatically return exit `125` so `git bisect` skips them.
  - `--build-cmd` runs via `sh -c` in `{worktree}`; `--run-cmd` is split with `shlex` and exec'd directly so the target process (not a shell) is measured. Available placeholders: `{worktree}`, `{rev}`, `{short_rev}`, `{out_dir}`, `{cache_dir}`.

### 4. Attribute CPU time to call stacks

Run [scripts/stacks.py](scripts/stacks.py):

1. **Capture** (Linux `perf`, macOS `sample`):
   ```bash
   python3 scripts/stacks.py capture --out .tmp/idle --warmup 15 --duration 30 -- ./bin/app
   ```
   Pass `--sudo` on Linux when passwordless `sudo -n perf` is configured, and `--unwinder dwarf` only when frame pointers are unavailable.
2. **Analyze** (offline, auto-detects Linux `perf script` and macOS `sample` formats):
   - `analyze threads <file>`: rank threads by sample share.
   - `analyze tree <file> --root <substr> [--thread <tid-or-name>]`: inclusive call tree under a hot entry point.
   - `analyze hotspots <file> [--thread ...] [--scale-ms <ms/s>] [--under ...] [--without ...]`: exclusive self-time hotspots.
   - `analyze buckets <file> --rule label=substr1,substr2 ...`: classify samples into ordered stages; unmatched frames group by library (`unmatched in <dso>`).
   - `analyze bursts <file> [--thread ...]`: separate periodic long bursts from short wake-ups (Linux `perf` timestamped captures only).
   - `analyze diff <before> <after> [--mode self|inclusive]`: rank symbols that gained or lost CPU share between captures.

## Copying scripts into projects for CI gates

When a project's policy or task requests a CI CPU or memory gate for supported Linux or macOS tooling, load [references/ci-gates.md](references/ci-gates.md) and vendor `scripts/measure.py` directly into the project rather than reinventing a shell script or depending on this skill at CI runtime:

1. Copy `scripts/measure.py` verbatim into the project (e.g. `scripts/profile/measure.py`) with its provenance header intact (`measure.py` is standalone and has zero sibling or external imports).
2. Copy `compare.py`, `sweep.py`, or `stacks.py` alongside `measure.py` only if the project also wants checked-in local regression or stack tooling.
3. Wire the gate into the project's `justfile` and CI workflow, verify `python3 -I <copied-path> --help`, and run the gate against a release build before closing the task.

## Recovery and boundaries

- If a required OS tool or privilege is missing (`Xvfb` for `--mode xvfb`, `perf` denied without `sudo -n`, macOS SIP blocking `vmmap`/`sample` on hardened binaries, or PSS/footprint requested on the wrong OS), `measure.py` and `stacks.py` exit `2` with the exact failure reason. Fall back to available read-only signals (e.g. per-thread CPU, RSS, `strace`, or building an unsigned local binary) or report the exact missing prerequisite; never fabricate measurements or weaken host security settings.
- If `sweep.py bisect` ends with `ambiguous_skips` because unbuildable commits surround the regression, report the candidate range from the step log and narrow with `series` or a targeted build-fix patch.
