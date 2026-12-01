# Linux CPU and Memory Debugging

Load before diagnosing Linux-specific metrics, X11 GUI targets, `perf` permissions, or kernel/driver memory attribution.

## Memory metrics (`/proc`)

- **RSS (`smaps_rollup` `Rss:` / `status` `VmRSS:`)**: total resident pages including shared libraries. Fast to track and standard for hard ceiling gates, but double-counts shared libraries across processes.
- **PSS (`smaps_rollup` `Pss:`)**: proportional set size dividing shared pages across mapping processes. Use PSS alongside RSS when comparing builds that link different shared libraries or graphics drivers.
- **Private_Dirty (`smaps_rollup` `Private_Dirty:`)**: unshared writable pages owned solely by the process (heap, anonymous allocations, dirty data). Best signal for real app-owned memory leaks.
- When `smaps_rollup` is unreadable (older kernel or restricted ptrace scope), `scripts/measure.py` falls back to `/proc/<pid>/status` `VmRSS`, leaving PSS unset. `--max-pss` exits `2` rather than silently skipping when PSS is unavailable.

## Graphics and driver mappings

- On Linux desktop apps using Vulkan, OpenGL, or wgpu, `--memmap` separates `graphics` mappings (Vulkan ICDs, NVIDIA/Mesa/Gallium/DRM, and `libLLVM` when GPU drivers are loaded in the same process) from `heap`, `anonymous`, `binary`, and `shared_libs`.
- When GPU drivers dominate RSS, compare runs with explicit ICD selection (for example `VK_DRIVER_FILES` or `VK_ICD_FILENAMES` via `--env`) to separate multi-ICD enumeration overhead from application heap usage.
- If a compiler or non-GUI tool links `libLLVM` without GPU drivers present, `measure.py` keeps `libLLVM` under `shared_libs`.

## Headless GUI capture (`--mode xvfb`)

- Requires `Xvfb` on `PATH` (plus `xwininfo` if using `--ready-window`).
- `measure.py` starts a private `Xvfb` via `-displayfd` so concurrent runs never collide on display numbers, sets `DISPLAY`, unsets `WAYLAND_DISPLAY` and `WAYLAND_SOCKET`, and tears down both the target process group and `Xvfb` on exit.
- Remember that `Xvfb` frame presentation includes software/driver copy overhead; compare builds under identical `--screen` geometry and driver env.

## CPU stacks (`perf`)

- Build release binaries with symbols and frame pointers before deep stack analysis:
  - Rust: `RUSTFLAGS="-C force-frame-pointers=yes" cargo build --release --locked` (or a dedicated `profiling` profile with `debug = "line-tables-only"` and `strip = "none"`).
  - C/C++: `-O2 -g -fno-omit-frame-pointer`.
  - Go: frame pointers are enabled by default on amd64/arm64.
- Default unwinder is `--unwinder fp`; use `--unwinder dwarf` only on prebuilt binaries without frame pointers (deep stacks may truncate).
- Pass `--sudo` when passwordless `sudo -n perf` is configured. Never weaken host sysctls (`kernel.perf_event_paranoid`, `kptr_restrict`) to make `perf` run.
- If `perf` is unavailable or denied, fall back to per-thread CPU + context-switch attribution from `measure.py` and system-call summaries via `strace -f -c -p <pid>` (or `sudo -n strace -f -c -p <pid>`). Report the exact missing permission if call stacks remain blocked.

## Diagnosing `[vdso]` clock-read hotspots

- When `stacks.py analyze hotspots` or `buckets` shows significant time in `[vdso]` (`__vdso_clock_gettime`), determine whether wake-ups or a tight clock-polling loop causes it:
  1. Check wake-up cadence with `measure.py` (`ctx_sw/s`) and `stacks.py analyze bursts` (`short bursts` vs `long bursts`).
  2. If `ctx_sw/s` is low while `[vdso]` time is high, a tight loop is calling `clock_gettime`. Use `strace -f -c` (for non-vDSO syscalls) or a temporary `LD_PRELOAD` wrapper on `clock_gettime` built in `.tmp/` to capture callers with `backtrace()`, then remove the temporary build artifacts when done.
