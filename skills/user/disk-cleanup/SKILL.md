---
name: disk-cleanup
description: Use when inspecting development, home-directory, or Docker disk usage, freeing disk space, cleaning caches or Trash, removing installable dependencies, or reviewing Git worktrees and temporary artifacts.
author: alexgorbatchev
metadata:
  created_on: '2026-10-05 07:10'
  last_modified: 2026-12-15 15:45
  status: current
---

Use [scripts/cleanup.ts](scripts/cleanup.ts) via `AGENT=1 bun "<%- file_dir %>/scripts/cleanup.ts" <command>`; do not assume cwd is the skill directory. Install locked dependencies with `bun install --frozen-lockfile` from the skill directory first. Run `<command> --help` for flags, defaults, and argument syntax.

Requires Bun, Git, and GNU `du`, `df`, and `rm` (auto-resolved, preferring `gdu`, `gdf`, `grm` on macOS — no `gnubin` PATH override needed). `rust` commands also require Cargo and Unix `lsof`; `native` also requires Unix `lsof`.

## Inspect before selecting deletions

1. Identify the target root, defaulting to `$HOME`, and pass it explicitly via `--root` (the CLI default is `.`).
2. Run `disk assess --root <target> --system` for general machine disk-space requests on macOS or Linux; omit `--system` for a selected project or directory. Wait for the final `assessment complete` / `assessment INCOMPLETE` line and process exit before recommending or asking about deletions — never act on early cache output while sections are pending.
3. Report the largest paths across the entire root, including development projects and hidden directories. On `INCOMPLETE`, report successful sections alongside every failed section and its errors; never present incomplete coverage as full. Report `restricted` paths as unscanned exclusions, and never sum nested or overlapping directory totals.
   For a full assessment or rescan, render labeled horizontal bars inline for free space, the largest storage areas,
   build/cache and stale-tooling candidates, and Docker reclaim estimates. Give each group its own scale and units.
   Lead with free space and percent used, and compare with the last verified reading for the same filesystem when
   available. Keep Docker's reported estimates distinct from observed host space. Show coverage gaps and verified
   app-backup findings when available. If inline rendering is unavailable, present the figures in a chat table.
4. Drill down where needed: `disk inspect` for fixed-depth directories smaller than `--size`, `folders list` for stale folders, `dependencies list` for full dependency rows (assessment summarizes entries under 1/10th of `--size`), `worktrees list` for workspace registration and status, and `rust list` + [Rust cleanup workflow](references/rust-cleanup.md) for Cargo builds.
5. Match proposed targets to existing user authorization; an inspection request authorizes no deletion.
6. Run the removal command without `--execute` to preview current targets. Present the concrete preview to request any missing authorization; add `--execute` only within authorization.
7. Report verified removals from the execution log and actual free-space change from `df`, separate from allocation estimates. Hard links and concurrent writes can make the free-space delta differ or go negative; never sum allocations and claim that amount was reclaimed.

Never infer disposal from `.tmp`, `.cache`, `.output`, or `.workspaces` names. Review contents for backups, model weights, agent sessions, credentials, databases, and unregistered workspaces. Never delete an entire agent runtime output directory as regenerated configuration. Report unregistered workspace directories explicitly rather than as registered Git worktrees. On scan errors, report successful entries alongside errors; treat `null` or `?` registration, allocation, or status fields as unknown, never safe or zero.

## Command selection and contracts

