---
name: programming
description: Use when designing, implementing, debugging, refactoring, testing, documenting, reviewing software, managing software releases, integrating Git branches, or maintaining ignore rules, including application code, scripts, development tooling, and command-line interfaces.
author: alexgorbatchev
metadata:
  created_on: 2026-10-15 16:55
  last_modified: 2026-12-01 10:19
  status: current
---

## Execute the task

1. Establish the requested outcome and affected files from the user request and repository instructions. Inspect manifests, lockfiles, toolchain configuration, development recipes, and relevant implementation before choosing commands or changing files. For UI-related work, apply **UI evidence** before making changes so the baseline is captured.
2. Select and read every applicable baseline in **Language and tooling references**. Read matching **Topic references** before working in those domains. Apply each language's rules to its own files; combine runtime, UI, CLI, and automation rules where their scopes overlap.
3. Apply **Work tracking** before editing code or configuration. If the root `AGENTS.md` mentions POC mode or the user requests a POC toggle, read [POC projects](references/poc-projects.md) before choosing an integration or testing workflow.
4. Before selecting checks, changing executable behavior, or defining testing and coverage policy, read [testing and coverage](references/testing-and-coverage.md). Apply **Implementation rules** and perform the authorized work using the selected references and project conventions. Select commands from the actual project's tooling; apply Bun commands to Bun projects. Keep language-specific naming, types, error handling, ownership, and abstraction rules within their language. Verify unfamiliar APIs against the installed version's source or official documentation rather than inventing contracts.
5. Apply **Development artifacts**, **Test cleanup**, and **CI dependency caching** whenever the work reaches those areas. Run the applicable checks and finish under **Verify and report**.

For languages without a bundled baseline, use the project's language conventions and this skill's shared rules. Do not substitute an unrelated language's rules.

## Implementation rules

- Do not introduce backward-compatibility layers, migrations, or shims for old behavior unless explicitly requested.
- Implement the required behavior; do not substitute stubs, mock layers, or shallow code for a working implementation. Satisfy the intent of checks and project requirements rather than evading them through cosmetic renaming, hidden files, or inline stubs. Verify applicable platform semantics, accessibility, type safety, security, and performance requirements before declaring completion.
- Choose the native primitive whose semantics match the requirement. Do not emulate an available suitable primitive with wrappers or overrides. Use supported extension points without violating the primitive's semantic or lifecycle contracts.
- Fix confirmed defects and convention violations anywhere in the repository, including code unrelated to the task's changes, when the correction is clear, preserves intended behavior and can be validated. Neither task scope, the diff's boundaries nor pre-existing status limits a repair. Use a separate commit when that keeps history clearer. Decide the technical choices a repair raises yourself and record them, as the system instructions' decision rule says. Ask before a repair only when that rule leaves the choice to the user: a product decision, a destructive or irreversible action, a change to intended behavior users depend on, or substantially more work. File a ticket only for problems awaiting that decision or blocked on something outside your control. This is the **out-of-scope repair** rule.
- Distinguish user-visible defects from tooling gaps, theoretical edge cases, and failures introduced by a proposed repair. A missing coverage-report entry alone proves neither a product defect nor insufficient coverage. Preserve applicable testing and coverage requirements; establish why an investigation or repair is necessary before adding process supervision, infrastructure, or a broad dependency investigation.

### Libraries and dependencies

Before implementing a feature, inspect existing dependencies and maintained libraries within the task's required capabilities. Use native or standard-library functionality when it meets the requirements; otherwise prefer a suitable library over custom implementation. Write custom functionality only when suitable existing solutions cannot meet the requirements.

Integrate libraries through their intended APIs and capabilities. When a library is explicitly requested, perform the required integration rather than wrapping existing code in a compatibility layer that bypasses the library.

## Language and tooling references

