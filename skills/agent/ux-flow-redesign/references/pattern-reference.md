# Building the shared UX pattern reference

- [When](#when)
- [Shared context block](#shared-context-block)
- [Audits](#audits)
- [Synthesis](#synthesis)
- [Critique](#critique)
- [Revision](#revision)
- [Fact-checking a high-severity claim](#fact-checking-a-high-severity-claim)
- [Product decisions](#product-decisions)
- [Owner review](#owner-review)
- [Publishing the visual page](#publishing-the-visual-page)

## When

Phase 5 builds `patterns.md` and `wireframes/patterns.html`; Phase 7 settles product decisions and records owner reviews.

- **Normal order (before parallel design):** reads current app, Phase 2 findings, Phase 4 current diagrams and any existing proposals; Phase 6 starts after Phase 5 passes, and Phase 8 conforms flows to owner verdicts.
- **Reconciliation pass (flows already designed independently):** audits read every proposal and wireframe seeded by `wireframes/index.html#conflicts`. Freeze existing per-flow artifacts (proposals, wireframes, redesign tickets) until Phase 7 finishes; Phase 8 conforms them in one pass. A flow found missing gets research notes and a written proposal first; draw its diagrams and wireframe after the reference exists (unless provisional mode was chosen), then conform it.

Audits, critiques and fact-checks run in parallel; synthesis and revision belong to one author ([orchestration](orchestration.md)).

## Shared context block

Prepend the run's shared context ([the unit prompt](orchestration.md#the-unit-prompt)) to every audit, author, critic and skeptic brief, adding:

- The problem: N flows about to be designed in parallel without a shared reference, or N independently designed flows disagreeing across patterns.
- Inputs: flow table, findings, current diagrams, proposals, wireframes, code dirs, backend API docs/implementation, component-library capability index, noting any irregularity (e.g. flow without wireframe).
- Seeds: `wireframes/index.html#conflicts`, marked `"seeds, not the full list"`.
- For critics, skeptics and later agents: `patterns.md` path/revision and `<state>/patterns/`.

## Audits

Run one unit per single-lowercase-word dimension (validator requires `<dimension>-NN` IDs). Defaults for a data-management tool (drop inapplicable ones and note why in the status line's inputs; add project-specific dimensions when 2+ flows share another concern such as write-blocking or a persistent cross-view pane):

- **`selection`:** click, double-click, Enter, rename key; row cursor/focus; range/toggle selection; filtered-out rows kept/excluded from commands; selection survival across views/reloads; selection summary location; every action entry point (right-click, row `⋯`, toolbar, footer, `Shift+F10`/context-menu key, selection bar); menu structure/headings; enabled/disabled/hidden rules and disabled-reason display; drag targets and move-vs-copy modifier.
- **`review`:** dry runs and plan tokens; review surface (dialog step, side sheet, docked panel, full page); per-item/per-field opt-out; apply button name; consent and what counts as destructive; write-blockers and recheck; stale plans; lost responses and never replaying a write; drafts preserved on failure.
- **`feedback`:** in-place progress (row, panel, toast); toast limits; outcome sentences; partial results and per-item failure details; jobs page and activity menu; undo entry points (toast, `Mod+Z`, jobs, history, per-item); clean undo vs conflict review; history rows; backups/checkpoints.
- **`surfaces`:** popover, menu, docked panel, side sheet, modal dialog, full page, toast selection; panel side/width and coexistence with table/persistent context; tool page layout (input, plan, run, receipt); command palette; nav placement; results/receipts; write-blocking/failure banners; component-library primitives and project dialog contracts.
- **`keyboard`:** every shortcut across flows, scope (`global`, `table`, `panel`, `sheet`, `dialog`, `editor`, `mode`), collisions, existing shortcuts, single-source command definitions, suspension in text entry/menus/dialogs, where active keys and refused-key explanations display (prefer one app-wide bar over per-page key lines).
- **`language`:** starts from `<state>/flows.md` Vocabulary table; operation names across flows, count formats in buttons/notifications, destination defaults, nouns, status chips/verdicts, empty/loading/error states, project error-message rules.

Each audit reads every flow's inputs and current app code for its dimension; includes every multi-flow decision (`conflict: false` when all stating flows agree); records `currentApp` with `path:line`, each stated `position` with `flows` and citations, `silentFlows`, optional `benchmarks`/`notes`, and `coverageGaps`.

Write `<state>/patterns/audit-<dimension>.json` matching:

```json
{
  "dimension": "review",
  "decisions": [{
    "id": "review-01", "topic": "Dry-run gate", "question": "Which writes require a reviewed plan?",
    "conflict": true,
    "currentApp": { "behavior": "Bulk moves apply a server plan; renames write directly.", "evidence": ["src/review/applyPlan.ts:66"] },
    "positions": [{ "flows": ["bulk-move"], "position": "Only a reviewed plan applies.", "evidence": "proposals/bulk-move.md: Target steps 3" }],
    "silentFlows": ["share-folder"], "benchmarks": "Optional.", "notes": ""
  }],
  "coverageGaps": ["No flow says what happens to an open review on workspace switch."]
}
```

Validate with `bun <skill>/scripts/validate-handoff.ts audit <state>/patterns/audit-<dimension>.json` (3-attempt cap, [Scripts](../SKILL.md#scripts)). If an audit fails and cannot be rerun, the author reads those flows directly and notes the gap in the status line's inputs.

## Synthesis

One author writes `<docs>/ux-flows/patterns.md` from [patterns.md](../assets/templates/patterns.md) (scaffolded by `scaffold-flow.ts --init`), section by section, filling all `{{…}}` placeholders (`5.1` waits for Phase 7; `6` stays `"None yet."` until Revision). Keep the template's status line, ground rules, section 2 labelled paragraphs (`Rules`, `Rationale`, `Use it for / Do not use it for`, `States`, `Keys`, `Accessibility`, `Backend contract`, `Component primitive / library work`, `Contract change`, omitting only genuinely inapplicable labels), prefixes (`SEL`, `BAR`, `MENU`, `SURF`, `REV`, `HOLD`, `FB`, `FAIL`, `UNDO`, `ACT`, `KEY`, `WORD`, `STATE`), and `MENU-2`. Non-obvious rules:

- **Stable section numbering:** keep `2.1`–`2.14` fixed (other files cite by number). Mark unneeded sections `"Not applicable: <reason>"`; put project-specific concerns in the closest section, or append a whole new prefix group at `2.15+` stating why it follows `2.14`—never renumber.
- **Status line & revision log:** newest revision first (one sentence naming its section), `Inputs:` with versions and noting unkept working files (e.g. audits survived in section 3); update `last_modified` on every revision.
- **Testable rules & unambiguous examples:** state observable behavior with explicit inputs on examples (e.g. `"12 selected, 3 filtered out → header reads '9 reports · 3 hidden, not included'"`). When reviewers read an example two ways, settle it in the next revision, log it and conform all flows—never settle in one flow.
- **Surface decision rule (2.4):** open with an ordered checklist (first match wins); adapt wording while keeping this order:
  1. Small choice or value edit anchored to one control, dismissed by clicking away → **Popover**.
  2. List of commands for a target → **Menu**.
  3. Must answer before anything else (unreviewed destructive confirm, blocking next-step choice) → **Modal dialog**.
  4. Stays open beside main view while continuing work → **Docked panel**.
  5. Focused single-target task needing more room while page stays visible → **Side sheet**.
  6. Own input/plan/run/receipt or own URL → **Full page**.
  7. Report of something already finished → **Toast**.
- **Keyboard map (2.11):** define scope rules (`KEY-1`, including suspension in text entry/menus/dialogs; single-character keys scoped per WCAG 2.1.4), full table (`Key | Scope | Action | Owning flow`, `Mod` = ⌘/Ctrl), and `"Collisions resolved by this table:"` paragraph.
- **Glossary & copy (2.12):** `WORD-1` table (`Use | Meaning | Never`), button label pattern (`<Verb> <count> <unit> [to <destination>]`), outcome sentence pattern (verb first, past tense, targets by title not ID).
- **Contract changes (2.14):** quote current contract text (never line numbers); variants include `"becomes"`, `"is kept and extended with"`, `"is clarified:"`, `"gains"`, or roster-only. Withdrawn changes keep their number (`"withdrawn in revision <n>"`, stating what stays). Each lands in project instructions with its implementing code.
- **Decision log (3):** one entry per audit decision with conflicts or silent flows (list fully-agreed IDs in the intro and fold into section 2). Derived decisions may use compact form (`- **feedback-21 · Clean undo.** Decision: \`UNDO-1\` (see \`review-12\`). Same changes.`). Later revisions mark `Decision (revision N[, product owner]): …` preserving prior reasoning in `Reason:`. Never drop `Silent, must adopt:`.
- **Per-flow conformance & reconciliation ledger (4):** list universal checks once in the intro (cite rule IDs, `Mod`, write-blocking states, acceptance viewports). Annotate partial flows (`(no wireframe yet)`, `(ticket only)`); before proposals exist, `P:` states what the proposal must specify. After each Phase 8 integration, end each flow entry with `- Reconciled in run <run> (\`<landed commit>\`): <open review issues with locations, or "nothing open">.` (replacing that run's prior line on reruns) and keep residual issues here only. End with `### Work no flow owns` for unowned cross-cutting surfaces.

## Critique

Run three read-only critics in parallel on the first complete draft (each spot-checks claims against proposals, audits and code, reporting concrete evidenced issues with specific fixes):

- **Domain power user** (domain prefix e.g. `USR`): speed and safety under real workload/time pressure vs named best-in-class tools; friction, mode confusion, lost context, interruptions.
- **Accessibility and keyboard (`A11Y`):** focus order/return, screen-reader semantics, keyboard collisions/suspension, pointer-free completion of every flow.
- **Feasibility and contracts (`ENG`):** fit with architecture contracts (state, fetching, component library, confirmations, error rules, never-replay, backend ownership) and actual backend API; missing 2.14 contract changes and unnamed backend work.

Write `<state>/patterns/critique-<lens>.json` (`{ "lens": "<lens>", "issues": [{ "severity": "blocker|major|minor", "section", "problem", "evidence", "fix" }] }`; empty `issues` is valid) and validate with `validate-handoff.ts critique <file>`.

## Revision

The same author revises:

1. Judge each critique issue against cited evidence; apply valid fixes and update keyboard map, decision log and per-flow conformance together.
2. Replace section 6's `"None yet."` with per-lens lists numbered `<LENS>-n` in critique-file order, marking `(blocker)` on blockers only (format in template; removals and `"Applied with the critique's alternative fix"` are valid).
3. Reject only with concrete evidence (code path, current app behavior, or conflicting `<LENS>-n` ID)—never taste. If a critique issue settles an open `O<n>`, mark it settled citing the rules.
4. Bump revision in the status line (citing section 6) and update `last_modified`.

## Fact-checking a high-severity claim

Run alongside Phase 5 (finishing before owner review) for any claim driving a P0 ticket, stopgap, or action-blocking rule:

1. Write the claim once (mechanism, `path:line`, stated consequence) and pass it verbatim to 2+ read-only skeptics from distinct angles (e.g. one reading cited code/callers for contradicting checks; another reading unit/integration tests for refuting paths).
2. Brief each to try to refute: return `{"refuted": boolean, "confidence": "low|medium|high", "evidence": "...", "corrections": "..."}`, listing any inaccuracies in `corrections` even when the core claim stands.
3. Apply corrections to the claim and every artifact repeating it.
4. Interpret the confirmed mechanism against the owning component's stated intent and owner rules. If intended, reframe as a UX warning at choice/result (never an action-blocking gate), withdraw defect-framed stopgaps, add the rule to project instructions and shared context, and scrub leftover defect wording (`"P0"`, `"defect"`, gate name) across every artifact.

## Product decisions

Phase 7 settles everything evidence can settle and leaves only product calls for the owner. Check owning-component intent before calling behavior a defect; answer behavior questions with a code-cited decision table (ask an ID'd question with recommendation if code conflicts with an owner rule). Settle internal/technical calls (error handling, retries, backend contracts, server payloads) yourself in the decision log. Record remaining product calls as `O<n>` in section 5 without renumbering (keep settled outcomes; note rule-settled entries in the intro). Include `Decided:`, measured margins/pitfalls, `Consequence:`, `Backend work:` + interim behavior, and `Blocked:` where applicable.

For threshold or quantity defaults (including owner-delegated defaults):

1. Build a **calibration ladder**: representative real inputs across the real range, measured with one stated method and parameters.
2. Pick a value with stated margins on both sides (failing every step below acceptable, passing every step at/above it) and show why the nearest alternative fails.
3. Note pitfalls (e.g. derived inputs keeping source properties).
4. **Check the instrument:** if the tool cannot produce real values (returns identical readings across steps), no threshold works—record the blocker in the decision, file an instrument ticket (`SKILL.md` "Setup") when tickets are in scope, and explicitly correct prior claims relying on it.
5. Couple releases so no intermediate release breaks an owner rule: ship the rule change matching current readings first, then the instrument fix, then the dependent requirement.

## Owner review

Present only day-to-day product-feel decisions in a compact one-line-answerable table with addressable IDs and a separate `Rules` column (`| ID | Today | Proposed | Rules |`).

Add section `5.1 Product owner review of revision <n>` (5.2, …) with one bullet per listed ID and plain-language meaning (`"awaiting owner"` until answered). Echo your reading of terse answers back to the owner to catch misreadings, then record each verdict (`approved`, `reversed` with replacement and withdrawn `CC-n`, `needs clarification`, or newly added rule).

Phase 7 closes only when every reviewed decision is settled and recorded with the revision bumped; Phase 8 waits until then (report pending IDs as blocker and continue independent work).

- **Unclear verdicts:** re-ask with a concrete scenario contrasting today vs proposal/variants, start/stop conditions, precedent products, cost (e.g. retired roster feature) and dependent flows.
- **Own calls:** list minor decisions you made while applying verdicts as owner-overridable items.
- **Reversals:** propagate to every artifact: update decision log as `Decision (revision N, product owner): …` keeping superseded reasoning in `Reason:`, mark dependent `CC-n` withdrawn without renumbering, update conformance lines, proposals, wireframes, index cards, `patterns.html` tables and tickets, then grep all artifacts for superseded wording.
- **Pattern feedback:** generalize any single-spot owner pattern critique into a rule with named exceptions, rule interactions and scope, then fix every violating mockup.

Bump revision, update `last_modified` and republish `patterns.html`.

## Publishing the visual page

Update `<docs>/ux-flows/wireframes/patterns.html` (markup in [design language](design-language.md#the-pattern-page)) in the same pass as every `patterns.md` revision:

- Replace template example rules with the reference's own IDs and text; include one section per applicable section 2 pattern, all `O<n>` entries (decided/recommended), the condensed revision number, and all rows of 2.11, decision log and 2.14 (marking withdrawn `CC-n`).
- Keep every mockup in sync with rule text (items listed appear; forbidden elements never appear).
- Lint the whole wireframes folder ([checking a page](design-language.md#checking-a-page)) and visually check at wide and narrow viewports (e.g. 1440×900, 800×900) in an isolated browser session, fixing sticky-band heading overlap or drifted mockups before closing the session.
