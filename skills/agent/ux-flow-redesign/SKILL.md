---
name: ux-flow-redesign
description: Use when reviewing an application's user experience across many features or flows, filing UX findings with annotated screenshots, redesigning whole user flows instead of patching individual issues, or producing current and proposed flow diagrams, written flow proposals, low-fidelity HTML wireframes, redesign tickets, or a shared UX pattern reference that keeps flow designs consistent.
author: alexgorbatchev
metadata:
  created_on: 2026-11-15 07:14
  last_modified: 2026-12-03 16:02
  status: current
---

## Execute the task

1. Identify the phases and flows in scope. A full effort runs Phases 1–9 in order; implementing filed redesigns follows **Handoff**. Narrower requests run only the requested phases for the named flows plus any missing prerequisites. Inspect and reuse valid existing artifacts; never redo a delivered unit.
2. When a missing prerequisite would expand scope substantially, offer ID'd options: run prerequisites for named flows only, use provisional mode, or run the full effort. Continue work that needs no decision. **Provisional mode:** draw the proposal and wireframe from existing evidence (code, open tickets, owner notes) without a live review or pattern reference; mark each `"Provisional: drawn from existing evidence, without a live review or the pattern reference"`; current flow may be a step table in `<key>-current.html` ([diagrams](references/diagrams.md#without-archify)) citing evidence instead of findings; file nothing; skip the Phase 4 citation rule; Phase 8 conforms them once a reference exists.
3. Establish inputs under **Setup**.
4. Read [orchestration](references/orchestration.md) before the first unit of any phase (parallel or sequential) and [publishing](references/publishing.md) before the first docs write, commit or publication. Before capturing or reviewing the first app screenshot in any phase, load `ux-flow-implementation` and read its `references/visual-qa.md`: every frame gets the whole-frame checklist, and Phase 2 runs its blind and chrome reviews ([review](references/review.md#blind-review)).
5. Run phases in order. Gates apply per unit: a failed or blocked unit blocks only dependents; record its blocker and unblock condition in its checkpoint, continue independent units, and report it (the effort is incomplete while any unit is blocked).
6. Deliver under **Report to the owner**.

Scope boundaries:

- Design and specify only; implement no redesign ticket (see **Handoff**).
- Review-only requests produce findings and tickets, not redesigns. Design-only requests file no tickets unless asked ("tickets in scope" means this rule allows them).
- Product calls that evidence cannot settle go to the owner as Phase 7 decisions, never resolved silently.
- Commit and push design artifacts only through the project's Git workflow and authorization. Units never commit; the orchestrator publishes files serially, except Phase 8's delivery stage (commits only its flow's files on the run branch, never pushes). The orchestrator commits `<state>` with every publish and at every phase gate (uncommitted in public projects, see **Setup**). Publish a flow's docs before filing a ticket linking them; if publishing is unauthorized, write `"not published yet"` in place of repository links and list those tickets in the report.

## Setup

Write these into `<state>/setup.md` before Phase 1 (ask only when a missing value materially changes the result; otherwise record the default):

- **Product direction and owner rules.** Read project instructions for direction, binding contracts and stated intent. Give them to every review and design agent. Record owner corrections made during the run—and repeated agent misunderstandings—as rules in project instructions and later agents' shared context.
- **Feature roster.** Project feature list with stable IDs; without one, Phase 1 builds `<docs>/ux-flows/inventory.md` with IDs.
- **Tickets.** Load and follow `issue-tracker` before any ticket read or write. If unavailable, suspend only ticket work, keep findings and proposals (citing finding IDs), and report what is needed. File only:
  - one finding ticket per surviving Phase 2 finding with annotated screenshots and repro steps ([filing](references/review.md#filing));
  - a Phase 3 stopgap ticket only for a bug damaging data now ([stopgaps](references/proposals-and-tickets.md#stopgaps));
  - one Phase 6 redesign ticket per flow citing rule IDs and covered findings ([the redesign ticket](references/proposals-and-tickets.md#the-redesign-ticket));
  - a Phase 7 instrument ticket when a measurement exposes a broken measuring tool, carrying the calibration ladder ([product decisions](references/pattern-reference.md#product-decisions)).

  Once redesign tickets exist, apply the [tracker restructure](references/proposals-and-tickets.md#tracker-restructure).
- **Docs site.** Served docs directory, server method, and [owner preview](references/publishing.md#owner-preview) URL set up before the first page goes to the owner.
- **Diagram tool.** Archify via the Archify skill by default; see [diagrams](references/diagrams.md#without-archify) for alternatives.
- **Evidence environment.** Current clean build, messy disposable test data, platform screenshot tooling, and one isolated app instance per concurrent reviewer.
- **Capacity.** Parallel-agent availability and how many app instances the machine can run.
- **State directory (`<state>`).** Committed run records at `<app-root>/.ux-flow-redesign/` (`<app-root>` is the app dir in a monorepo, else repo root). Create it in the run's worktree, record its repo-relative path at the top of `<state>/setup.md` and in the task record, and pass its absolute worktree path to units. Exclude it from project formatters, linters, type checks and source inventories as generated files. Keep credentials out, and private hostnames unless project instructions allow them. In a public project (where commits must not carry tracker identity), keep `<state>` at `<local>/state/` instead and tell the owner it is not in Git.
- **Local directory (`<local>`).** Machine-local bulky/regenerable files at `${XDG_DATA_HOME:-$HOME/.local/share}/ux-flow-redesign/<project>/` (stable kebab-case key for repo + scope), never committed. Resolve to an absolute path once, record in `<state>/setup.md`, and pass to every unit. Never use session temp or auto-cleaned scratch for `<state>` or `<local>`.
- **Resuming an older layout.** When all files live in a per-user directory or `.state/ux-flows/`, wait until no unit runs, move records to `<state>` and machine-local files to `<local>`, leave symlinks at moved paths so recorded absolute paths still resolve, apply exclusions, and commit `<state>`.

## Artifact layout and naming

Use one stable kebab-case flow key per flow. `<docs>` is the served docs directory.

| Artifact | Path |
| --- | --- |
| Current-flow diagram spec and render | `<docs>/ux-flows/<key>-current.json` and `.html` |
| Proposed-flow diagram spec and render | `<docs>/ux-flows/<key>-proposed.json` and `.html` |
| Written proposal | `<docs>/ux-flows/proposals/<key>.md` |
| Research notes for a risky flow | `<docs>/ux-flows/proposals/<key>-research.md` |
| Wireframe page / shared stylesheet / index | `<docs>/ux-flows/wireframes/<key>.html`, `wireframe.css`, `index.html` |
| Pattern reference (full text / visual) | `<docs>/ux-flows/patterns.md`, `<docs>/ux-flows/wireframes/patterns.html` |
| Built inventory (when no roster exists) | `<docs>/ux-flows/inventory.md` |
| Docs index section | `"UX flows"` section of `<docs>/index.md` |
| Setup, flow table & vocabulary, finding assignments, Phase 9 verification | `<state>/setup.md`, `flows.md`, `assignments.md`, `verification.md` |
| Unit checkpoints, drafts, findings, audits, critiques | `<state>/units/<unit-key>.json`, `<state>/units/<unit-key>/`, `<state>/findings/`, `<state>/patterns/` |
| Screenshots & machine-local working files | `<local>/shots/<unit-key>/`, `<local>/` (never committed) |

Add `<docs>/ux-flows/*.delivery.json` to the project's ignore rules (Archify delivery receipts contain absolute local paths).

## ID conventions

| ID | Form | Assigned in |
| --- | --- | --- |
| Feature | roster's own IDs | project roster or Phase 1 inventory |
| Finding | `<area>-NN` | Phase 2; mapped to ticket ID in checkpoint's `tickets` map once filed |
| Flow key | kebab-case | Phase 1 |
| Unit key | `review-<area>` (`review-chrome` for chrome), `verify-<ticket>`, `flow-<key>`, `audit-<dimension>`, `critique-<lens>`, `reference`, `reconcile-<key>`, `integrate`, `critic` | unit start (skip list holds keys whose last stage is done) |
| Pattern rule | `<PREFIX>-n` (inserted: letter suffix `REV-1a`; withdrawn keeps number) | pattern reference section 2 |
| Audit decision | `<dimension>-NN` (e.g. `selection-01`) | Phase 5 audits / decision log |
| Contract change | `CC-n` | pattern reference section 2.14 |
| Product decision | `O1`, `O2`, … | pattern reference section 5 |
| Critique note | `<LENS>-n` (e.g. `A11Y-4`, `ENG-2`, domain-user prefix) | pattern reference section 6 |
| Owner question/action | addressable IDs per owner instructions (default `q1`, `a1`, nested `q1a1`) | owner reports |
| Wireframe callout | `1`, `2`, … per step | wireframe captions |

Proposals, wireframes, tickets and tests cite rule IDs. Never renumber or reuse an ID.

**Citing a finding.** Wherever an artifact cites a finding (diagram tags/cards, `Fixes`, **Tickets resolved**, acceptance criteria, covers), use its ticket label from the checkpoint's `tickets` map once filed, and its finding ID while unfiled. In a public project (tracker identity kept out of commits), committed artifacts always cite finding IDs and name redesigns by flow key; no ticket number or tracker URL is committed.

## Phases

### Phase 1: Inventory flows and check coverage

- **Inputs:** feature roster, app routes/menus/commands, owner vocabulary.
- **Do:** List every in-scope journey (per tool/task, cross-cutting flows such as selection/jobs/undo/commands, and end-to-end journeys crossing tools). Map each in-scope roster feature to exactly one owning flow. Search source and UI labels for every owner term and its synonyms. Rank flows by risk to owner data and work.
- **Output:** `<state>/flows.md` with rows `{key, title, roster IDs, scope sentence (entry, steps, end states), evidence areas, group, risk}` (`group` becomes the docs-index heading) plus a **Vocabulary** table (`| Owner term | UI labels | Code identifiers |`) read by Phase 5's `language` audit.
- **Gate:** every in-scope roster feature maps to one flow or is listed out of scope with a reason; shared capabilities have one owning flow that others hand off to.

### Phase 2: Review the real app and file findings

Read [review](references/review.md) before starting.

- **Inputs:** flow table, evidence environment, open-ticket digest.
- **Do:** Run `review-<area>` units (roster slices + end-to-end journeys) exercising every flow in the live app on disposable data, capturing annotated screenshots (`assets/annotate.js`), grounding causes in code, capturing and auditing every visited screen across the QA matrix, validating findings (`validate-handoff.ts findings`), running a fresh blind review + triage over matrix frames, verifying independently (reproducing every P0/P1), and filing verified findings immediately when tickets are in scope. Also run `review-chrome` (persistent chrome, no flow context) and a completeness pass that spawns gap units.
- **Output:** validated findings, blind reviews, verdicts, filed finding tickets (when in scope), coverage lists.
- **Gate (per unit):** validated findings, blind review passing `review-frames.ts check --triaged`, verdicts, and ticket IDs in checkpoint when in scope. **Phase gate:** completeness pass finds no gaps, or all gap units pass.

### Phase 3: Decide what to redesign

Read [proposals and tickets](references/proposals-and-tickets.md) (`Priority`, `Stopgaps`, `Tracker restructure`) before deciding.

- **Inputs:** flow table, findings and verdicts.
- **Do:** Group findings by flow; plan one redesign ticket per reworked flow so covered findings become acceptance evidence rather than patches. Name foundation redesigns (cross-cutting flows others build on). Allow standalone stopgaps only for bugs damaging data now, matching the redesign's behavior. Apply [tracker restructure](references/proposals-and-tickets.md#tracker-restructure) once redesign tickets exist.
- **Output:** `<state>/assignments.md` mapping every finding to one redesign, a stopgap, another worker's claim, or `"patch, no redesign"`.
- **Gate:** no finding orphaned or assigned to two redesigns; partial covers name each ticket's slice.

### Phase 4: Diagram today's flows from code

Read [diagrams](references/diagrams.md) and load the Archify skill before writing a spec.

- **Inputs:** flow table, findings/tickets, code at a pinned revision.
- **Do:** Trace each flow in committed code (entry points, surfaces, confirmations, jobs, results, recovery, undo, dead ends) and draw `<key>-current.json` from `assets/templates/current-flow.workflow.json`. Mark each evidenced pain point with its finding and cite source ranges for primary steps.
- **Output:** `<key>-current.json` and `.html`.
- **Gate (per flow):** no `{{` left; diagram validation and render pass with repository evidence; every pain point cites its finding.

### Phase 5: Build the shared pattern reference before parallel design

Read [pattern reference](references/pattern-reference.md) before starting, and [design language](references/design-language.md) before drawing `wireframes/patterns.html`.

- **Inputs:** current app, findings, existing proposals/wireframes, project contracts and component library.
- **Do:** Before parallel flow design, run per-dimension audits over the app, findings and any existing proposals; have one author synthesize `patterns.md` covering all applicable cross-cutting patterns; critique through domain-user, accessibility and backend-contract lenses; revise and log every critique note; publish `patterns.md` and `wireframes/patterns.html`.
- **Output:** `patterns.md` (rule IDs, decision log, per-flow conformance, contract changes, product decisions, review notes) and `wireframes/patterns.html`.
- **Gate:** every audit decision with conflicts or silent flows has a log entry; every critique issue is applied or rejected with evidence; `patterns.html` lints clean.

### Phase 6: Design each flow

Read [proposals and tickets](references/proposals-and-tickets.md) and [design language](references/design-language.md) before the first flow.

- **Inputs:** flow's current diagram, findings and assignments, pattern reference.
- **Do:** Draw one exemplar flow first, verify it rule-by-rule against the reference, then run remaining flows in parallel. Per flow: draw `<key>-proposed.json`/render, write `proposals/<key>.md`, draw `wireframes/<key>.html`, record cross-flow disagreements on `wireframes/index.html#conflicts`, publish docs serially through the orchestrator, then (when tickets are in scope) file the [redesign ticket](references/proposals-and-tickets.md#the-redesign-ticket) and [link it](references/proposals-and-tickets.md#linking-the-ticket). Cite rule IDs; propose exceptions in the reference rather than inventing divergent patterns.
- **Output:** `<key>-proposed.json`/`.html`, `proposals/<key>.md`, `wireframes/<key>.html`, filed redesign ticket and 4 backlinks (when in scope).
- **Gate (per flow):** no `{{` left; proposed diagram validates and renders (or exception recorded); folder lint (`lint-wireframes.ts --site-root <docs> <docs>/ux-flows/wireframes`) reports no errors for the page; proposal cites rule IDs and its **Tickets resolved** matches `assignments.md`. When tickets are in scope: `ticket-criteria.ts check` and `fixes` pass, covers match proposal and `assignments.md`, and ticket ID + all four links are recorded in the checkpoint (otherwise nav reads `"not filed yet"` and report lists the flow).

### Phase 7: Settle product decisions with evidence and the owner

Read [pattern reference](references/pattern-reference.md) (`Fact-checking`, `Product decisions`, `Owner review`) before starting.

- **Inputs:** reference's open calls, conflicts list, owner rules.
- **Do:** Settle what evidence settles: read owning-component intent before calling behavior a defect, and measure threshold defaults on a calibration ladder (filing an instrument ticket if the tool cannot measure real values). Record remaining product calls as `O<n>` with recommended defaults, and present a short ID-addressable table of day-to-day product decisions to the owner. Ask unclear answers back with today vs proposed and cost.
- **Output:** decided `O<n>` entries with evidence; `"Product owner review"` subsection recording each verdict (approved, reversed with replacement and withdrawn `CC-n`, needs clarification, or new rule); bumped revision.
- **Gate:** every reviewed decision is settled and recorded before Phase 8 starts; while pending, report pending IDs as the blocker and continue independent work.

### Phase 8: Reconcile everything with the reference

Read [orchestration](references/orchestration.md#d-reconcile) (Shape D), [pattern reference](references/pattern-reference.md#synthesis) (per-flow conformance, owner review), [design language](references/design-language.md), [diagrams](references/diagrams.md) and [proposals and tickets](references/proposals-and-tickets.md) before conforming a flow.

- **Inputs:** reference revision at run start and its per-flow conformance lists, every flow artifact, owner answers.
- **Do:** Run Shape D: per-flow `reconcile-<key>` units (reconcile proposal, wireframe and validated-only proposed spec with before/after screenshots; two parallel adversarial reviewers; up to two fix rounds; deliver by retaking after screenshots, committing only the flow's files on the run branch without pushing, regenerating ticket criteria/covers/restructure), followed by serial `integrate` (rebase, re-check flows affected by reference drift, regenerate changed diagrams once, replace ticket diagram images recording spec blobs, update shared indexes and reconciliation ledger, verify, land and delete the run branch) and `critic`. Carry every owner reversal to every affected artifact and search all artifacts for superseded wording.
- **Output:** conformed artifacts, `wireframes/index.html#conflicts` replaced with the decision-log pointer once empty, reconciliation ledger lines in `patterns.md` section 4.
- **Gate:** `critic` reports every flow complete; every conformance item is done or recorded as an exception; unresolved issues appear on tickets, ledger and report; every regenerated ticket diagram image matches its landed spec blob.

### Phase 9: Publish and verify

[Publishing](references/publishing.md) owns the commands and checks below.

- **Inputs:** every artifact, served docs site.
- **Do:** Link everything from `<docs>/index.md`, serve docs, update [owner preview](references/publishing.md#owner-preview), run docs-site tests, `lint-wireframes.ts` and `crawl-site.ts`, capture before/after screenshots for visual changes, and verify no index row reads `"not filed yet"` for a flow with a recorded ticket ID.
- **Output:** served site with every page linked and reachable, plus `<state>/verification.md` (check summaries, privacy-scan review, inspected screenshots).
- **Gate:** linter error-free; crawl clean (no broken links, missing fragments or unlinked files); docs-site tests or direct checks pass (including 200 `text/css` for `wireframe.css`); privacy scan has no unreviewed hits; no delivery receipt tracked; screenshots inspected; owner preview current (or blocker named). Any run that wrote docs pages, review-only runs included, runs the crawl before reporting.

## Handoff

When the owner authorizes implementing the redesigns, load `ux-flow-implementation`. It consumes `<state>`, landed proposals with numbered delivery slices ([priority](references/proposals-and-tickets.md#priority)), wireframes, `patterns.md` and the redesign tickets.

## Scripts

Run from the project root as `bun <skill>/scripts/<name>.ts` (run with `--help` for flags); pass project paths relative to project root or absolute.

| Script | Use & non-obvious contracts |
| --- | --- |
| `scaffold-flow.ts` | `--init` scaffolds shared stylesheet, wireframe index, pattern reference and docs-index section; `--key` scaffolds one flow's wireframe, proposal and diagram specs and links them into indexes. Never overwrites; prints remaining `todo` placeholders (fill all). `--ticket-url` requires `http(s)://` (without it nav reads `"not filed yet"`); pass neither ticket flag in a public project |
| `lint-wireframes.ts` | Lint wireframes against [design language](references/design-language.md#checking-a-page); always pass `--site-root <docs>` and the whole wireframes folder. Exits 1 on errors |
| `crawl-site.ts` | Crawl served docs for broken links, missing `#fragments` and (`--root-dir`) unlinked `.html`/`.md` files; exits 1 on issues. Run with `bun --use-system-ca` for locally trusted certificates |
| `ticket-criteria.ts` | `print` outputs a proposal's acceptance criteria; `check` verifies a ticket body (file or `-` stdin) carries them verbatim and in order ([acceptance criteria](references/proposals-and-tickets.md#acceptance-criteria)); `fixes` verifies wireframe `Fixes` lines match `Resolves:` ([steps and callouts](references/design-language.md#steps-and-callouts)). Exits 1 on any mismatch |
| `validate-handoff.ts` | Validate `findings`, `verdicts`, `audit` or `critique` JSON (exits 1 on errors). Fix and rerun at most 3 times; if an environment issue prevents passing, return validator output as `environmentIssues` and mark the unit failed for re-queue |

## Adapting

- **No Archify:** see [diagrams](references/diagrams.md#without-archify); pair, code citations and finding marks still apply.
- **No parallel agents:** see [orchestration](references/orchestration.md#without-parallel-agents).
- **No docs site:** serve via template server ([publishing](references/publishing.md#serving)); opening HTML from disk is preview-only and does not pass Phase 9.
- **No feature roster:** Phase 1 creates `<docs>/ux-flows/inventory.md` linked from `<docs>/index.md`.
- **Not a web app:** keep wireframe vocabulary and legend meanings in the product's own frame; in Phase 2 load `agent-snip` to capture visible windows/screens (or use `gpui-screenshots` for deterministic GPUI scenes) and annotate saved PNGs with `agent-snip image mark` instead of `annotate.js`, and isolate reviewers by profile, data dir or device instead of port/origin.

## Report to the owner

- **Delivered:** tickets created (from checkpoints), flows with unfiled redesign tickets and why, commits made and uncommitted files, pages with owner-preview URLs (plus local fallback, file layout, offline caveats and server restart commands per [publishing](references/publishing.md#reporting)).
- **Coverage:** units reviewed, zero-finding areas, capped/dropped coverage with reasons, environment issues.
- **Remaining:** failed/blocked units with unblock condition and next action; awaited owner decisions and held work.
- **Open questions and decisions:** ID-addressable items ordered Evidence → Question → Answers, with recommendation and rationale inside the recommended answer only, written cold (explain what a rule/finding/ticket says; omit internal IDs from the owner's page). On follow-ups, re-read state first and restate background, changes since last asked, and nested-ID options.
- **Wireframe issues/consistency:** read [drawing errors and proposal errors](references/design-language.md#drawing-errors-and-proposal-errors) before answering.
- **Verification honesty:** state which pages had visual inspection vs automated checks only, and code-read vs live-run claims. Run measurement tools on known-answer inputs before confirming behavior depending on them. Explicitly correct earlier claims by ID when evidence changes them.
- **Privacy:** keep private hostnames, credentials and personal data out of tracked files; derive local URLs from the running service.