- [Go conventions](references/go/conventions.md).
- [Python tooling](references/python/tooling.md).
- [Rust conventions](references/rust/conventions.md).
- [TypeScript conventions](references/typescript/conventions.md), including TSX.
- [Bun runtime](references/bun/runtime.md).
- Tailwind integration, theme tokens, or utility scanning: read [integration](references/bun-tailwind/integration.md) and [setup](references/bun-tailwind/setup.md); apply Bun-specific wiring only in Bun projects.
- Justfiles or development tasks: read [task automation](references/cli/best-practices.md#task-automation-justfile), [modular justfiles](references/just/modular-justfiles.md), and the matching template: [Go](references/go/justfile.md), [Python](references/python/justfile.md), [Rust](references/rust/justfile.md), or [Bun](references/bun/justfile.md).
- CLI applications: read [best practices](references/cli/best-practices.md) and the matching language guide: [Go](references/go/cli.md), [Python](references/python/cli.md), [Rust](references/rust/cli.md), or [TypeScript](references/typescript/cli.md).

## Topic references

Read each reference when its topic applies. Use these additional routing conditions:

- [Git integration](references/git-integration.md): merging or landing branches into `main` or `master`.
- [Release policy](references/releases.md): creating, editing, publishing, or verifying releases, release notes, tags, or assets.
- [Go setup](references/go/setup.md): project creation, restructuring, builds, or releases.
- [Go CI and releases](references/go/github-ci-cd-releases.md): include tagged releases and binary version metadata. Templates: [CI](references/go/github-actions-ci.yml), [release](references/go/github-actions-release.yml), [GoReleaser](references/go/goreleaser.yml).
- [Go release notes](references/go/go-release-notes.md): recent idioms or tooling upgrades.
- [Go parameter design](references/go/parameter-design.md): function signatures.
- [Go disk usage](references/go/disk-usage.md): builds, tests, coverage, profiling, or storage cleanup.
- [Rust setup](references/rust/setup.md): package layout, toolchains, dependencies, features, or CLI setup.
- [Rust testing and releases](references/rust/testing-and-releases.md): include CI, coverage, packaging, and publishing.
- [Rust disk usage](references/rust/disk-usage.md): builds, tests, coverage, profile changes, or artifact cleanup.
- [GPUI development](references/rust/gpui.md): GPUI desktop or cross-platform apps, rendering, input, headless testing, screenshots, profiling, or packaging.
- [GPUI on Android](references/rust/gpui-android.md): building, packaging, debugging, or testing GPUI apps on Android (read alongside [GPUI development](references/rust/gpui.md)).
- [TypeScript testing](references/typescript/testing.md).
- [TypeScript 7 update](references/typescript/typescript-7-update.md): migration or compiler coexistence.
- [React development](references/typescript/react-development.md) and [React testing](references/typescript/react-testing.md): read both for components or tests.
- [Storybook](references/typescript/storybook.md): stories or browser interaction tests.
- [Storybook setup](references/typescript/storybook-setup.md): installation or configuration.
- [Storybook debugging](references/typescript/storybook-debugging.md): failures.
- [Bun bundling](references/bun/bundling.md): include compilation.
- [Bun React Compiler](references/bun/react-compiler.md): Bun React projects or the shared React lint and format policy.
- [Bun S3/R2](references/bun/s3.md).
- [Bun Redis/Valkey](references/bun/redis.md).
- [Bun tar/gzip archives](references/bun/archive.md).
- [Bun utilities and cryptography](references/bun/utilities.md).

## UI evidence

For every UI-related change, including CLI output, TUIs, desktop GUIs, web, and mobile apps, capture and show the user before-and-after screenshots. This includes appearance, content, and interaction changes, even when the expected appearance is unchanged.

1. Capture the actual interface before editing and again from the final implementation, covering the affected states and acceptance criteria. Use comparable inputs, viewport or terminal dimensions, device configuration, and theme; label intentional differences. For new UI, capture the existing entry point or empty state. Never fabricate a before image when no prior interface exists; explicitly identify that absence and show the actual new UI.
2. Use real rendered captures from the browser, terminal, desktop, or mobile device/emulator. Load applicable capture skills for tool mechanics. Text dumps, mockups, generated images, and test results do not substitute for screenshots. For behavior that stills cannot demonstrate, add a recording or interaction check alongside the screenshots.
3. Open and inspect the captured images before presenting them for acceptance or declaring completion. Compare the before/after pair against the requested outcome and applicable layout, content, readability, and interaction criteria. Repair discovered defects, rerun affected checks, and recapture until the evidence represents the accepted final implementation. File creation or automated checks alone do not establish visual acceptance.
4. Get a blind review of the final screenshots before acceptance: give a reviewer, such as a subagent or another session, only the screenshots and the applicable design rules, with no ticket, diff or statement of intent, because a reviewer who knows the intended change checks only that change. The reviewer examines the whole frame, including persistent chrome such as headers, sidebars and toolbars. Nobody signs off their own screenshots. Fix findings, including those outside the change, under **out-of-scope repair**, and recapture.
5. Present clearly labeled **Before** and **After** images to the user, inline when supported or through accessible image attachments/links, with the acceptance result and any limitations. Saving files or mentioning their paths without making the images viewable does not fulfill delivery. Retain evidence under **Development artifacts** so cleanup does not break delivered links; use `github-pr` attachment guidance when publishing it on a PR.
6. If capture, inspection or blind review fails, attempt recovery under **Verify and report**; recover a missed baseline from the pre-change revision in an isolated environment without disturbing current work. Report the exact remaining blocker and missing evidence, continue independent work, and do not claim UI acceptance while required evidence is unavailable or unreviewed.

## Development artifacts

1. Choose storage before creating an artifact. Put disposable scratch files, build and test intermediates, drafts, captured output, and toolchain temporary directories in the project's git-ignored `.tmp/`. Put files that must outlive the session in git-ignored root directories: `.cache/` for regenerable caches and mirrors; `.state/` for state, locks, queues, and retained logs or reports. Never rely on `.tmp/` surviving a session. Ignore `.dist/` and `dist/` when they contain generated build output; preserve intentionally tracked distributions. Ignore SQLite sidecars with `*.sqlite-wal` and `*.sqlite-shm`.
2. Give each build command a unique owned `.tmp/` child. Scope build-tool temporary variables to that command (`GOTMPDIR` for Go, `TMPDIR` for a Bun build). Remove that child after its last consumer finishes, including on failure or cancellation. Remove only paths you created; never wipe `.tmp/` by name.
3. Keep test suites on the system temporary directory. Do not globally export project-local overrides into tests through `TMPDIR`, `TMP`, `TEMP`, or `GOTMPDIR`: long paths can exceed Unix socket limits, home paths can change path rendering, and Git discovery can reach the enclosing project. If compilation and test execution share an environment, retain system-temp defaults unless build-only overrides can be removed before tests start. Make tests own and remove their temporary files under **Test cleanup**.
4. Create Unix domain sockets in a short, unique per-run directory such as `/tmp/<project>-XXXXXX`. Stop its consumers before removing that exact directory on exit, failure, or cancellation. Never reuse a predictable shared socket directory.

## Test cleanup

1. When adding or changing tests, capture a baseline of the system temporary directory, the project's `.tmp/`, and the process list before running them.
2. Register cleanup for everything each test creates: files and directories in the project, system temp, home, or caches, and every child process, process group, server, or browser. Make cleanup run on success, failure, timeout, and cancellation.
3. Stop child processes by signaling their process group to terminate, waiting a bounded grace period, then killing remaining processes. Allow graceful termination to remove process-owned files before deleting their directories.
4. Compare the directories and process list after the run against the baseline and report leftovers. Fix leaks in tests changed by this task, and in other existing tests under **out-of-scope repair**; the cleanup requirement applies to existing tests too.

## CI dependency caching

1. When adding or changing CI, restore or prebuild heavy dependencies rather than reinstalling toolchains, package-manager downloads, browsers, and system packages from scratch on every run.
2. Cache package and toolchain downloads between runs, keyed by the lockfile or tool version. Keep setup actions' built-in caching enabled (for example `actions/setup-go`, `actions/setup-node`, and `golangci/golangci-lint-action`). Add `actions/cache` only for downloads those actions do not cover.
3. Use a prebuilt container image for system packages installed with `apt` or similar; do not treat a download cache as a reliable system-package restore. For Playwright, set the job's `container:` to the official `mcr.microsoft.com/playwright:v<version>` image matching the project's Playwright version rather than running `playwright install --with-deps` on every run.
4. Read step timings from a real run after changing the job. If a dependency or setup step dominates its duration, fix it under **out-of-scope repair**. If a run is unavailable, report timing verification as unrun under **Verify and report**.

## Work tracking

Track every task that changes project code or configuration with the `issue-tracker` CLI before editing. Use the installed `issue-tracker` skill for ticket lifecycle, discovery links, CLI commands, and public-project privacy rules. If that skill is unavailable, consult `AGENT=1 issue-tracker --help` and the relevant subcommand help. Set `AGENT=1` on every invocation.

Keep the tracker repository, projects, and boards private even when the code repository is public. Treat tickets as approved work; do not ask for separate approval to manage or implement them.

If the CLI is missing or authentication fails, report the exact error and the recovery command supported by the CLI or its documentation. Continue the code work and list untracked work for later recording; do not invent a recovery command.

## Verify and report

1. Select the smallest sufficient checks under [testing and coverage](references/testing-and-coverage.md), using the project's scoped recipes under the [task automation contract](references/cli/best-practices.md#task-automation-justfile). Run aggregate `just check` only when its full scope applies. While POC is on, select applicable non-test recipes instead.
2. If a required reference, toolchain, dependency contract, or configuration is unavailable, attempt recovery using available project sources or official documentation. Record what is missing, the affected work, attempted recovery, and the exact input needed to resume. Suspend only dependent work and continue independent authorized work. Do not invent contracts or substitute another language's rules.
3. Inspect the final diff for unintended changes and applicable reference requirements. Finish authorized integration under the applicable Git and release policies; an unmerged branch is not completed delivery when integration is required. Record the verified revision and integration result in the task record immediately.
4. Complete task-owned cleanup: stop temporary processes after their last consumer, remove disposable artifacts under **Development artifacts**, and retire owned branches/worktrees under [Git integration](references/git-integration.md). Preserve unpublished work, retained evidence, durable state, and resources still needed by other workers. Record any outstanding cleanup, its ownership and prerequisites; resume from actual repository/process state after interruption. Reconcile the ticket under **Work tracking** only against verified results. Continue with the next task only when queue execution is authorized.
5. Report the resulting behavior or artifact, executed checks and results, measured test-command durations, checks left unrun, and material limitations or blockers. Include any remaining test artifacts or processes and follow-up work. Distinguish reference walkthroughs from executed checks, and do not claim completion while required work remains blocked. Apply the POC reporting rule when its marker is present.
