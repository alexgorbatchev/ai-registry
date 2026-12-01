# Running waves

The orchestrator selects tickets, starts units, reviews returns, deploys, verifies and closes. Units implement and land; they never deploy or close. `programming` owns engineering delivery inside a unit and `issue-tracker` owns tracker operations; the orchestrator loads both.

## Lanes and capacity

- Implementation units are heavy work and run one at a time; orchestrator bookkeeping and blind reviewers (reading finished screenshots) may run alongside one.
- Before starting each unit, run `bun <skill>/scripts/capacity.ts --path <worktree volume> --floor-gib <floor>`, where `<floor>` starts at 8 GiB and rises to one unit's measured peak footprint (worktree, dependencies, build output, browser). Start only when it exits 0, no other heavy lane runs, and the previous unit has landed or checkpointed and released. On exit 1, wait and remeasure. Record each reading and decision in the run log.
- Prefer workers that outlive the orchestrator's conversation turn when the runtime supports them; otherwise use normal subagent or sequential execution and resume from checkpoints.

## Units

- Key one unit per ticket (`impl-<ticket>`) or per short ordered batch touching the same code (keyed after the first).
- Brief each unit with `bun <skill>/scripts/render-brief.ts --config <state>/implementation/config.json [--unit <key>] <ticket>...` and pass its output verbatim as the prompt (never paraphrase [unit-brief.md](../assets/unit-brief.md)).
- `<local>/units/impl-<ticket>.json` records stages `claimed`, `baseline`, `built`, `verified`, `landed`, `commented`, `cleaned`, plus `worktree` and `revision`; the orchestrator adds `accepted`, `deployed`, `closed`.
- Pick wave tickets via `issue-tracker` (ready, by priority, then dependencies, foundations first). Prioritize tickets fixing test infrastructure that hides regressions (e.g. broken story/browser tests). Leave tickets outside the queue mandate queued.

## The wave cycle

1. **Start.** Run chosen tickets one unit at a time: check capacity, render brief, launch, wait for land or checkpoint-and-release before starting the next.
2. **Review returns.** Check each unit's checkpoint, ticket comment and checks against acceptance criteria; send gaps back. Verify every ticket under `filed` exists and file any unfiled defects mentioned in notes. Route a `productCalls` entry to the owner only when it meets `SKILL.md`'s definition of a product call; decide all others yourself, record the decision and reason on the ticket, and dispatch follow-up work. Continue independent work while awaiting a call.
3. **Blind review.** Once wave units land, run [blind review](visual-qa.md#blind-review) and triage on their after frames. Neither unit nor orchestrator signs off its own screenshots.
4. **Deploy and verify.** Follow **Deploy, verify, close** below.
5. **Chrome review.** Run [chrome review](visual-qa.md#chrome-review) on the deployed wave and file findings.
6. **Log.** Comment on the epic and append to `<state>/implementation/run.md`, then start the next wave including newly filed tickets.

Merge duplicates via `issue-tracker` as they appear, closing the later ticket into the survivor with its evidence carried over.

## Deploy, verify, close

Owned by the orchestrator when config includes `deploy` and policy authorizes deployment:

1. Deploy accepted, landed tickets together from the configured location using a disposable worktree at the target branch's fetched tip (or clean checkout if worktrees are unavailable), removing it afterward; never deploy from a unit's unlanded worktree.
2. Verify each ticket's changed states in production and run `audit-screen.ts` over `qa.screens` across the matrix. Any regression blocks closing its ticket and becomes a new ticket or next-wave fix.
3. Close each verified ticket via `issue-tracker` with the deployed revision. Close a redesign ticket once all its slices are closed and its acceptance criteria are verified in production; close resolved findings with it.
4. On infrastructure deploy blockers, record blocker and unblock condition on the epic, ask the owner if approval is needed, and keep landing units to deploy together once clear. If deployment is unauthorized, report tickets as landed and awaiting deployment.

## Resume

On restart, before claiming anything new, read every `<local>/units/impl-*.json` checkpoint and its ticket (on another machine without local checkpoints, read ticket comments and the run log):

- **Revision on target branch:** continue from the first unrecorded orchestrator stage; never land again.
- **Worktree exists:** inspect status, branch, commits and uncommitted files against remote, then restart with the same key and brief to continue from the first unrecorded stage. Never recreate, reset or clean a worktree holding work. Resume preserved units in priority order as lanes free.
- **Worktree gone, nothing landed:** restart from `claimed`.
- **Claimed ticket with no checkpoint and no comment from this run:** not owned; resolve under `issue-tracker` before touching it.

## Run log

After each wave, comment on the epic and append the same entry to `<state>/implementation/run.md`: tickets landed with revisions, blind and chrome review results, deployed revision and host, tickets closed, tickets filed, capacity measurements and caps, blockers with unblock conditions, and the next wave.
