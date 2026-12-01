# Writing flow proposals and redesign tickets

- [Design heuristics for the proposed flow](#design-heuristics-for-the-proposed-flow)
- [The proposal](#the-proposal)
- [Acceptance criteria](#acceptance-criteria)
- [Priority](#priority)
- [Research notes for a risky flow](#research-notes-for-a-risky-flow)
- [The redesign ticket](#the-redesign-ticket)
- [Tracker restructure](#tracker-restructure)
- [Linking the ticket](#linking-the-ticket)
- [Stopgaps](#stopgaps)

Used in Phases 3, 6 and 8. Every tracker read/write goes through `issue-tracker` (`SKILL.md` "Setup"); examples use an invented reporting app.

## Design heuristics for the proposed flow

Apply to every proposed flow from its current diagram, findings and `patterns.md`:

- **Fewer steps and context switches:** count and state today's vs proposed main-path steps (`"Today: 7 steps. Proposed: 4 steps: hint, panel, rows, toast."`). Eliminate forced page hops, generic dialogs and manual refreshes.
- **Preview before write with per-item control:** read-only preview at the target becomes the plan; users include/exclude items; primary button counts its effect (`"Export 9 to Archive"`); keys that previously ran blind writes now open preview.
- **Inline progress and results:** same rows show progress then become the receipt; preserve location, scroll position and selection.
- **One obvious undo:** inline Undo for the whole operation (one undo record per write); conflicting undos show inline review instead of blind apply.
- **Keyboard paths:** every step pointer-free, keys listed inline in the step.
- **Sensible defaults:** state every default explicitly; contested/threshold defaults go to Phase 7 as `O<n>` with a recommended value.
- **Empty, partial and failure states:** define empty output, partial counts with per-item reasons, failed-item retry, and lost-response recovery via the product's own mechanism without replaying writes.
- **Beat the incumbent:** follow product direction; cite named benchmarks and what each contributes as evidence, never requirements.
- **Warn on hazards of intended behavior; never gate them:** verify component intent first; put concrete-effect warnings at choice and result while keeping the action available.
- **Respect binding contracts:** preserve confirmations, undo, ownership boundaries and write-blockers; declare required contract/backend changes explicitly under **Backend and contract changes**.
- **Cite `patterns.md`:** reference rule IDs in steps and criteria; propose reference exceptions (and log on `wireframes/index.html#conflicts`) or new rules instead of diverging.

## The proposal

`scaffold-flow.ts --key` creates `proposals/<key>.md` from [proposal.md](../assets/templates/proposal.md). Fill every `{{PLACEHOLDER}}`, delete unused optional ones, and update `last_modified` on every edit. Non-obvious rules beyond the template:

- **Header:** keep the `Status:` line verbatim (`Status: design proposal, not implemented behavior. The [shared UX pattern reference](../patterns.md) wins where this proposal disagrees with it.`). Correct `Source revision:` if you read a different commit than scaffold `HEAD`. If visuals are not generated yet, say so explicitly and link research notes when present. Include the optional product-rule paragraph when a binding contract makes behavior intended, ending with the reframed UX gap.
- **Target steps:** open each numbered step with a bold name ending in a period, naming the backend operation in backticks with effect class (`read only` or `one write` / `one undoable write`). Quote exact UI copy, state defaults, list keys inline, specify per-surface write-blocking behavior (when applicable, preserving drafts/plans), and write recovery as in-place actions (`"Retry 1 failed"`), never `"go to page X"`.
- **Branches and edge states:** cover alternate gestures/keys, write-blocking/unavailable backend, partial/lost results (no write replay), and conflicting undo.
- **What changes versus today:** `Removed`, `Merged`, `New`, `Changed`, and `Kept`. Walk the current diagram so `Kept` inventories every surviving confirmation, refusal, undo path, write-blocker and guarantee; list any dropped safeguard under `Removed` with its replacement.
- **Tickets resolved:** exact covers list copied to the redesign ticket and matching `<state>/assignments.md`. Cite findings per `SKILL.md` "ID conventions" using **strictly two categories** (no invented labels, because [Tracker restructure](#tracker-restructure) relies on them):
  - `Resolves:` grouped by priority (`P0: #n. P1: #n.`); partial covers name the slice and sibling owner (`P1: #n (export part only; the rest: \`archive\`)`).
  - `Related, not covered:` findings touched/depended on that another redesign, stopgap or claimed work resolves, naming that owner.
  Optional supplemental notes: `Removed from this journey:` and `Moves out of other flows:`.
- **Backend and contract changes:** under `**Backend**`, list bold-named changes with fields, parameters, stable error codes, cited findings, and grade (`required`, `recommended`, or `optional later`). Under `**Project contracts**`, quote current contract text, replacement and `CC-n`. Prefix undecided items with `**[discuss]:**` naming who must settle them.

## Acceptance criteria

Author only in the proposal; the redesign ticket carries the section verbatim (never hand-paraphrased). Generate with `bun <skill>/scripts/ticket-criteria.ts print <proposal>` and verify before writing any ticket body with `ticket-criteria.ts check <proposal> <ticket-body|->` (must print `OK`). Change criteria in the proposal first, then regenerate.

Each `- [ ]` criterion must be testable without asking:

- Observable present-tense behavior with concrete inputs/outputs, exact counts, and acceptance viewports from `patterns.md` section 4.
- Explicit `"never"` clause for forbidden paths (`"Pressing Enter in the query starts \`export.plan\`, never \`export.run\`."`).
- Name the asserting test layer (state machine, component, browser, end-to-end) and state red/green intent where a step is easy to drop silently.
- Quote exact copy when required.
- Include guards and recovery: a never-replay criterion for every write (using the product's recovery mechanism) and, where applicable, a write-blocking criterion (disabled reason visible without hover; plan survives).
- End with `(RULE_IDS, finding citation)`.
- Close with test-coverage bullets mapping machine, component and end-to-end tests to the journey.

## Priority

Use `P0`–`P3`. Structure `## Recommended priority` in this exact order:

1. Bold priority (`**P1.**`, or `**P1, with #418 shipped first as a P0 fix.**` with a stopgap).
2. Realistic trigger and consequence in ordinary use.
3. Recoverability (intended undoable write < silent loss).
4. Frequency relative to sibling flows.
5. **Delivery order** (parsed by `ux-flow-implementation`'s `file-slices.ts`—smallest independent high-value slice first, ordered so no intermediate release breaks an owner rule): a numbered list of items in exact form `<n>. **<Slice name> (<library or backend work>).** <what ships>. Resolves <findings>.`, followed by one paragraph starting `Seams:` naming cross-flow waits/inputs.

## Research notes for a risky flow

Write `<docs>/ux-flows/proposals/<key>-research.md` before the proposal whenever a flow can damage data or its defect status is contested. Use proposal front matter, then:

- `# <Flow title>: research`, links to proposal and `patterns.md`, scope line, and evidence line pinning every read repo's revision and defining `'Verified'` (read in code/tests) vs `'Hypothesis'` (inferred, untested; state holding condition)—tag every claim.
- Quoted owner-confirmed product rule and reframed gap (never draft a fix for intended behavior).
- **Today's flow, step by step:** UI and backend internals with `path:line` per step.
- **The contested behavior:** tagged headline claim, evidence, negative searches as evidence, numbered tagged consequences, reusable capabilities with quantitative limits, and separate documented competitor subsection (mark unverified items general knowledge).
- **What else changes:** table `Data | Today | Evidence` exposing side effects (file modes, dropped metadata, cleared flags).
- **Related tickets:** table `Ticket | Source | One line` classifying each as core, feeds this flow, dependency or adjacent, plus sibling redesign tickets.
- **Open questions:** numbered bold items with unknown, impact, closing evidence, proposed default and decision owner (carry into `O<n>` or rules).

## The redesign ticket

One per flow when tickets are in scope, filed after the proposal and both diagrams exist and the flow's docs are published (`SKILL.md` "Scope boundaries"; until filed, nav and docs-index row read `"not filed yet"` and report lists the flow):

- Link published repository locations for proposal, both diagrams and wireframe—never local preview URLs.
- Carry acceptance criteria verbatim (`ticket-criteria.ts check`) and covers matching `**Tickets resolved**` and `<state>/assignments.md`.
- Keep any attached diagram image synced to the committed spec (re-render, inspect, re-upload on spec change; Phase 8 `integrate` owns this).
- When Phase 7 decisions, owner reversals or Phase 8 edits change the proposal, regenerate criteria and covers in the same pass, drop withdrawn `CC-n` / resolved `**[discuss]:**` items, and scrub superseded wording.

## Tracker restructure

Apply via `issue-tracker` whenever tickets are in scope without asking (derived reversible bookkeeping; skip only if project instructions forbid it) and report all changes:

- Block every open finding under `Resolves:` by its redesign ticket(s) (partial covers blocked by each resolving redesign). Never block `Related, not covered:` findings from the listing redesign.
- Leave findings claimed by another worker out of the restructure (`Related, not covered:`, no blocker added, no priority inherited; check claims via `issue-tracker`, reassign if released later).
- Block non-foundation redesigns by the foundation redesigns they actually build on (e.g. selection, background work/activity, undo/history, or unified command declarations). Between foundations, add a blocker only if one cannot start any slice without the other; for bidirectional seam coupling, add no ticket-level blocker and record each seam/waiting slice in both proposals.
- Set each redesign's priority to match the highest verified priority among open findings under `Resolves:` (recompute up or down whenever covered finding priorities change, updating the proposal's priority line in the same pass). Never alter a finding's priority here (raised severities follow [verification](review.md#verification)).
- Uncovered findings keep their priority and stay claimable.

## Linking the ticket

Record all four links in the flow checkpoint once the redesign ticket exists (flow is done only when all four are recorded):

| Link | File |
| --- | --- |
| Wireframe nav | `<docs>/ux-flows/wireframes/<key>.html` |
| Wireframe index card | `<docs>/ux-flows/wireframes/index.html` |
| Proposal metadata line | `<docs>/ux-flows/proposals/<key>.md` |
| Docs index row | `<docs>/index.md` |

`scaffold-flow.ts --ticket-url` fills nav, card and row (proposal still needs its label turned into a link by hand); for post-scaffold filings update all four by hand. In a public project, commit no ticket links: nav span and proposal line read `"Redesign ticket: tracked privately"`, card omits ticket link, and docs-index row reads `"tracked privately"` (`nav-ticket` lint warning remains expected).

## Stopgaps

- File standalone stopgaps only for bugs damaging data right now; confirm it is a defect under product rules first (never gate intended behavior).
- Match the redesign's specified behavior so the redesign builds on it.
- List the stopgap ticket under the redesign's `Related, not covered:` (never `Resolves:`, so the redesign does not block it) and name it in the priority line (`P1, with #418 shipped first as a P0 fix`).
