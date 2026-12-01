# Go Build Storage & Temporary Files

Applies alongside the programming skill's **Development artifacts** and **Test cleanup** rules.

## Task Artifact Budget (5 GB)

- Keep artifacts owned by the current task at or below **5 GB (5,000,000,000 allocated bytes)**: task-created temp files, build outputs, test/coverage/profiling artifacts, retained task-created generated files, and task-dedicated caches. Count physical storage once across checkout, worktrees, and external outputs (no nested double-counting); moving files does not reset the budget, and the same baseline persists across retries, resumed sessions, and handoffs.
- **Exclude** pre-existing artifacts, other tasks' outputs, shared/global caches (`GOCACHE`, `GOMODCACHE`), downloaded dependencies, installed tools, and runtime data (sessions, credentials, databases). Excluded storage exceeding 5 GB does not block task work or authorize cleanup; actual filesystem exhaustion is a separate blocker.
- **Attribute before acting**: resolve `go env GOCACHE GOMODCACHE GOTMPDIR GOBIN GOPATH` plus build flags and output paths. Baseline reused output directories, measure attributable deltas before and after artifact-producing runs, monitor long-running commands, and never charge an entire reused directory to the task. If concurrent writes prevent reliable attribution, report that limitation and continue while filesystem space permits — uncertain ownership never authorizes deletion.
- **At the 5 GB limit**: pause only operations that increase counted artifacts, delete verified task-owned disposable files, and remeasure while continuing independent authorized work. If required artifacts still do not fit, preserve them and report their paths, sizes, affected operations, and the budget or scope decision needed.

## Go Scratch & `go test` Temp Rules

- Create the command-scoped `GOTMPDIR` child under `.tmp/` before running build-only Go commands. Avoid `-work` unless investigating compiler output, and delete its retained work directory immediately after inspection.
- **Keep `go test` on system temp**: `testing.T.TempDir` honors `GOTMPDIR` as well as `TMPDIR`, so leaving `TMPDIR` alone is insufficient. Never let project-local `GOTMPDIR`, `TMPDIR`, `TMP`, or `TEMP` reach test binaries; if a separate compile phase uses owned scratch, unset build-only overrides before tests run. Never redirect test fixtures into the enclosing Git checkout or home tree to control compiler scratch.

## Cleanup & Shared Cache Boundaries

- Delete task-owned scratch experiments, obsolete test binaries, and intermediate coverage/profile files as soon as results are consumed or retained outside disposable storage, and run final cleanup before handoff (do not wait for an inactivity threshold).
- Inspect ownership, tracked contents, symlinks, and concurrent users before deleting. Remove only exact task-owned disposable paths — never wipe `.tmp`, `bin/`, or a shared cache by name. Preserve source, fixtures, manifests, lockfiles, deliverables, diagnostic evidence, active processes, runtime data, and other agents' artifacts.
- Reuse the normal shared build cache; never create one per command, clear it before builds, or apply the 5 GB task budget to it. The task budget grants no authority to delete or reconfigure shared storage: inspect retention or run `go clean -cache` only under separate authorization (or actual disk-pressure diagnosis after coordinating consumers) covering discarding the entire resolved cache.
- `go clean -testcache` expires test results and does not reduce build-cache size. Never run `go clean -modcache` for a task budget (downloaded dependencies are excluded; preserve offline/private dependencies and installed tools).
- Verify exit status and remaining task-owned allocations after any authorized cleanup; report shared or dependency storage separately only when relevant to authorized maintenance or an actual disk-space blocker.
