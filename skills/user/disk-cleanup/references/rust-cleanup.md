# Rust project cleanup

Run `rust list --root <parent> --idle 30m` against the parent directory containing Cargo projects, not an individual project. Nested projects count in their parent's activity scan and are not independently discovered for deletion.

## Artifact scopes and workflow

| Scope | Project-relative path | Effect |
| --- | --- | --- |
| `tmp` | `.tmp` | Remove reviewed temporary artifacts; retain protected contents and their ancestor containers. |
| `coverage` | `target/llvm-cov-target` | Remove instrumented coverage output while keeping ordinary `target/debug` state. |
| `target` | `target` | Discard the full local build cache, including incremental state and nested coverage output. |

`coverage` is a subset of `target` — never add them together (selecting both removes `target` once). Missing artifacts report `exists: false` and `bytes: null`; failed inspection is never a zero-byte measurement.

1. Review activity, exact artifact paths, allocated sizes, and preserved contents.
2. Verify build and coverage commands do not share these paths with another project or redirect coverage into normal development storage. Review `.tmp` for backups, databases, sessions, and irreplaceable outputs.
3. Match user authorization: “temporary files” alone does not authorize `target` removal (ask once). Preserve incremental compilation unless full `target` removal is selected.
4. Preview with `rust remove <projects...> --root <parent> --idle 30m --artifacts <kinds>` (`--artifacts tmp` or `coverage` preserves normal dev builds), then add `--execute` within authorization. Read the execution log and measure free space afterward.

Never disable incremental compilation or add unconditional `cargo clean` to everyday builds. Prefer cleaning completed coverage runs and explicitly selected inactive projects; agree on retention and storage budgets before scheduling automatic deletion (this tool installs no scheduler).

## Activity, preservation, and storage guards

- **Activity:** Uses a fixed cutoff captured at start. Idle requires all physical file and directory mtime/ctime (including hidden files, artifacts, and Git metadata — not atime) and Git activity (refs, reflogs, `FETCH_HEAD` across owner and nested checkouts) to be strictly older than the cutoff, with no matching process. Unborn repos qualify via filesystem evidence; missing Git owners or failed Git commands block inspection.
- **Processes:** `lsof` checks the current Unix user's open files, mapped executables, and working directories under the project, failing closed on unknown diagnostics or warnings affecting the project/ancestors (unrelated inaccessible-mount warnings are returned in `processWarnings` without blocking). Other users' processes and external symlink targets are outside this check, and checks are snapshots rather than locks — coordinate with concurrent workers.
- **Preservation:** Preserves tracked content, symlinks, special files, mounted filesystems, embedded `.git` entries, and bare repo layouts (`HEAD`, `objects`, `refs`). Splits `.tmp` around embedded repositories rather than deleting retained clones. Revalidates before each removal batch and stops on the first failure, keeping a partial receipt.
- **Cargo metadata:** Runs `cargo metadata --format-version 1 --no-deps --locked --offline` with `RUSTUP_AUTO_INSTALL=0` (never relax failures). Requires workspace root to equal the project, all member manifests inside it, and resolved target to equal local `target`. Separate build directories, external members, nonstandard targets, custom coverage dirs, earlier build overrides, and shared targets require manual review and are not removed here. Verify resolved paths before native Cargo or coverage-tool cleanup.

## Output and maintenance

`rust list` exits `1` if any project inspection failed while keeping successful reports. Active projects are preserved without failing; inspection failures abort `rust remove`. An empty action set returns `execute: false` and writes no log even with `--execute`.

Never substitute generic `paths remove` to bypass a failed Rust inspection — it does not run Rust inactivity or process checks.

Maintain [inspectRustProjects.ts](../scripts/inspectRustProjects.ts), [inspectRustActivity.ts](../scripts/inspectRustActivity.ts), [selectRustArtifacts.ts](../scripts/selectRustArtifacts.ts), and [removeRustArtifacts.ts](../scripts/removeRustArtifacts.ts) together with their behavioral tests.
