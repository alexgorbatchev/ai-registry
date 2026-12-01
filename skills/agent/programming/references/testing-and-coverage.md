# Testing and coverage

## Select and sequence checks

Compute is the binding constraint. A test's result can change only when a transitive input changes (source, fixtures, generated/embedded content, schemas, config, dependencies, toolchains, test infrastructure); file extensions are not an impact model. Apply the same input-based selection to lint, typecheck, builds, and other checks.

- **While developing**: Run only the narrowest target exercising the edit (one test/story file or name filter, against a running dev server or watch process when available). Do not run package-level, affected-set, or aggregate gates between edits. Frontend-only changes never run server tests; server-only changes never run frontend/browser/story tests; shared code (types, schemas, generated clients) selects only its importing consumers. Instruction/doc-only changes run no application tests unless consumed as a fixture or build input (run instruction, link, or generation validation separately).
- **Gate once when complete**: Run the affected set against the base (`test-affected`) plus each affected package's coverage gate—not the full suite. Run the full suite only when the change reaches every test's inputs (toolchain, root config, lockfile) or impact cannot be established; trace uncertain dependencies and, if still unknown, run the smallest enclosing suite and record the uncertainty. Never broaden scope as a ritual or rerun unchanged coverage across both test and aggregate recipes. Unaffected passing results stand while inputs, dependencies, environment, and selection remain valid.
- **When the gate fails**: Reproduce and fix with the narrowest target, rerun only the failed stage until it passes, then run the gate once more. Later edits (visual-review fixes, review comments, conflicting rebase) restart at the narrow target, not the gate. Record gate-run count in task evidence; more than two gate runs for one change means a narrow target is missing or unused—add it instead of rerunning the gate.
- **Protected gates**: Preserve executable hooks and protected gates; change their selection only through the authorized repository workflow, and reconcile blanket run-everything instructions when maintaining them.

## Design for fast feedback

- Expose independently runnable targets at every test layer (including browser and story suites) that accept a file or name filter and skip coverage, unrelated setup, and builds made redundant by a running dev server or watch process.
- Keep fast unit checks separate from expensive integration, browser, native-device, and end-to-end suites, and use the cheapest layer that proves the behavior.
- Share costly setup only where isolation holds, reuse valid build/dependency caches, run independent checks concurrently within resource limits, and remove redundant setup, duplicate coverage runs, unnecessary sleeps, and unrelated service startup. Never trade assertions, isolation, required platforms, or failure visibility for speed.

## Set up affected-test selection

Every project provides a `test-affected` recipe under the [task automation contract](cli/best-practices.md#task-automation-justfile), and CI runs the same selection against the PR merge base. Add it when missing before relying on manual selection.

- Derive selection from the real dependency graph: workspace package deps, module import graph, and native runner related-test/changed-file flags verified against installed help.
- Map non-source inputs (fixtures, snapshots, schemas, generated code, env files, test helpers, per-package config) to their consumers; root config, lockfile, and toolchain changes select every consuming package.
- Select consumers of the old path for renames and deletions.
- On unknown impact for a changed file, select its enclosing package (not the repository) and print why.
- Keep client/server and unit/browser/integration/e2e suites in separately selectable targets so selection never forces an unrelated suite.
- Verify the selector before replacing an existing gate: frontend-only selects no server tests, server-only selects no frontend tests, a shared module selects both, and a fixture selects its tests.
- Keep the full-suite `test` recipe for full-impact fallback.

## Measure and report

- Measure wall-clock elapsed time for every test run (including failures and retries) while preserving exit status; include setup/build time in the total and separate test execution when available, identifying cache hits rather than presenting them as fresh execution.
- Record command, selected scope, result, and measured duration in task evidence and completion reports. For parallel runs, report each duration and the actual elapsed window rather than summing them as wall time. When no tests apply, report why without inventing a duration.
- Compare like-for-like environments before claiming a regression; add history or alert infrastructure only through an authorized tooling change.

## Coverage and integrity

- For executable behavior changes, add or update meaningful behavioral tests. Require at least **90% line coverage and 90% function coverage** across the non-test source of each affected first-party package, including unexecuted source files and excluding `scripts/`.
- Document and configure the coverage command, source scope, metrics, and exclusions. A filtered run does not establish package-wide coverage unless its denominator covers the package; reuse valid evidence or run the affected package's coverage gate without testing unrelated packages.
- Reproduce a blocking baseline failure on the untouched base and make the smallest prerequisite repair. Do not weaken coverage gates or make token test edits. Apply the POC workflow when active.
- Instruction-maintenance work does not require implementing newly specified enforcement to finish: record gaps as follow-up work, run checks applicable to actual changes, and never claim unverified compliance.
