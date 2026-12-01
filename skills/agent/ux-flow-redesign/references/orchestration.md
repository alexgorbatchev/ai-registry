# Orchestrating units

- [Unit design](#unit-design)
- [The unit prompt](#the-unit-prompt)
- [Checkpoints and resume](#checkpoints-and-resume)
- [Delivery](#delivery)
- [Barriers](#barriers)
- [Shapes](#shapes)
- [Sizing](#sizing)
- [Services](#services)
- [Failures](#failures)
- [Ownership](#ownership)
- [Without parallel agents](#without-parallel-agents)

Apply to every unit (parallel or sequential). Any agent, service or host can die mid-run, so keep units small, checkpointed on every write, and delivering immediately as they finish.

When the runtime supports a detached, supervised or turn-independent orchestrator, prefer it for long runs so conversation interruptions or compaction do not kill in-flight units; the conversation launches, reads checkpoints and resumes with a skip list. In turn-bound runtimes, use standard subagent or sequential execution with checkpoints and skip lists.

Paths and unit keys follow `SKILL.md` ("Artifact layout and naming", "ID conventions"). Unit prompts invoke scripts from project root as `bun <skill>/scripts/<name>.ts` with `<skill>` expanded to an absolute path.

## Unit design

| Phase | Unit key | Scope | Handoff |
| --- | --- | --- | --- |
| 2 | `review-<area>` | one roster slice or end-to-end journey (`review`, `blind`, `verify`, `deliver`) | `findings/<area>.json`, `.blind.json`, `.verdicts.json` |
| 4, 6 | `flow-<key>` | one flow across stages | flow checkpoint + artifacts |
| 5 | `audit-<dimension>`; `critique-<lens>`; `reference` | one audit dimension; one critique lens; author synthesis/revision | `patterns/audit-<dimension>.json`; `patterns/critique-<lens>.json`; `patterns.md` |
| 8 | `reconcile-<key>`; `integrate`; `critic` | one flow reconciled; serial integration; completeness critic | conformed flow; landed revision; per-flow verdict |
| 2+ | `verify-<ticket>` | one delivered P0/high-severity ticket | checkpoint + verdict on ticket |

Phases 1, 3, 7 and 9 run inline in the orchestrator; their output files (`flows.md`, `assignments.md`, `patterns.md` section 5, `verification.md`) are their checkpoints.

A restarted unit keeps its key to resume from its checkpoint; a deliberate rerun of a completed unit (e.g. zero-finding rerun or Phase 8 reference-drift re-check) takes a suffixed key (`review-<area>-2`, `reconcile-<key>-2`).

Size every unit and stage to ~30 minutes (split by flow/entity/ticket, never open-ended exploration; ~6–12 strong findings per review unit, one complete readable journey per diagram). Allocate resources deterministically from the unit key so restarts match:

| Resource | Per-unit allocation |
| --- | --- |
| Output files | own checkpoint, handoff and artifact paths only |
| App instance | own port and preference/state store against shared backend |
| Browser session | `<unit-key>-<stage>` (e.g. `review-<area>-verify`), closed on exit |
| Screenshot dir | `<local>/shots/<unit-key>/` |
| Data sandbox | named writable records with enumerated write limits |
| Diagram out-dir | fresh numbered `<local>/archify/<key>-<stage>-<n>` per attempt |

When sharing a backend, tell every agent that out-of-sandbox data churn and isolation artifacts (e.g. loopback server labels) are never product findings. Before the first unit launches, sync and rebuild the app, prepare helpers/validators, measure capacity, start and health-check services, and fix the unit list and allocations ([review](review.md#preflight)).

## The unit prompt

Include these sections in order:

1. **Shared context block** (identical across the run): product and component ownership boundaries; problem solved; input paths noting irregularities (e.g. flow without proposal file); seed lists marked `"seeds, not the full list"`; binding contracts by document and section name (never copied or by line number); recent expected changes; owner-settled intent stated as prohibitions; write boundary (read-only except named outputs, no pushes, no commits except Shape D deliver, no tracker writes except delivery); absolute `<local>/shots/<unit-key>/` path for all evidence (never relative paths into checkouts).
2. **Unit brief:** roster IDs, flows/end states to exercise, evidence paths, overlapping existing tickets and prior titles not to duplicate.
3. **Safety and write limits:** enumerated countable limits (reads/previews allowed anywhere). Never install/upgrade tools, change server settings, edit unlisted repo files, run state-changing Git commands, or start/stop/restart services.
4. **Evidence standard:** live observation first, then code `path:line` at pinned revision; mark pain points per `SKILL.md`; open every screenshot before citing ([review](review.md), [diagrams](diagrams.md)).
5. **Checkpoint instruction** (paste verbatim with the unit's checkpoint and handoff paths):

   ```text
   CHECKPOINT (mandatory; agents in this run can be killed at any moment and restarted from this prompt): <files> record your progress. Read them first. If they exist, keep everything they record and continue with work they do not record; never start over. If your stage is already "done" and its output files exist, return immediately with their paths. After each finding, decision or step, rewrite the complete file so it is valid on every write. Keep entries compact so rewrites stay cheap. If you cannot finish, set "status": "blocked" in your checkpoint with "blocker" (the cause and its evidence) and "unblock" (the exact condition and next action) before returning.
   ```

6. **Handoff validator:** exact `validate-handoff.ts` command (3-attempt cap; environment-caused failures go in `environmentIssues` and orchestrator marks unit failed for re-queue). Handoff schemas live in [review](review.md#findings-file), [verification](review.md#verification), [audits](pattern-reference.md#audits) and [critique](pattern-reference.md#critique). Flow stages have no handoff kind; their gates are diagram validation, folder wireframe lint, and checkpoint completion.
7. **Environment-issue channel:** `environmentIssues` in return for outages, missing sandboxes or isolation artifacts (never product findings; agent never repairs shared services).
8. **Delivery step** (final pipeline agent only, when tickets are in scope and handoff validates): file via `issue-tracker` and record ticket IDs in checkpoint.
9. **Budget:** ~30 minutes, target count, `"prefer fewer strong results over many weak ones"`.
10. **Structured return:** minimal pointer schema (e.g. `{unit, files, count, titles, delivered, environmentIssues}`); durable files hold the real output.

## Checkpoints and resume

Every unit keeps `<state>/units/<unit-key>.json` (`status`: `pending | in-progress | done | blocked | failed`; `blocker` and `unblock` when blocked/failed; `committed` recording the publish commit or why uncommitted—stages editing repo files are done only once `committed` is set) and drafts in `<state>/units/<unit-key>/`:

- **`review-<area>`:** tracks `review`, `blind`, `verify`, `deliver` plus `tickets` map (`finding ID -> ticket ID`; merged findings map to survivor's ticket), updated after every item.
- **`audit-*` / `critique-*`:** handoff file rewritten per item; checkpoint tracks status.
- **`flow-<key>`:**

  ```json
  { "unit": "flow-<key>", "status": "in-progress",
    "stages": {
      "current":  { "status": "done", "json": "…", "html": "…", "revision": "<sha>", "validationReceipt": "…", "notes": "attempts, finding → ticket map" },
      "proposed": { "status": "in-progress", "json": "…", "html": "…", "proposal": "…", "wireframe": "…", "notes": "contract changes, backend work, priority" },
      "publish":  { "status": "pending", "published": null },
      "package":  { "status": "pending", "shots": {}, "ticket": null,
                    "links": { "proposal": false, "wireframeNav": false, "indexCard": false, "docsIndexRow": false },
                    "blockedBy": {}, "committed": null } } }
  ```

  `published` holds the orchestrator's publish commit or `"unauthorized"`. `blockedBy` maps each covered ticket in `assignments.md` to `linked` or `skipped` (with forbidding instruction, [tracker restructure](proposals-and-tickets.md#tracker-restructure)). When tickets are in scope, `package` is done only when `ticket` is set, all four `links` are true, all covered tickets are in `blockedBy` and `committed` is set; otherwise when nav reads `"not filed yet"` and report lists the flow.
- **`reconcile-<key>`:** tracks `reconcile`, `review` (per round), `fix` and `deliver` (`committed` plus each delivery sub-step so restarts repeat none). `units/integrate.json` records reference base/tip, re-checked flows, regenerated diagrams, `{spec, blob, attachment}` per ticket image, landed revision and branch deletion. `units/critic.json` holds the critic verdict.
- **`reference`:** `patterns.md` written section by section so restarts continue.

Two-layer resume:

1. **Orchestrator** computes completed work from durable outputs only (checkpoint `done`, output files exist, handoff validates) and passes skip tokens (`<unit-key>` or `<unit-key>:<stage>`). Skipped stages return stubs with existing paths. A recorded `ticket` ID means filed, not done: rerunning `package` completes only missing `links`/`blockedBy`/`committed` and never files again.
2. **Unit** reads its checkpoint first, returns immediately if done, and validates before every return.

Replay engines replay only completed calls; in-flight calls rerun from their prompt and rely on checkpoints. Skip a stage only when its consumer reads a durable file on disk.

## Delivery

When tickets are in scope, each unit delivers inside its own pipeline as soon as verified (review after verify; flow package after `published`), never waiting on barriers or run end—stopping only at an explicit hold (e.g. `"show me before filing"`).

- File via `issue-tracker` and record ticket IDs in the checkpoint immediately.
- Edit shared pages (`wireframes/index.html`, `<docs>/index.md`) and run `scaffold-flow.ts` serially in the orchestrator only.

## Barriers

Wait for all units only when every unit's output is needed (cross-unit dedupe, `reference` synthesis, completeness critic, Shape D cross-flow check):

- Filter to units with valid handoffs, log missing ones (`WARNING: audits missing for <keys>`), and tell the barrier agent to read missing sources directly.
- Never block delivery on dedupe; units dedupe against the ticket digest and prior titles before filing, and the dedupe barrier records cross-unit duplicates on delivered tickets ([review](review.md#dedupe)).
- Run the completeness critic ([review](review.md#completeness)) after wave 1 and again later; check that every cross-flow capability has one end-to-end owner.

## Shapes

`pool(items, n, fn)` catches failures as null; `skip` holds done keys. Run data-disjoint shapes concurrently (e.g. gap round + Shape F).

### A. Review pipeline

Phase 2. Verifier starts per unit as soon as review + blind finish:

```text
units = review-<area> for each roster slice and end-to-end journey - skip
pool(units, n, unit =>
  review(unit)  -> <state>/findings/<area>.json            # checkpointed; validate findings
  blind(unit)   -> <state>/findings/<area>.blind.json      # fresh reviewer, matrix frames only; triaged into findings
  if no findings: return {unit, count: 0, coverage}
  verify(unit)  -> <state>/findings/<area>.verdicts.json   # reproduces every P0/P1; validate verdicts
  deliver(unit) -> tickets through issue-tracker; IDs in units/review-<area>.json)
after wave 1: critic(coverage, titles, filed tickets, roster) -> gap units -> same pipeline
dedupe(units that exist) -> duplicates recorded on delivered tickets
```

Since `validate-handoff.ts findings` rejects empty arrays, a zero-finding unit records `"count": 0` and coverage in its checkpoint as done (included in `skip`), and completeness reruns it once under `<area>-2` ([review](review.md#findings-file)).

### B. Per-flow redesign pipeline

Phases 4 and 6:

```text
pipeline(flow):                                                   # unit flow-<key>
  current(flow)  -> <key>-current.json + render                  # Phase 4
  proposed(flow) -> <key>-proposed.json + render, proposals/<key>.md, wireframes/<key>.html (lints clean)
  publish(flow)  -> orchestrator, serially: commit and push flow files; published: <commit>
  package(flow)  -> screenshots of both renders (opened & checked);
                    if tickets in scope: file redesign ticket, record ID, links and blockedBy,
                    orchestrator commits link edits (done only when all recorded); else stop
current(exemplar); proposed(exemplar); check vs reference & fix; publish(exemplar); package(exemplar)
pool(flows - exemplar - skip, n, pipeline)   # failures return {key, failed: stage}; other flows continue
```

- `package` waits for `published` (`"unauthorized"` triggers `SKILL.md` `"not published yet"` fallback).
- `current` may run before Phase 5 (alone or beside Shape C); `proposed` requires published `patterns.md`. Split wireframe into its own stage if `proposed` would exceed ~30 minutes. Diagram failures past Archify's repair limit block the stage ([diagrams](diagrams.md#running-archify)).

### C. Pattern reference

Phase 5 (or recovery after uncoordinated parallel design, followed by Shape D):

```text
factcheck = start parallel(P0 claims x angles, skeptic)              # joined at end
audits    = parallel(dimensions - skip, d => audit(d) -> <state>/patterns/audit-<d>.json)   # validate
log missing audits; author reads their sources directly
author(audits that exist) -> patterns.md (written section by section)
issues    = parallel(lenses - skip, l => critique(l) -> <state>/patterns/critique-<l>.json) # validate; read-only
same author revises(issues) -> every issue applied or rejected with evidence as numbered review notes
publish   -> wireframes/patterns.html; lint
await factcheck -> verdicts to author and owner
```

See [pattern reference](pattern-reference.md) for dimensions, lenses and [fact-checking](pattern-reference.md#fact-checking-a-high-severity-claim).

### D. Reconcile

Phase 8, only after every reviewed owner decision is settled:

```text
skip = reconcile-<key> units with deliver done, plus integrate and critic when done
pool(flows - skip, n, flow =>                  # units/reconcile-<key>.json
  reconcile(flow)  -> proposal, wireframe, <key>-proposed.json (validated only); before/after screenshots
  review(flow)     -> 2 parallel reviewers: (a) reference conformance & cross-artifact consistency,
                      (b) design language & rendering
  fix(flow)        -> apply valid issues, reject others with reason; re-check blockers & majors only;
                      <=2 rounds; unresolved issues travel with delivery
  deliver(flow))   -> retake after screenshots; commit flow files on run branch (no push);
                      regenerate ticket criteria/covers, attach before + final after shots, list unresolved;
                      apply tracker restructure for flow
integrate          -> one agent (units/integrate.json): rebase onto target branch; diff reference since base
                      and re-check affected flows (reconcile-<key>-2); regenerate changed diagrams once;
                      replace ticket diagram images; update shared indexes & ledger; check; land; delete run branch
critic             -> one agent (units/critic.json): per-flow complete/gaps + process improvements
```

- **Workspace:** dedicated worktree on a run branch (or dedicated run branch in assigned checkout if external writes are disallowed); never commit directly on target branch. Flow units share the worktree, editing ONLY their flow's files (proposal, wireframe, `<key>-proposed.json`, and `<key>-current.json` only if factually wrong), never stashing/resetting/rebasing/pushing, and never rendering or hand-editing diagram HTML (`validate workflow` only, [diagrams](diagrams.md#running-archify)). Wireframe shots may use `file://` URLs from the worktree.
- **Reconcile:** capture before shots; read `patterns.md` sections 2–5, flow conformance entry, common items and decision-log entries naming the flow; apply every P/W item and make all four artifacts agree with every applicable rule; record rule/entry IDs in checkpoint; leave ticket untouched until delivery; capture after shots and fix layout issues.
- **Review:** adversarial, read-only, quoting locations. Blocker = contradicts approved decision/required rule or leaves page misleading/broken; Major = missing item, cross-artifact contradiction or design-language violation; Minor = wording/ID citation. Also list missing reference conventions for the critic.
- **Deliver** (the only stage where a unit commits; idempotent via checkpoint):
  1. Retake after screenshots of final pages (never attach pre-fix shots).
  2. File missing redesign ticket if in scope (else list in report), record ID and [link it](proposals-and-tickets.md#linking-the-ticket).
  3. Commit only flow files on run branch (`git commit -F <msg-file> -- <files>`, retrying on index lock), no push; record `committed`.
  4. On existing ticket: regenerate/check criteria ([acceptance criteria](proposals-and-tickets.md#acceptance-criteria)), sync covers and check `ticket-criteria.ts fixes`, attach before + final after shots, list unresolved issues (diagram images wait for Integrate).
  5. Apply [tracker restructure](proposals-and-tickets.md#tracker-restructure) for this flow.
- **Integrate** (serial orchestrator publish; record each step in `units/integrate.json`):
  1. **Rebase** run branch onto target branch, keeping both sides on conflicts.
  2. **Reference drift check:** diff `patterns.md` and `wireframes/patterns.html` from run base to rebased tip; rerun affected flows through Shape D as `reconcile-<key>-2` before landing (unresolvable contradictions become unresolved issues on ticket and ledger).
  3. **Regenerate once:** re-finalize every spec changed on the run branch sequentially in one browser session ([diagrams](diagrams.md#running-archify)); if a spec missed unit validation and fails here, bring it within tool limits and record the change.
  4. **Ticket images:** for every regenerated diagram with a ticket image, capture from committed spec ([rendering for inspection](diagrams.md#rendering-for-inspection)), inspect, upload replacing old image, and record `{spec, blob, attachment}` with `blob` from `git rev-parse HEAD:<spec>`. Passes only when every blob matches the commit being landed (redo after any rebase changing the spec).
  5. **Shared files:** update `wireframes/index.html`, `<docs>/index.md`, and each flow's reconciliation ledger line ([synthesis](pattern-reference.md#synthesis)).
  6. **Strays:** confirm `git status --porcelain` in run worktree and main checkout has no stray screenshots/evidence (move strays to shots dir).
  7. **Check and land:** run project checks, wireframe lint and crawl; commit with `git commit -F`; land through project workflow (on rejected push: fetch, rebase, repeat steps 3–4 for rebased specs, re-check, retry; never force-push; fast-forward main checkout only if clean).
  8. **Cleanup:** delete run branch (and remote copy if ever pushed) and remove worktree; record landed revision, flow commits, unresolved issues and check durations.
- **Critic:** verifies on default branch: artifacts updated and diagrams regenerated, wireframe lints clean, `ticket-criteria.ts check` and `fixes` pass against landed files, covers use the two categories and match proposal, ticket diagram blobs match landed specs, ledger has run line, flows checked against landed reference revision, and [tracker restructure](proposals-and-tickets.md#tracker-restructure) holds. Concrete gaps become the next run's units.

### E. Salvage dead units

Mine screenshots/transcripts left by dead units with no valid handoff ([review](review.md#salvage)):

```text
for each dead unit: digest = condensed transcript
pool(dead units with usable evidence, n, unit =>
  salvage(screenshots, digest, code) -> findings; validate; verify; deliver)
dedupe(units that exist)
units with nothing usable -> re-queued as first-class units of next run
```

### F. Verify delivered high-severity items

Run for every filed P0 ticket ([review](review.md#verification)) and any high-severity ticket filed before independent verification:

```text
pool(verify-<ticket> for delivered P0 tickets - skip, n, ticket =>
  verify(ticket) from clean state, own instance and session    # units/verify-<ticket>.json
  -> verdict in checkpoint -> recorded on ticket via issue-tracker)
```

## Sizing

- Run heavy units (app instance + browser, diagram render) one at a time, with at most one basic unit (reading, reviewing screenshots, editing text) beside it. Require 1-minute load < core count, memory headroom, and ≥8 GiB free disk (raised to heavy unit's measured footprint) before each heavy start; otherwise wait.
- Log every coverage cut (capped units, dropped dimensions, skipped journeys) in run output and owner report.
- One author for synthesis and revision; parallelize independent reads only.

## Services

- Keep dependent services alive using detached/supervised starts where supported (multiplexer, OS service manager, or detached dev runner waiting for readiness); otherwise use runtime daemon/long-running tasks and verify/restart on resume.
- Health-check every allocated port and backend before launch and on resume.
- Units never start, stop or restart shared services; log outages in `environmentIssues` and never report them as findings.
- Keep launch scripts/helpers in `<state>/tools/` and invoke validators from `<skill>`, never session temp.

## Failures

- Catch unit failures as `{key, failed: stage}` so one dead unit never kills the run.
- Mark unpassed units `blocked` (or `failed` by orchestrator after inspecting termination record if agent died silently) with `blocker` (verified cause + evidence) and `unblock` (exact condition + next action). Block only dependents; effort is incomplete while any blocked/failed unit remains.
- Always read the unit's termination record (exit status, log tail, final transcript) before naming a failure cause; separate verified causes from timing hypotheses (treat ambiguous interrupt/watchdog markers as hypotheses unless logs confirm them).
- Restarted engines resume from checkpoints; after outages/reboots, health-check services, recompute `skip` and relaunch.
- Re-queue dead units with no usable output as standalone first-class units, never folded into another unit.
- Watch checkpoints actively; diagnose immediately if units stop delivering.

## Ownership

- Claim and hand off the run's own task via `issue-tracker`.
- Units write only named paths (repo artifacts in a clean worktree). Orchestrator reviews, moves scratch outputs into repo and publishes (`publish` / `committed`); commit/push rules follow `SKILL.md` "Scope boundaries" and Shape D Integrate. `issue-tracker` writes are a unit's only other external side effect.

## Without parallel agents

- Run the same units sequentially in risk order with identical checkpoints, validators, barriers and per-unit delivery.
- Run verification, critique and fact-checks as separate passes reading evidence fresh (reopen screenshots, reread code/files—never from producer memory; use a fresh session if available).
- One app instance and browser session suffice; keep per-unit sandboxes and output files.
