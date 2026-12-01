# Rust disk usage

## Storage ceiling and temporary files

- **5 GB task-owned budget (`5,000,000,000` allocated bytes)**: Counts task-created temp files, final/intermediate build outputs, incremental state, test/coverage/profiling artifacts, and task-dedicated caches across checkouts, worktrees, external target/build directories, profiles, and target triples. Moving artifacts does not reset the budget; keep the same baseline across retries, resumed sessions, and handoffs, and count physical storage once without adding nested totals.
- **Exclusions**: Pre-existing artifacts, other tasks' outputs, shared/global compiler and build caches, `CARGO_HOME` downloads/installed tools, `RUSTUP_HOME` toolchains, and runtime data (sessions, credentials, databases). A shared cache or reused target directory exceeding 5 GB never blocks task work or authorizes cleanup. Never wipe `CARGO_HOME`/`RUSTUP_HOME`, create fresh caches to game accounting, or impose the 5 GB limit on shared caches.
- **Attribution**: Record a baseline for reused output directories and measure attributable task artifacts before and after runs (monitor long runs); do not charge an entire reused target directory to the task. If concurrent writes prevent reliable attribution, report the limitation and continue while filesystem space permits; uncertain ownership never authorizes deletion.
- **At the limit**: Pause only operations that increase counted artifacts. Remove verified task-owned disposables and remeasure while continuing independent authorized work. If required task artifacts still cannot fit, preserve them and report their paths, sizes, affected operations, and the needed budget or scope decision. Actual filesystem exhaustion is a separate blocker even when caused by excluded storage.
- **Scratch & cleanup**: Follow `programming`'s **Development artifacts** rules. Scope compiler-only temp-dir overrides to the build command; never export project-local `TMPDIR`, `TMP`, or `TEMP` through `cargo test`. Clean completed experiments and intermediate coverage/profile artifacts once consumed or exported, and perform final cleanup before handoff without waiting for inactivity. Remove exact task-owned disposable paths—never wipe `.tmp` or `target` by name, and preserve source, fixtures, manifests, lockfiles, deliverables, and retained diagnostics.
- **Targets & shared caches**: Reuse the normal workspace target; do not impose one global `CARGO_TARGET_DIR` across unrelated projects (couples ownership and cleanup). Retire only task-owned finished coverage builds and obsolete profiles. Change shared-cache retention only under separately authorized maintenance after coordinating consumers. Treat shared compiler caches (e.g., `sccache`) as a separate experiment: verify incremental-compilation compatibility and set a size bound first, and never disable incremental compilation just to get cache hits.

## Measure and explain

- For ordinary task accounting, inspect filesystem free space and task-owned paths only; do not scan global caches or other projects just to enforce the task budget. For explicitly requested storage investigations, measure affected directories and rank them before expanding.
- Resolve `workspace_root` and `target_directory` with `cargo metadata --format-version 1 --no-deps --locked --offline` when supported so metadata cannot silently resolve dependencies or rewrite `Cargo.lock`; report resolution failures instead of relaxing constraints.
- Account for `CARGO_TARGET_DIR`, `--target-dir`, target triples, custom profiles, coverage directories, and Cargo's `build.build-dir` / `CARGO_BUILD_BUILD_DIR` (verify support in the installed Cargo).
- Dev and test normally share `debug/` (deleting it is not test-only). Intermediate layout is Cargo-internal: never manually delete hashed files in `deps`, `.fingerprint`, or `incremental`. Hashed filenames alone do not establish staleness; measure incremental share before blaming incremental compilation.

## Keep fast development builds

- Preserve incremental compilation for active projects: never set `CARGO_INCREMENTAL=0`, disable it in profiles, or add automatic `cargo clean` before ordinary builds.
- When full variable-level debugging is unnecessary (and MSRV is Rust 1.71+), consider setting `debug = "line-tables-only"` with `incremental = true` on `[profile.dev]` and `[profile.test]` in the workspace root manifest, plus an optional `[profile.dev-full]` (`inherits = "dev"`, `debug = "full"`, `incremental = true`) for debugger sessions (`cargo build --profile dev-full`).
- Merge settings into existing workspace-root profile tables—never append duplicate tables. Do not reduce debug info when full debugging is required, do not manually strip active build directories, and do not spread storage settings across shell startup files, global Cargo config, and multiple manifests without verifying precedence.
- Profile changes trigger rebuilds without immediately reclaiming old variants. Budget temporary headroom, measure rebuild/edit-rebuild time and resulting size, and never discard active incremental state just to test profile tuning.

## Cleanup workflow

1. List exact resolved paths, allocated sizes, owners, and reproducibility. Check symlinks, shared target directories, mounts, tracked files, embedded repos, and concurrent builds or running binaries; stop on unknown ownership or failed inspection.
2. Prioritize finished coverage runs, obsolete custom/release profiles, and inactive projects over active development state (timestamps alone do not prove inactivity).
3. Match scope to existing authorization (an inspection request authorizes no deletion; present concrete candidates before asking). Preview with native Cargo commands using the build's verified directory/config overrides—for example `cargo clean --doc --dry-run --verbose` or `cargo clean --profile <name> --dry-run --verbose`. If local Cargo lacks `--dry-run`, inspect contents explicitly and never silently broaden.
4. Revalidate targets immediately before removal, execute sequentially, and stop on the first error. Preserve source, manifests, lockfiles, needed reports, and sole retained copies of deliverables.
5. Record the command, exit status, and before/after measurements. Distinguish allocated estimates from actual reclaimed filesystem free space (hard links, shared storage, open files, and concurrent writes affect reclamation).

`cargo clean` scope traps:
- Reserve unqualified `cargo clean` for an explicitly selected inactive workspace whose entire build state may be discarded.
- `-p` is not an age filter and discards that package's incremental work; `--workspace` selects workspace packages, not every cached dependency.
- With shared targets or `build.build-dir`, establish both final and intermediate scope before cleaning (a profile output can serve multiple projects); never recursively delete every directory named `target`.

## Coverage artifacts

- Keep normal and instrumented builds separate. Inspect the installed coverage tool, its configuration, and `CARGO_LLVM_COV_TARGET_DIR` rather than guessing paths. Export retained reports outside affected directories, and never carry instrumented `show-env` variables into subsequent normal builds.
- For `cargo-llvm-cov`: `cargo llvm-cov clean --workspace` resets workspace artifacts (does not reclaim the full dependency cache), whereas `cargo llvm-cov clean` removes coverage build and output directories broadly (including a separate coverage build dir). Neither supports `--dry-run`—inspect resolved paths and sizes first, and resolve any `show-env` or target-dir overlap with normal development storage before cleaning.

## Cargo home and rustup

- Resolve `CARGO_HOME` and `RUSTUP_HOME` rather than assuming defaults; never delete either root as a cache. `CARGO_HOME` holds installed executables, metadata, config, credentials, offline dependencies, and private Git sources.
- Current Cargo automatically ages out unused global download caches during qualifying commands (not project build artifacts). `cache.auto-clean-frequency` controls check frequency, not retention age or max cache size, and offline/frozen runs disable automatic deletion. Verify installed Cargo support before changing config, and do not recommend unstable manual GC commands as stable.
- Before removing rustup toolchains, components, or targets, check project toolchain files, CI/MSRV needs, nightly workflows (Miri/nightly features), LLVM coverage tools, and `rust-src` editor/build needs. Use native `rustup` uninstall/remove and `cargo uninstall` only for reviewed, authorized selections.
