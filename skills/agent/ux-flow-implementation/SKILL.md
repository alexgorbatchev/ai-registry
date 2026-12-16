---
name: ux-flow-implementation
description: Use when delivering filed UX flow redesigns as working software, including filing implementation slice tickets from redesign proposals, running implementation units in waves, deploying and verifying waves in production, closing slice and redesign tickets, turning owner feedback on delivered UI into tickets, and reviewing implementation screenshots for visual defects with blind reviews, chrome reviews and a measuring screen audit.
author: alexgorbatchev
metadata:
  created_on: 2026-11-20 07:04
  last_modified: 2026-12-16 04:32
  status: current
---

## Execute the task

1. Establish the authorized scope: the named tickets, or the redesign epic's queue when the owner authorized queue execution. Implement nothing else; review-only requests produce reviews and tickets, not code. The inputs are what a UX flow redesign delivers (the `ux-flow-redesign` skill produces them): landed proposals, wireframes and a shared pattern reference, and one redesign ticket per flow carrying its acceptance criteria.
2. Load `programming` and `issue-tracker` and follow them throughout. `programming` owns the test-gating and blind-review rules; this skill applies them through the brief's final gate and each wave's blind review, and never relaxes them. [Waves](references/waves.md#lanes-and-capacity) owns lanes and capacity.
3. Set up under **Setup**, then run the steps under **Deliver** in order. Resume before starting anything new: read [waves](references/waves.md#resume) first when `<local>/units/impl-*.json` checkpoints or tickets claimed by earlier units exist.
4. Report under **Report**.

A product call is a choice the owner can judge from what users see and do. Product calls that the proposals and the pattern reference do not settle go to the owner, asked the way the owner's instructions require. Decide and record everything else, including priority, order, slicing, naming and every choice the owner could judge only after the code is explained, such as retry and refresh semantics, error and permission handling, timeouts, the data a server sends and dead code; never ask the owner about bookkeeping.

## Setup

Read [project config and state](references/project-config.md) before writing or changing any record. It defines `<state>` (the redesign run's state directory) and `<local>`, the config's fields and the slice plan.

1. Write `<state>/implementation/config.json` from [the example](assets/config.example.json) with the project's facts, and validate it with `render-brief.ts --check`.
2. Fetch the target branch and work from its tip in an isolated worktree when the runtime allows writing outside the current checkout; otherwise work on a dedicated task branch in the active workspace.

## Deliver

### 1. File the slices

Skip when the slice tickets already exist and `slices.json` records them.

1. Check that each proposal lists its delivery slices as a numbered list under `## Recommended priority` with a `Seams` paragraph ([the slice plan](references/project-config.md#the-slice-plan)); land any missing list first.
2. Write `slices-plan.json`, taking cross-flow waits from each proposal's slice notes and Seams, and `epic.md` from [the queue mandate](assets/queue-mandate.md), filling every placeholder and quoting the owner's authorization with its date.
3. Run `file-slices.ts` without `--apply`; check each listed slice's blockers against its proposal. Then run it with `--apply` and commit the record.

### 2. Run waves

Read [waves](references/waves.md) before starting the first unit; it owns lanes and capacity, briefing, the wave cycle, resume and the run log. Each unit's prompt is `render-brief.ts` output, unchanged.

### 3. Accept every wave blind

Read [visual QA](references/visual-qa.md) before reviewing any screenshot. Every wave's after frames go through a blind review by an independent reviewer and its triage, gated by `review-frames.ts check --triaged`; defects outside a change become tickets in that wave. The implementing unit and the orchestrator never accept their own screenshots.

### 4. Deploy, verify, close

Follow [waves](references/waves.md#deploy-verify-close): deploy accepted tickets together, verify each in production, close verified slices and then their redesigns, and run the chrome review on every deployed wave before the next one starts.

### 5. Turn owner feedback into tickets

When the owner reports a problem with delivered UI, reproduce it, capture it across the matrix with `audit-screen.ts`, and file it in the epic before the next wave starts with the owner's words quoted. If it reveals a class of defect, sweep the delivered screens for that class; prioritize those tickets ahead of remaining slices when controls are unusable or unreadable. Owner corrections that change a rule go into the project's instructions or the pattern reference, where later units read them.

## Scripts

Run with Bun as `bun <skill>/scripts/<name>.ts` (run with `--help` for flags).

| Script | Use |
| --- | --- |
| `render-brief.ts` | Print a unit's brief from [the template](assets/unit-brief.md) and config; `--check` validates the config |
| `file-slices.ts` | Dry-run lists slices from the plan and proposals; `--apply` creates the epic once and files unfiled slices in dependency order into `slices.json` |
| `capacity.ts` | Measure load, memory, swap and free disk; exits 1 when another heavy unit would break a limit |
| `audit-screen.ts` | Audit a screen across the matrix, save scroll-stop viewport frames (`--shots`, [captures](references/visual-qa.md#captures)) and report density; exits 1 on failure ([measuring](references/visual-qa.md#measuring)) |
| `review-frames.ts` | `manifest` builds a blind-review frame manifest (exits 1 on missing cells); `check` verifies frame and design-item coverage and (`--triaged`) finding/challenge dispositions |

## Report

- Tickets landed, accepted, deployed and closed, with revisions; redesigns closed; tickets filed by units, blind reviews, chrome reviews and owner feedback.
- Blind and chrome review results per wave, and each frame set that was not reviewed and why.
- Blocked units and tickets with their unblock conditions; tickets landed and awaiting deployment; owner decisions awaited.
- Measurements that set or changed the concurrency, and checks with durations.
