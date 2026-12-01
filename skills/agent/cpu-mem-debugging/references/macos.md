# macOS CPU and Memory Debugging

Load before diagnosing macOS-specific metrics, `phys_footprint`, `vmmap`/`sample`, SIP constraints, or memory leaks on Darwin.

## Memory metrics (`phys_footprint` vs RSS)

- **Physical footprint (`phys_footprint`)**: the metric Activity Monitor and macOS Jetsam actually charge a process for (dirty anonymous + compressed + wired/IOAccelerator memory, excluding clean reclaimable file-backed pages). Prefer `peak_footprint_bytes` and `--max-footprint` on macOS when available.
- **RSS (`ps -o rss=`)**: cheap to poll continuously without perturbing the process, so `scripts/measure.py` samples RSS at `--interval` and queries `vmmap --summary <pid>` once at the end of the window (avoiding Mach `task_suspend` overhead during CPU sampling).
- Passing `--max-footprint` makes `measure.py` sample `vmmap --summary` at each interval to catch mid-window spikes; expect slight CPU perturbation during footprint-gated runs and do not reuse those CPU numbers for CPU A/B comparisons.
- When `vmmap --summary` reports `Physical footprint (peak)`, `measure.py` captures that kernel-tracked high-water mark too.

## Memory attribution and leaks

- `measure.py --memmap` parses `vmmap --summary <pid>` into unified categories (`heap` from `MALLOC_*`, `graphics` from `IOAccelerator`/`IOSurface`/`CG image`/`CoreAnimation`/`Metal`, `shared_libs` from `__TEXT`/`__DATA`, `files` from `mapped file`, `stack`, `anonymous`).
- For confirmed growth (`rss_growth_bytes > 0` across a sustained window), narrow allocation sites with macOS native tools:
  - `leaks <pid>` for unreachable allocations.
  - Launch with `MallocStackLogging=1` (or `MallocStackLoggingLite=1`), then inspect live allocations with `malloc_history <pid> -callTree` or `vmmap -verbose <pid>`.
- Note that `footprint -p <pid>` may require elevated privileges depending on macOS version; `vmmap --summary` works unprivileged on your own non-hardened dev binaries.

## CPU stacks (`sample` and `xctrace`)

- `scripts/stacks.py capture` uses `sample <pid> <duration> <interval_ms> -mayDie -file <out>.stacks.txt`, which works without `sudo` on your own debuggable binaries.
- `stacks.py analyze` auto-detects macOS `sample` output and computes exact self weights (`node_count - sum(children)`) so `threads`, `tree`, `hotspots`, `buckets`, and `diff` work identically to Linux `perf` captures.
- `sample` reports aggregated call-tree counts without per-sample timestamps, so `stacks.py analyze bursts` is Linux-only and exits `2` on `sample` files.
- For hardware counters, Metal GPU timelines, or off-CPU scheduling traces, use `xcrun xctrace record --template 'Time Profiler' --attach <pid> --time-limit <dur> --output .tmp/trace.trace`.

## SIP, hardened runtime, and GUI runners

- System Integrity Protection (SIP) and binaries signed with the Hardened Runtime without `com.apple.security.get-task-allow` block `vmmap`, `sample`, and `leaks` attachment. Build local unsigned or debug-entitled release binaries when profiling on macOS.
- macOS has no `Xvfb`; `--mode xvfb` exits `2` on Darwin. Launch macOS GUI apps in `--mode plain` (with a logged-in GUI session or `macos-latest` GitHub Actions runner where WindowServer is available) and verify startup with `--ready-cmd`.
