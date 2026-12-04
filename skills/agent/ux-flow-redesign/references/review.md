# Reviewing the real app and filing findings

- [Preflight](#preflight)
- [Units and briefs](#units-and-briefs)
- [Shared reviewer rules](#shared-reviewer-rules)
- [Screenshots](#screenshots)
- [Blind review](#blind-review)
- [Findings file](#findings-file)
- [Verification](#verification)
- [Dedupe](#dedupe)
- [Filing](#filing)
- [Completeness](#completeness)
- [Salvage](#salvage)

Phase 2 detail. [Orchestration](orchestration.md) owns unit sizing, checkpoints, skip lists and pools; `issue-tracker` owns all tracker calls; units never commit (`SKILL.md` "Scope boundaries"). Each area runs as `review-<area>` (`review`, `blind`, `verify`, `deliver`) at `<state>/units/review-<area>.json`; post-filing P0 re-verification runs as `verify-<ticket>`.

## Preflight

Run inline before launching parallel units:

1. **Current build:** fetch app and dependent backends; fast-forward a clean checkout of default branch and rebuild (if user checkout is dirty/diverged/other branch, report it and build from a clean worktree—never touch the user's checkout). Restart immediately if a run started on a stale build.
2. **Existing-ticket digest:** list open product tickets via `issue-tracker` (ID, title, one-line scope) for every brief; reviewers read full bodies when titles are ambiguous.
3. **Disposable dataset:** build realistically messy scratch data (mixed casing, inconsistent spelling, empty usual fields, near-duplicates, empty/deeply nested/large folders, overflowing names) hiding the real store—never touch owner's real data (wrap default commands if they open the real store).
4. **Write sandboxes:** give each reviewer a named sandbox with enumerated write limits (reads/previews allowed anywhere). Forbid by default: other data stores, tool installs/upgrades, server-setting changes, repo edits, Git commands, service starts/stops.
5. **Scout pass:** drive the app once in a browser to map surfaces, confirm screenshots save, test [annotate.js](../assets/annotate.js), and record dev-overlay selectors to hide; partition units from this map.
6. **Helpers:** store launch scripts/helpers in `<state>/tools/` and invoke `annotate.js`/validators from `<skill>`, never session temp.
7. **Capacity:** check free memory and measure one app instance's footprint to size instances and pool.
8. **Isolated instances:** if the app stores per-user UI state (selection, filters, prefs), run one instance per concurrent reviewer/verifier (own port + state store) against one shared sandboxed backend (allow origins if checked); name isolation artifacts (e.g. loopback server label) that are not product findings.
9. **Supervised services:** start and health-check backend and instances per [services](orchestration.md#services) before launch, on resume and between waves.

## Units and briefs

- Partition all in-scope roster IDs into ~30-minute areas (every ID in ≥1 brief) plus 1–3 cross-area end-to-end journeys phrased as user goals in owner language.
- Add one `review-chrome` unit (persistent chrome: headers, nav, sidebars, toolbars, dialog frames) run per `ux-flow-implementation`'s `visual-qa.md` Chrome review: clean matrix captures reviewed blind with chrome scope, carrying **no** roster IDs, flows, ticket digest or recent changes.
- Each area brief states: kebab-case area key (finding ID prefix), roster IDs + flows (`"exercise every flow in this brief"`), enumerated write limits, overlapping existing tickets, allocated resources (URL, session, sandbox, `<local>/shots/<area>/`, `<state>/findings/<area>.json`), and recent expected product changes.
- Journeys additionally report clicks/context switches, lost state, dead ends, retyped IDs/paths, missing bulk affordances, and failure to surface problems proactively.

## Shared reviewer rules

Include with Setup product direction/owner rules, ticket digest and unit brief:

- **Role:** senior product designer and front-end engineer; hands-on, honest, concrete, thorough.
- **Observe, then ground:** exercise every brief flow live first, then trace code (`path:line`). Verify backend/API needs against API docs/catalog and set `needsBackend: true`.
- **Respect contracts:** read owning component's documented intent before calling behavior a defect; keep binding contracts or explicitly name contract changes.
- **Benchmark:** compare against named domain best-in-class tools and OS/bulk-editing conventions; aim to beat them, not match parity.
- **Good finding:** one concrete, reproducible user-framed problem (or tight single-surface cluster)—what they try, what fails, cost/frequency—with a specific suggestion (layout, interaction, defaults, copy, keyboard, empty/loading/partial/error/success states, ASCII wireframe when layout matters) and testable acceptance criteria. Include functional bugs (`category: "bug"`).
- **Volume:** ~6–12 strong findings per 30-minute unit; no padding, no skipped real problems.
- **Environment ≠ product findings:** isolation labels, outages, data churn and stale state go in `environmentIssues` (genuine in-session recovery-UX bugs are findings). Repro steps name app controls/screens, never isolated URLs/ports.
- **Browser hygiene & handoff:** own session name, wait on visible conditions (not fixed sleeps), close session on exit, never touch servers. Checkpoint after every finding ([orchestration](orchestration.md)), validate, and return `{area, findingsFile, findingCount, titles, environmentIssues}`.

## Screenshots

Use [annotate.js](../assets/annotate.js) on live web pages (top comment documents all `__uxr` helpers: `hide`, `mark`, `markAll`, `markText`, `markRect`, `note`, `clear`; boxes attach to topmost open `<dialog>` and are viewport-fixed, so scroll first and clear/re-mark after scrolling). For non-web apps or post-capture PNG annotation, load `agent-snip` and use `agent-snip screen capture` (or `gpui-screenshots` for headless GPUI) with `agent-snip image mark`; use `agent-snip image fit` on HiDPI captures before inspecting and `agent-snip image diff` for before/after pairs:

1. Evaluate `annotate.js` after every navigation/reload (`"uxr ready"`), hide scouted dev overlays with `__uxr.hide('<selector>')`.
2. Mark with problem-stating labels (not element names) and **check return values** (`mark` returns `"no match for …"`, `markText` `"no element contains …"`, `markAll` `[]` on misses).
3. Save to absolute path `<local>/shots/<area>/NN-short-slug.png` (browser tools misresolve relative paths), open to verify legibility and box placement before citing, apply the whole-frame checklist (`SKILL.md` step 4), and call `__uxr.clear()` before interacting again.
4. One focused shot per problem (before/after pairs for interactions); default 1600×1000 plus 1280×800, 900×900 and light/dark themes when layout/contrast matters; captions explain every numbered box.
5. Also capture clean, unannotated QA-matrix frames for every visited screen state (feeding **Blind review**):

   ```bash
   bun <impl-skill>/scripts/audit-screen.ts --session <session> --shots <local>/shots/<area>/matrix --state <state-slug> --phase after --ignore '<overlay selector>' > <local>/shots/<area>/matrix/<state-slug>-after-audit.json
   ```

   Audit failures are findings like any other.

## Blind review

Orchestrator runs a `blind` stage between `review` and `verify` over `<local>/shots/<area>/matrix/` per `ux-flow-implementation`'s `visual-qa.md` ("Blind review"), saving `<state>/findings/<area>.blind-manifest.json` and `<area>.blind.json`. The fresh reviewer receives only frames, audit reports and design rules—never brief, findings or unit notes (neither unit reviewer nor orchestrator may review). In triage: add missing blind findings to the area's findings file (revalidated so `verify` checks them) with `disposition: "ticket"` and the finding ID; mark `duplicate` (finding/existing ticket) or `rejected` (contradicting owner rule/contract). Never reject a rule-challenging finding by quoting that rule—record it as a finding against the rule with its proposed change (`ticket`/`duplicate`). `verify` starts only after `review-frames.ts check --triaged` prints `OK`; if no fresh reviewer can run, block at `blind`.

## Findings file

Write `<state>/findings/<area>.json` and validate with `bun <skill>/scripts/validate-handoff.ts findings <state>/findings/<area>.json --feature-pattern '<roster ID regex>'` (3-attempt cap; `validate-handoff.ts` enforces all field types, unique `<area>-` IDs, existing absolute screenshot paths, and non-finding `existingTicket` values):

```json
{
  "area": "bulk-edit",
  "coverage": [{ "flow": "Edit several reports at once", "exercised": true, "notes": "12 sandbox reports" }],
  "findings": [{
    "id": "bulk-edit-01", "title": "Apply clears the selection, so a second edit starts over",
    "featureIds": ["FEAT-41"], "category": "workflow", "severity": "P1",
    "observed": "Exact current behavior.", "impact": "Who, how often, cost.",
    "reproSteps": ["Select 12 reports", "Edit, change Owner, Apply"],
    "suggestion": "Specific improvement.", "wireframe": "Optional ASCII wireframe.",
    "acceptanceCriteria": ["After Apply the 12 reports stay selected"],
    "screenshots": [{ "path": "/abs/path/01-selection-lost.png", "caption": "1. Count resets to 0" }],
    "codeRefs": ["src/bulk/EditDialog.tsx:212"], "needsBackend": false,
    "existingTicket": null, "mergeInto": null, "confidence": "high"
  }]
}
```

- **`coverage`:** list every flow in the brief, including unexercised ones with reasons.
- **`category`:** `bug`, `workflow`, `information-architecture`, `feedback-and-state`, `discoverability`, `consistency`, `density-and-layout`, `accessibility-keyboard`, `copy`, `performance`, `safety`.
- **`severity`:** **P0** blocks core workflow, risks data loss, or breaks the flow; **P1** major friction in frequent workflow, widespread confusion, or high-risk misclick; **P2** moderate friction, inconsistency or missing affordance; **P3** polish.
- **Zero findings:** validator rejects empty `findings`, so record `"count": 0`, coverage and reason in checkpoint as done (skip `verify`/`deliver`), return `findingCount: 0`, and let **Completeness** rerun once as `<area>-2` (if still zero, mark area reviewed with no findings).

## Verification

An independent adversarial verifier runs `verify` before delivery (goal: kill weak/wrong/duplicated/inflated findings):

1. Open every screenshot to verify it clearly shows the problem with accurate annotations.
2. Reproduce every P0, P1, and non-self-evident finding from a clean state (resetting filters/selection/location if sharing an instance).
3. Verify cited code, check intra-area and existing-ticket duplicates, judge severity, and check suggestion soundness against contracts.

Write `<state>/findings/<area>.verdicts.json` and validate (`validate-handoff.ts verdicts <file>`): every finding gets one entry `{id, verdict, severity, notes}` (`confirmed`; `adjusted` + `revisedTitle`/`revisedObserved`/`revisedSuggestion`; `refuted`; `duplicate` + `duplicateOf` or `existingTicket`; optional `updatedScreenshots` saved as `<local>/shots/<area>/verify-NN-slug.png`). **Manual check:** validator does not compare ID sets against the findings file—confirm exact 1-to-1 match before returning.

**Post-filing P0 check (`verify-<ticket>`):** because P0s frequently drop a level on fresh reproduction, run one short unit per filed P0 ticket:

1. Resume from `<state>/units/verify-<ticket>.json` (stop if verdict is already recorded on ticket).
2. Inspect ticket and screenshots via `issue-tracker`; reproduce from clean state with own annotated shot in `<local>/shots/verify-<ticket>/` (stop writes at confirmation/cancel; if essential, write only in brief's named sandbox and undo afterward).
3. Check cited code, record verdict (`confirmed`/`adjusted`/`not reproduced`, exact inputs/viewport/writes, observations, corrections, recommended severity) in checkpoint, and post verdict + screenshots on ticket via `issue-tracker`.
4. Verifier changes nothing else; orchestrator applies raised severities to finding tickets and runs [Tracker restructure](proposals-and-tickets.md#tracker-restructure) for redesigns/other tickets/lower severities.

## Dedupe

- **Existing ticket:** set `existingTicket`; append new evidence, screenshots and criteria to that ticket instead of filing new.
- **Same area:** mark `duplicate` with `duplicateOf`; do not file.
- **Across areas:** merge concurrent ready findings files by root cause (not just surface). Keep the stronger survivor (never having `mergeInto` or `existingTicket`), set `mergeInto: "<survivor id>"` on merged entries, expand survivor's title/observed/criteria across surfaces, never delete findings, and revalidate edited files.
- Units filing after others also check already-filed tickets (matches are `existingTicket`, not merges). Never hold a verified area's filing to wait for cross-area dedupe.

## Filing

When tickets are in scope, `deliver` files immediately via `issue-tracker` ([delivery](orchestration.md#delivery)): one ticket per surviving finding with annotated captioned screenshots, repro steps, observed, impact, suggestion/wireframe, acceptance criteria, roster IDs, code refs, backend need and verdict.

- Apply verdicts first: skip `refuted` and intra-area `duplicate`; append `existingTicket` matches to existing ticket; substitute `adjusted` fields and `updatedScreenshots`; file unverified findings marked unverified.
- Merged findings fold into their survivor's ticket and map to its ticket ID in the checkpoint.

## Completeness

After wave 1, one browserless critic reads all coverage lists, finding titles, filed tickets, in-scope roster and recurring user jobs, returning `{gaps: [{key, brief, why}]}` (≤~5 uncovered/shallow surfaces as 30-minute briefs with write permissions, naming unreached roster IDs). Watch cross-cutting gaps: interruption/offline/batch errors (lost-response write replay), scale, bulk accessibility, derived stats/history, saved-query/rule builders. Run each gap as `review-<key>` with prior titles (new problems/materially new evidence only), and rerun every zero-finding area once as `review-<area>-2`. Done when critic returns no gaps or all gap units finish.

## Salvage

When units die before writing findings but leave screenshots or transcripts:

1. Condense transcript into `<local>/shots/<area>/transcript-digest.md` (full assistant text, clipped tool calls/results).
2. Run one short browserless/serverless agent using screenshots as primary evidence (open every image; read annotations as problem statements), searching the digest for annotation/save calls plus reading code.
3. Every finding must be visibly proven by an existing screenshot (never invent unsupported behavior); aim for 6–18 highest-value findings in ~30 minutes.
4. Record as `review` stage in `<state>/units/review-<area>.json`, then validate, verify, dedupe and deliver normally (requeue empty/unusable areas fresh).
