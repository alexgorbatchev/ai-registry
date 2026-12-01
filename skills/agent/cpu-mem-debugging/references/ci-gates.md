# CI Gates and Vendoring Scripts

Load when a project's policy or task asks to add a CI CPU or memory gate, or to vendor profiling scripts into a repository.

## Copy standalone scripts into the project

`scripts/measure.py` has zero external or sibling dependencies (Python 3.9+ standard library only) so a project can enforce CI gates without installing packages, Bun, or the skill bundle in CI.

1. Copy `scripts/measure.py` verbatim into the project's scripts directory (for example `scripts/profile/measure.py` or `scripts/perf/measure.py`) and keep it executable (`chmod +x`).
2. Preserve its top-of-file source header (`Source: ai-registry cpu-mem-debugging/scripts/measure.py`) so future updates can trace provenance. Do not strip CLI flags or change exit-code semantics (`0` pass, `1` budget exceeded, `2` crash/readiness/environment error).
3. If the project also wants checked-in A/B comparison, regression sweeps, or stack analysis, copy `compare.py`, `sweep.py`, and/or `stacks.py` into the same directory beside `measure.py`.
4. Verify the copied script runs standalone with isolated Python before wiring CI:
   ```bash
   python3 -I scripts/profile/measure.py --help
   ```

## Wire into `justfile`

Expose the gate as a `justfile` recipe (separate from fast unit tests when warm-up + sampling takes tens of seconds):

```justfile
# Measure idle RSS of the release build and fail above budget
idle-memory: build
    python3 scripts/profile/measure.py \
        --mode xvfb \
        --isolate-env \
        --warmup 60 \
        --duration 40 \
        --ready-window '"MyApp":' \
        --max-rss 100MB \
        --memmap \
        -- bin/myapp
```

Adapt `--mode` to the application type:
- CLI / server / daemon: `--mode plain` (with `--ready-cmd` such as an HTTP health check).
- TUI: `--mode pty --cols 160 --rows 55`.
- Linux X11 desktop GUI: `--mode xvfb --screen 1600x1000x24` (requires `Xvfb`; add `xwininfo` if using `--ready-window`).
- macOS desktop GUI: `--mode plain` with `--max-footprint` (or `--max-rss`).

## Wire into GitHub Actions

- Standard `ubuntu-latest` and `macos-latest` runners already include `python3`; install no `pip` packages for `measure.py`.
- On `ubuntu-latest` for `--mode xvfb`, ensure `xvfb` (and `x11-utils` for `xwininfo` if using `--ready-window`) is installed or provided by the job container image.
- Pass `--json --output .tmp/resource-gate.json` (or print human output directly) so failing CI logs show per-thread CPU, memory start/peak/end/growth, and `--memmap` top categories immediately without re-running locally.

## Choosing stable CI budgets

- **Gate memory (`--max-rss`, `--max-pss`, `--max-footprint`, `--max-growth`) in CI.** Resident memory and sustained growth are stable across shared CI runners when configuration is isolated (`--isolate-env`) and warm-up completes.
- **Avoid tight wall-clock `--max-cpu` gates on shared CI runners.** Noisy neighbors and variable vCPU speed cause flaky failures. In CI, either set `--max-cpu` only as a wide catastrophic-spin guard (for example catching an accidental 100% busy loop) or measure CPU budgets via deterministic in-process benchmarks. Use `compare.py` with mirrored runs on a quiet host for tight CPU A/B checks.
- Always treat exit code `2` as a broken measurement/test failure (target crashed, failed readiness, or required metric unreadable), never as a pass.