- `disk assess`: combined streaming scan (always compact text, not JSON) covering capacity, paths `>= --size` at every depth, dependencies, worktrees, stale folders, and Docker. `--system` adds macOS OS temp + sibling `X`, `~/Library/Caches`, `/Library`, `/private/var/log`, or Linux OS temp, `/var/tmp`, `/var/cache`, `/var/log`, `~/.cache`; unsupported platforms reject `--system`. Extra system roots are inspection scope only, never deletion targets. Assessment is a snapshot (removals still revalidate); completion indicates scan completion only, never deletion safety.
- `disk inspect`: fixed-depth capacity and folder breakdown.
- `folders list`: stale directories exceeding `--size` and `--days` (prunes nested matches unless `--no-prune`; `--depth` limits reported depth while sizes and timestamps cover full subtrees). Route reviewed candidates by type: authorized `.cache`/`.tmp` → `paths remove`, registered worktrees → `worktrees remove`, tool runtimes → native package manager or uninstaller.
- `dependencies list` / `remove`: outermost `node_modules` in inactive Git repositories.
- `rust list` / `remove`: direct child Cargo projects; load [references/rust-cleanup.md](references/rust-cleanup.md) before use.
- `paths remove`: reviewed artifacts strictly beneath `.tmp`, `.cache`, `node_modules`, `target`, or `dist`. Rejects arbitrary `.npm`, `.bun`, and Trash paths.
- `native review` / `remove`: exact reviewed cache/temp directories outside `paths remove`'s naming policy.
- `worktrees list` / `remove`: linked worktrees and `.workspaces` entries; removes only validated registered linked worktrees through native Git.
- `skill`: prints this `SKILL.md` verbatim.

**CLI contracts:**
- `AGENT=1` (`true`/`yes`) emits compact JSON for non-streaming commands, untruncated help/errors, and the agent help alert; other values emit indented JSON and width-wrapped help.
- Exit `0` on success or help; `1` on validation, usage, inspection (including partial/incomplete scans), removal, or verification failure. `restricted` paths and invalid Git metadata alone do not exit `1`.
- Removal commands preview unless `--execute` is passed. Inspection and preview write no logs. Nonempty executions write `<root>/.state/cleanup-*/execution.json` (`native` uses `<root>/.state/native-cleanup-*`). Retain `.state` audit records; never treat them as `.tmp` or select them for deletion.
- Removal paths resolve relative to `--root`; absolute paths must be strictly inside `--root`. Commands reject filesystem-root cleanup, duplicates/overlaps, symlink targets or ancestors, filesystem crossings, Git metadata, and root's `.state`. Never pass wildcards or shell-expanded lists.

**Scan semantics** (shared by `disk assess`, `folders list`, `dependencies`, and `worktrees`):
- Single physical traversal on the root filesystem: ignores symlinks, stays on one filesystem, counts each hard-linked file once (regular-file allocations and timestamps). Git-registered worktree paths are reconciled with their physical paths within the scan root.
- `restricted` (`EACCES`/`EPERM` below root): excluded from totals without failing the scan; ancestors' allocations stay unknown, so dependency/worktree entries above them fail as errors and stale classification skips them. On macOS, Full Disk Access brings most into scope. An unreadable or missing scan root is an error.
- Vanished (`ENOENT`) paths during scan are omitted without failing; a deleted directory still registered in Git is reported `prunable`. Non-`ENOENT` failures stay errors.
- Invalid `.git` metadata (not a repo, broken gitfile, missing worktree, different resolved top level) is reported as data, not an error: owned dependencies are preserved as `invalid Git metadata`, and `.workspaces` entries beneath it have unknown registration. Ownership refusals and other Git errors stay errors.

## Dependency decisions

Recorded Git activity is the newest committer timestamp across all refs/HEADs, reflog event time, or `FETCH_HEAD` mtime (local-only; never fetch or contact remotes). Linked worktrees share repository refs, so recent activity in one protects older worktrees.

Preserve dependencies with recent activity, unknown owners/history, invalid owner Git metadata, failed Git inspection, symlinks, tracked files, or embedded `.git` entries. Uncommitted files outside dependencies stay untouched. Do not substitute folder mtime or a clean-worktree requirement for Git history, and note that Git activity does not prove no processes are running.

When the user authorizes removing reinstallable dependencies in worktrees regardless of activity, inspect Git ownership and locate the package manifest and lockfile, then use `paths remove` (`dependencies remove` enforces inactivity). Do not classify a main checkout as a linked worktree merely because its directory is named `.workspace`. Preserve dependencies containing embedded `.git` entries; report blocked paths, select remaining validated targets, and preview before executing without weakening the guard.

## Home caches, native directories, and Trash

