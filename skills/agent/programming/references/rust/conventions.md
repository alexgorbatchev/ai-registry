# Rust conventions

Read these references when the task reaches their domain:

- [Disk usage](disk-usage.md): **5 GB task-owned artifact budget**, shared/global cache exclusions, immediate scratch cleanup, profile tuning, and safe retention. Read before builds, tests, coverage, profile changes, or artifact cleanup.
- [Rust justfile](justfile.md): task automation template (`run`, `run-ai`, `fmt`, `fmt-check`, `lint`, `test`, `check`, `build`).
- [GPUI development](gpui.md): GPUI apps, rendering traps, input/focus, headless screenshots, and profiling.
- [GPUI on Android](gpui-android.md): Android GPUI cross-compilation, SDK APK packaging, and `gpui-pre-mobile` runtime/IME/JNI traps.

## Storage policy

- Keep incremental compilation enabled for active development. A disk-space request does not authorize disabling it or discarding active development caches. Apply storage changes only within the requested scope, and report measured before/after usage (distinguishing allocation estimates from reclaimed space).
- Keep the current task's own artifacts at or below **5 GB (5,000,000,000 allocated bytes)** per [Disk usage](disk-usage.md). Exclude shared/global caches, pre-existing artifacts, dependencies, other tasks' outputs, and runtime data. A shared cache's total size alone never blocks task work or authorizes cleanup. Remove task-owned temporary files after their last consumer finishes; pause only operations that would increase an exhausted task budget, preserving active incremental state and continuing independent authorized work.

## Toolchain, layout, and dependencies

- Respect the project's MSRV (`rust-version`), target platforms, and existing runtime. Test MSRV explicitly rather than assuming `Cargo.lock` or the edition enforces it.
- For new `rustup` installs, use the `minimal` profile with only required components (`rustfmt`, `clippy`). Add targets, nightly, docs, or LLVM tools only for a concrete workflow. Respect existing pins/overrides; never change a machine-wide default toolchain to fix one project.
- A workspace-root Cargo command does not read member-local `.cargo/config.toml`; check configuration precedence from the command's working directory upward, `CARGO_HOME`, CLI flags, and environment overrides.
- Provision external developer tools separately with documented versions; never add a crate as an application dependency merely to install its executable.
- Do not add an async runtime to a synchronous library without a concrete requirement.

## Safety and concurrency policies

- Reserve panics for violated internal invariants; avoid `unwrap()`/`expect()` on user input, network responses, filesystem state, and other runtime failures. Keep secrets out of error context and structured logs.
- Keep `unsafe` small and encapsulated behind a safe interface, with use-site safety justifications and `# Safety` sections on public unsafe APIs. Never use unchecked indexing, `transmute`, manual `Send`/`Sync`, or raw-pointer lifetime tricks as routine optimizations.
- Give every spawned thread or task an owner, shutdown path, and failure-observation policy; enforce timeouts, cancellation, and bounded concurrency at external boundaries. With Tokio `spawn_blocking`, a started blocking task cannot be aborted—bound its concurrency and design cooperative termination when needed.

## Screenshot evidence

- Render reproducible GPUI views with [gpui-screenshots](gpui.md#testing-screenshots-and-profiling). Use the `agent-snip` CLI for live desktop capture and for comparing, measuring, cropping, or annotating PNG evidence from any Rust project. Compare matching captures with `agent-snip image diff` and open the original images for acceptance.
- Use the native capture path when the evidence depends on browser or terminal state, mobile device behavior, or OS surfaces outside the app window. Pass those PNGs to `agent-snip` for inspection. Keep interaction drivers and behavioral tests that exercise those surfaces.
- Replace evidence-only capture or PNG-processing scripts once the shared tools cover their callers and output requirements. Add `gpui-screenshots` only to GPUI projects. Keep evidence tooling out of production builds and nonvisual jobs unless an existing product command or job needs it.

## Verification and releases

- Select affected packages, consumers, and features under [testing and coverage](../testing-and-coverage.md), including measured test durations.
- Pass `--locked` on checks and builds (`cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test --workspace --locked`, `cargo doc --workspace --no-deps --locked`) so Cargo never silently rewrites `Cargo.lock`; update dependencies intentionally and separately. Never blanket-allow warnings to make a check pass.
- `cargo test --all-targets` omits documentation tests—run `cargo test --doc --workspace --locked` separately when target selection or another test runner omits them.
- Test default features, supported minimal configurations, and valid feature combinations; pass `--all-features` only when features are not mutually exclusive.
- For coverage with `cargo-llvm-cov`, isolate instrumented builds and `show-env` variables from normal development builds, export retained reports before cleanup, and follow [Disk usage: Coverage artifacts](disk-usage.md#coverage-artifacts).
- **CI caching**: Key caches by toolchain, target, profile, dependency graph, and instrumentation, and bound retention. Never cache all of `CARGO_HOME` indiscriminately—it holds credentials and private configuration; cache only selected components. Never disable local incremental compilation for an ephemeral CI optimization.
- **Packaging and releases**: Follow [Release policy](../releases.md). For crate releases, inspect packaged files with `cargo package --list` and run `cargo publish --dry-run` without `--no-verify` or `--allow-dirty` (passing dry-run does not guarantee registry acceptance). Version dependent workspace crates coherently. For binary releases, build with `--locked` and the intended release profile, test startup and behavior on each supported platform, verify runtime libraries/licensing/archives, and treat release debug symbols/stripping separately from dev profile tuning.
