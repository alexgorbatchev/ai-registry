# Git integration

Default to linear history on `main`/`master` unless repository rules or the user require a merge commit. Inspect the fetched remote target, local target, and source branch before landing.

- If the local target equals or trails the remote, fast-forward it when its working tree is clean.
- If the local target is ahead of the remote with no merges, retain all of its local commits and include them in validation and publication regardless of who authored them.
- If the local target diverges from the remote, contains merges, or has uncommitted changes preventing a clean update, preserve that checkout and prepare an owned integration worktree from the fetched remote target, replaying the linear commits onto it without discarding uncommitted work.

The source must descend from the chosen integration tip without new merge commits. Otherwise, replay its changes onto that tip and revalidate. Land with `--ff-only`; do not introduce a merge commit to bypass a failed fast-forward. Publish the validated revision to the verified remote destination without force, and verify it remotely. If the remote advances, fetch and repeat preparation and validation.

Record the verified landed revision before cleanup. Remove owned temporary branches/worktrees only after their work is verified landed and no active worker or remaining consumer needs them. Inspect staged, unstaged, untracked, and ignored files before removal; preserve unpublished work and required evidence. Do not force removal to bypass an ownership or preservation conflict.

After interruption, verify the remote revision and remaining resources before resuming cleanup; an absent owned resource may already have been removed. Keep pending cleanup and deferred local-target synchronization in the task record, with the exact resource, remaining action, and prerequisite. Do not repeat integration solely because cleanup was interrupted.

For instruction-maintenance changes, newly documented but unimplemented enforcement is follow-up work, not an additional merge gate. Preserve existing required checks. A deferred generation/application step suspends that step and its dependents, not independent source integration.