For home-directory inspection, pass resolved `$HOME` explicitly as `--root` and inspect `.cache`, `.npm`, `.bun`, `.cargo`, `.local/share`, and `.local/state` before proposing targets. Remeasure candidates immediately before cleanup (hard links shift totals). Inspect databases, WAL files, sessions, snapshots, installed runtimes, and model weights separately — specifically inspect OpenCode's `opencode.db` and companion files before treating its data directory as disposable. Never infer a database is a rebuildable cache from its parent directory.

For an authorized `.cache/<tool>`, inspect its contents first, then use `paths remove --root "$HOME"`. Never generalize one cache's authorization to Go, npm, Bun, browser, or other caches. Verify current official documentation before running package-manager cache commands or database maintenance.

### Reviewed native cache and temporary directories

Use after reviewing contents and identifying the producer (e.g., macOS extracted temp runtimes, browser staging clones, app caches outside `paths remove`'s naming policy). Location or runtime-looking names do not establish disposal.

1. Run `native review <exact-paths...> --root <container>` with exact directories strictly inside one root — never globs, shell-expanded lists, an entire temp/cache container, or an unreviewed source tree. Writes `.state/native-cleanup-*/manifest.json` without deleting; preserves tracked files, embedded repos, and active targets.
2. Inspect the manifest (or pass `--verbose`), then run `native remove <manifest> --root <container>` to validate and preview. Obtain missing authorization for its concrete actions. Never edit a manifest to expand scope; run a fresh `native review` when scope or contents change.
3. Add `--execute` within authorization. Writes `.state/native-cleanup-*/execution.json` and stops on the first validation, process, removal, or verification failure, retaining the manifest and partial receipt.
4. Read the receipt (or `--verbose`) and report `removed`, `preserved`, `newEntries`, `failure`, and observed `freeBeforeBytes`/`freeAfterBytes`/`reclaimedBytes` separately from allocation estimates; verify removed paths remain absent.

`lsof` visibility is limited to the invoking user's processes and snapshots cannot lock out a producer that starts afterward — coordinate stopping the producer when needed. Never weaken Git guards to remove copied repositories.

### Trash

No bundled Trash command exists. When emptying Trash is explicitly authorized, inspect resolved `.local/share/Trash/files` and `info`, reject symlink containers and filesystem crossings, save the exact entry list, and remove the enumerated entries with native `rm -r --` while preserving both containers (no wildcards or `-f`). Preserve unrelated home data, log selected entries, exit status, before/after `df`, and failures in `.state`, verify both containers are empty, and report any concurrent arrivals or failures.

## Docker

No bundled Docker cleanup command exists. Include Docker in system-wide inspection: check `docker context show`, `docker context inspect`, and `docker info --format '{{.DockerRootDir}}'` before attributing usage to the local disk (context may be remote). Report daemon unavailability rather than zero usage. Inspect `docker system df`, `docker system df -v`, `docker ps -a`, and container mounts. Report images, build cache, containers, and volumes separately; do not sum shared layers; review bind-mounted host data separately.

Reclaimable figures are estimates, not deletion authorization. Preserve volumes unless contents are reviewed and removal is explicitly authorized (zero container links does not establish disposal). Review unused locally built images before removal. Use native Docker commands; never recursively delete the Docker data directory. Verify local CLI help and official docs before choosing flags — `docker builder prune` may invoke Buildx, whose `--all` semantics differ.

When all unused build cache and images are authorized, run sequentially and stop on failure: `docker buildx prune --builder <verified-builder> --all --force`, then `docker image prune --all --force`. `--force` only skips Docker's confirmation prompt; it never authorizes volume deletion or filesystem force removal. Never substitute system or volume pruning for a cache-only request. Record prune output and before/after `docker system df` and local `df` in `.state`, and verify retained containers afterward.

## Worktrees and explicit artifacts

### Workspace staleness evidence

Supplement `worktrees list` with all four operator checks before proposing workspace cleanup. Record inspection time, evidence, and unknowns; directory age alone never establishes disposal safety.

1. **Git activity:** Capture local commits, reflogs, and branch ancestry before checking the live remote `main` (or verified integration branch) — do not trust cached tracking refs; fetch missing objects only as needed without switching or resetting, and keep dependency scans local-only so remote checks do not manufacture activity. Check HEAD, local refs, and recoverable reflog commits; preserve unpublished history (similar diffs from squash/cherry-pick are not proof). Report missing/expired reflogs and unavailable remotes as evidence gaps.
2. **Local changes:** Inspect staged, unstaged, deleted, and untracked files with newest modification timestamp; review ignored artifacts separately. Missing timestamps (including deleted files) are unknown; old timestamps never make uncommitted work disposable.
3. **Runtime use:** Check processes using the directory or descendants as cwd, executable, or open files; record PIDs. Preserve active workspaces and never kill consumers to qualify a directory for cleanup. Permission errors or incomplete visibility leave runtime use unknown.
4. **Ownership:** Resolve Git metadata, owning repository, and registration; distinguish valid registered worktree, standalone clone, and broken reference (`.workspaces` does not imply a linked worktree). Preserve unknown or broken ownership.

Report each candidate as `active`, `inactive with unpublished/local work`, `inactive and published`, or `unknown` with latest activity date/age and missing checks. Only an `inactive and published` candidate with all four checks complete may proceed to `worktrees remove` preview (recheck local changes, runtime use, and publication before removal). Standalone clones and broken references never qualify for `worktrees remove`.

### T3 Code worktrees

T3 Code creates linked worktrees under `~/.t3/worktrees/<project>/` and leaves detached ones (delegated tasks, reviews) behind after their threads finish. When cleaning them up:

1. Inventory with `worktrees list --root ~/.t3/worktrees`; a `null` branch marks a detached worktree. T3's own worktree listing omits detached worktrees.
2. Establish thread use from T3's state database opened read-only (`sqlite3 -readonly ~/.t3/userdata/statev2.sqlite`): each `orchestration_v2_projection_threads.payload_json` records `$.worktreePath` and `$.lineage.rootThreadId`. Compare with T3's thread list across all projects, including subagents, filtered to `preparing`, `queued`, `starting`, `running`, and `waiting`. A worktree bound to an unfinished thread, or to a thread whose root is unfinished, is `active`; archived, deleted, and finished threads do not keep it in use. An unreadable database or changed schema leaves thread use unknown.
3. Complete the four staleness checks above for every remaining candidate.
4. Remove registered worktrees nested inside a candidate (such as review checkouts under its `.tmp/`) first, under the same checks.
5. A detached HEAD that no branch or tag retains blocks removal. When the request authorizes removing that worktree, first retain its HEAD on a local `preserve/<worktree-name>` branch in the owning repository and report the branch; otherwise preserve the worktree.
6. Preview with `worktrees remove --root ~/.t3/worktrees`. When only ignored entries block it, review them: if they are solely reinstallable dependencies, build output, and caches, remove the worktree with native `git worktree remove` (no `--force`) from its owning repository; preserve worktrees holding env files, databases, evidence, or other non-regenerable ignored data.
7. Leave non-worktree entries under `~/.t3/worktrees` untouched; they can be symlinks to retained evidence elsewhere. Never run recursive or `find -delete` cleanup there.

### Removal guards

Remove worktrees only with native `git worktree remove` (never recursive deletion or `--force`). Rejects the main worktree, unregistered/locked/prunable targets, index locks, changed/untracked/ignored files, and HEADs not retained by a branch or tag. Review ignored artifacts separately with `paths remove` when authorized, then retry preview. Preserve branches and tags; never infer a branch is merged from its folder name. On dirty worktrees or detached commits, report the blocking evidence and stop — do not stash, reset, commit, or unlock.

Artifact removals reject tracked files, embedded `.git` entries, and root's `.state`. Review backups regardless of cache path name. Batches validate every target before the first deletion, revalidate before each removal, and stop on the first failure while retaining the partial execution log.

## Maintenance

Read [scripts/inventory.ts](scripts/inventory.ts) (activity), [scripts/removeTargets.ts](scripts/removeTargets.ts) (deletion), and [scripts/inspectWorktrees.ts](scripts/inspectWorktrees.ts) (worktrees) when changing script behavior. Update this file and `last_modified` alongside CLI changes, run `just check` from the skill directory, and keep tests in [scripts/__tests__/cleanup.test.ts](scripts/__tests__/cleanup.test.ts) with test artifacts in `.tmp`.
