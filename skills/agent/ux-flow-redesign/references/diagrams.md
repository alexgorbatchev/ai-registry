# Current and proposed flow diagrams

Phase 4 draws each flow's current diagram and Phase 6 its proposed diagram (`flow-<key>` unit); Phase 8 `integrate` re-renders changed specs. Load the Archify skill for spec mechanics, validation and repair; this file owns the workflow templates' conventions and evidence rules.

- [Why a pair](#why-a-pair)
- [Tracing the current flow](#tracing-the-current-flow)
- [Spec conventions](#spec-conventions)
- [Repository evidence](#repository-evidence)
- [Running Archify](#running-archify)
- [Rendering for inspection](#rendering-for-inspection)
- [Regeneration recipe](#regeneration-recipe)
- [Without Archify](#without-archify)
- [Honest verification](#honest-verification)

## Why a pair

- Current shows committed code at a pinned revision with every evidenced pain point marked by its finding (`SKILL.md` "ID conventions"); proposed starts from current and marks which findings each step removes.
- Proposal, redesign ticket, wireframe nav and docs index all link both HTML renders.
- Before filing the redesign ticket (or finishing the proposal), account for every pain point on the current diagram: resolved on a proposed step, listed under the proposal's `Related, not covered:` with its owning redesign, or recorded in `<state>/assignments.md` (stopgap/patch). Never silently drop a finding.

## Tracing the current flow

1. **Pin the revision.** Trace in a clean checkout/worktree at the synced, pushed default branch (never uncommitted live edits; Archify checks citations against committed bytes). Use one pinned revision across all flows when possible.
2. **Scaffold there.** Run `scaffold-flow.ts --key` from that checkout root before parallel agents start (it edits shared wireframe and docs indexes) so it stamps the traced revision; all diagram agents then share that read-only worktree under [ownership](orchestration.md#ownership).
3. **Read evidence:** `<state>/findings/<area>.json`, filed finding tickets, and `<state>/units/review-<area>.json`'s `tickets` map.
4. **Trace end to end** from every entry point through surfaces, confirmations, waits/jobs, writes/displays, recovery, undo, dead ends and context switches, recording repo-relative paths and inclusive line ranges.
5. **Keep readable:** workflow diagrams have 6 columns (`col` 0–5); fold minor variations into sublabels/explanations and give a branch its own node only when it changes outcome or carries a pain point (~30-minute budget per diagram).
6. **Mark pain points** on the steps where they happen ([Spec conventions](#spec-conventions)). Defects seen in code without a Phase 2 finding go in `"Not yet ticketed (seen in code)"` (card + proposal), never on a marked step. Record in `Evidence` what was exercised live vs source-only.

## Spec conventions

Both templates ([current](../assets/templates/current-flow.workflow.json), [proposed](../assets/templates/proposed-flow.workflow.json)) use `diagram_type: "workflow"` (required by the regeneration recipe) and encode the default lanes, phases, legend entries, edge roles and card titles/dot colors. Non-obvious rules to preserve when adapting:

- **Lanes = surfaces:** one per surface (page, dialog, redirect page), plus backend and `variant: "exception"` recovery lane so context switches read as lane jumps. Add a lane for each extra surface today's flow forces; justify any added proposed surface in its explanation.
- **Phases & emphasis:** span real columns (`fromCol`–`toCol`). Mark the write phase `variant: "emphasis"` (omit for read-only flows). Mark the write edge `variant: "emphasis"` labelled with the counted effect button (`Export 12 reports`), and optional/deferred hops `variant: "dashed"` saying which.
- **Node types:** `security` marks ONLY evidenced pain-point steps (current) or in-place recovery steps (proposed). Any extra type (e.g. `database`) needs a plain-language `meta.legend.entries` label.
- **Labels:** ≤~28 characters at template widths (wider fails Archify `layout/constraint`). Put exact copy (e.g. full outcome sentence) in `sublabel`/`explanation` while keeping `label` short (`{{SHORT_OUTCOME_LABEL}}`).
- **`tag`:** finding citation (`#123` or finding ID). If multiple findings hit one step, tag the most severe and list all in `explanation`; omit `tag` when none apply.
- **`explanation`:** ≤1,200-char plain text, absent from screenshots/exports—so labels, sublabels and tags must carry what ticket readers need. In proposed specs, cite pattern rule IDs (`REV-1`, `SEL-2`) so Phase 8 finds rule-affected steps.
- **`sources`:** ≤3 per node, label ≤48 chars, repo-relative path + inclusive lines at the pinned revision; replace template `line: 1, end_line: 1` (unvalidated placeholders). Never put sources on edges. Current cites every primary step; proposed cites only kept existing code (`Reuses:` or `Replaces:`), never fake citations.
- **Cards:** keep template titles and dot colors (`emerald`, `rose`, `violet`, `cyan`, `amber`, `slate`); drop only empty cards except `Contract changes` (`None`).
- **Placeholders:** search specs for `{{` before finalizing (Archify accepts placeholders; wireframe linter ignores JSON).

## Repository evidence

- `meta.repository.revision`: full 40-char SHA (`git -C <root> rev-parse HEAD`); short SHAs fail schema validation. Replace scaffolded `HEAD` if it differs from the traced checkout.
- `meta.repository.url`: credential-free `origin` URL (HTTP(S) without userinfo, or SSH). If scaffold leaves `{{REPOSITORY_URL}}`, strip credentials yourself while keeping transport, host, port, path and `.git`—never rewrite SSH to HTTPS.
- `link_mode: "local-only"` stays for private repos; Archify skill governs public web links.
- Finalize with `--repo-root <root>` so Archify verifies citations against committed bytes (mandatory for Phase 4 current diagrams).
- **Proposed-only steps:** if repository evidence rejects a step with no existing code, record why in the flow/reconcile checkpoint, add `"Sources not verified: <reason>"` to the `Evidence` card, and finalize without `--repo-root`.

## Running Archify

1. Load the Archify skill and read its workflow-type docs before writing the first spec.
2. Run from the `--repo-root` checkout root with repo-relative paths matching `meta.output`, using a fresh `--out-dir` per attempt outside `<docs>` (never inside `<docs>`, where receipts match the regeneration glob):

   ```bash
   node <archify>/bin/archify.mjs finalize workflow <docs>/ux-flows/<key>-current.json <docs>/ux-flows/<key>-current.html \
     --repo-root <root> --quality showcase --out-dir <local>/archify/<key>-current-<n> --json
   ```

   Ignore `<docs>/ux-flows/*.delivery.json` before the first finalize (Archify writes them beside renders with absolute local paths); `git ls-files '<docs>/ux-flows/*.delivery.json'` must be empty ([privacy](publishing.md#privacy)).
3. On non-zero exit, repair per Archify skill within its repair limit and rerun full finalize. Mark the stage done in `<state>/units/flow-<key>.json` (or `integrate` in Phase 8) only after passing, recording finalize summary path, revision and attempts. If a defect survives the repair limit, block the stage with blocker/unblock condition and continue other flows.
4. Give each concurrent agent its own browser session and close it even after failures.
5. Deliveries into `<docs>/ux-flows/` serialize via directory lock: on `delivery/concurrent-attempt`, wait and rerun without editing (does not count as a repair); never delete lock files; follow Archify recovery for `delivery/lock-stale` or `delivery/lock-invalid`.
6. Never install, upgrade or update Archify; forward update notices to the owner.
7. Shape D flow units validate without rendering (`validate workflow <spec> --repo-root <root> --quality showcase --json`, omitting `--repo-root` only for recorded exceptions) and fix limits by shortening/re-placing, never by dropping finding citations.

## Rendering for inspection

1. Open the served (or local-access `file://`) render in your own `agent-browser` session and wait until drawn.
2. Capture with `ux-flow-implementation`'s `audit-screen.ts --session <session> --viewport 1600x1000 --color-scheme light --shots <local>/shots/<key> --state <key>-current --full-page` (or `-proposed`), passing floating viewer controls that cover labels as `--ignore <selector>` (scroll-stop frames + static whole-page avoid fixed viewer chrome overpainting; app a11y checks do not gate diagrams).
3. Open the images, confirm legibility and complete framing (retake larger if clipped), close the session, and never commit images.

## Regeneration recipe

Add/test per [publishing](publishing.md#diagram-regeneration-recipe). Sequential (per-directory lock), nullglob-guarded, skips `*.delivery*.json` / `*.finalize*.json`, exits non-zero on any failure, and handles recorded no-`--repo-root` exceptions explicitly:

```bash
shopt -s nullglob
run="$LOCAL/archify/regenerate-$(date +%Y%m%d-%H%M%S)"
status=0
for spec in "$DOCS"/ux-flows/*.json; do
  case "$spec" in *.delivery*.json | *.finalize*.json) continue ;; esac
  node "$ARCHIFY"/bin/archify.mjs finalize workflow "$spec" "${spec%.json}.html" --repo-root . \
    --quality showcase --out-dir "$run/$(basename "$spec" .json)" --json || status=1
done
exit "$status"
```

Run from repo root (`DOCS` repo-relative, `LOCAL` outside repo, `ARCHIFY` installed package).

## Without Archify

Still produce `<docs>/ux-flows/<key>-current.html` and `<key>-proposed.html` (required by `nav` lint, link crawl and docs index) using either:

- **Mermaid flowchart** (source also in proposal; one subgraph per lane, finding citations in nodes, pinned revision) if the docs site renders Mermaid; otherwise
- **Step table** (`step | surface | code citation path:start-end | finding | what changes`—current says removed/merged/changed/kept; proposed says problems removed). Also allowed for current flow in provisional mode ([SKILL.md](../SKILL.md#execute-the-task) step 2).

Include card content below as short lists and visually inspect per [Rendering for inspection](#rendering-for-inspection).

## Honest verification

- Passing finalize proves Archify's automated gates only (`visualReview: "not-requested"`), never visual inspection.
- A render counts as inspected only after opening screenshots of its **current** bytes (regeneration resets it to automated-only).
- Report per batch which renders were visually inspected vs automated-only ([visual evidence](publishing.md#visual-evidence)) and confirm HTTP 200 on every served URL.
