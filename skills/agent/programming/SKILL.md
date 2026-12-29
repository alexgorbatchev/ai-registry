---
name: programming
description: Use when designing, implementing, debugging, refactoring, testing, documenting, reviewing software, managing software releases, integrating Git branches, or maintaining ignore rules, including application code, scripts, development tooling, and command-line interfaces.
author: alexgorbatchev
metadata:
  created_on: 2026-10-15 16:55
  last_modified: 2026-12-29 15:36
  status: current
---

## Execute the task

1. Inspect project manifests, lockfiles, toolchain config, `justfile` recipes, and relevant code before choosing commands or editing; match commands to the project's actual toolchain (Bun commands only in Bun projects). For UI-related work, capture the baseline under **UI evidence** before editing.
2. Read every applicable reference in **Language and tooling references** and **Topic references** before working in those domains. Keep each language's rules scoped to its own files and never substitute another language's rules (for unlisted languages, use the project's conventions plus this skill's shared rules); combine runtime, UI, CLI, and automation rules where scopes overlap.
3. Apply **Work tracking** before editing code or configuration. If root `AGENTS.md` mentions POC mode or the user requests a POC toggle, read [POC projects](references/poc-projects.md) before choosing an integration or testing workflow.
4. Before selecting checks, changing executable behavior, or defining testing and coverage policy, read [testing and coverage](references/testing-and-coverage.md). Apply **Implementation rules** and verify unfamiliar APIs against the installed version's source or official docs rather than inventing contracts.
5. Apply **Development artifacts**, **Test cleanup**, and **CI dependency caching** whenever the work reaches those areas, then finish under **Verify and report**.

## Implementation rules

- Do not introduce backward-compatibility layers, migrations, or shims for old behavior unless explicitly requested.
- Implement the full required behavior; do not substitute stubs, mock layers, or shallow code, and do not evade checks or policy rules via cosmetic renaming, hidden files, or inline stubs.
- Choose the native primitive whose semantics match the requirement instead of emulating it with wrappers or overrides; use supported extension points without violating semantic or lifecycle contracts.
- **Out-of-scope repair**: Fix confirmed defects and convention violations anywhere in the repository, and in tools whose source repository the user owns—regardless of task scope, diff boundaries, or pre-existing status—when the correction is clear, preserves intended behavior, and can be validated (use a separate commit when clearer). Decide technical choices raised by a repair yourself and record them; ask only for product decisions, destructive or irreversible actions outside the shared task cleanup authorization, changes to intended behavior users depend on, or substantially more work (repairing a failing tool the user owns never counts as substantially more work). Apply **Work tracking** to repairs that need a separate record.
- Distinguish user-visible defects from tooling gaps, theoretical edge cases, and regressions introduced by a proposed repair. A missing coverage-report entry alone proves neither a defect nor insufficient coverage. Establish concrete necessity before adding process supervision, infrastructure, or broad dependency investigations.

### Libraries and dependencies

Inspect existing dependencies and maintained libraries within the task's required capabilities before writing custom code: prefer native or standard-library APIs first, then a suitable maintained library, and write custom implementations only when neither meets the requirements. Integrate explicitly requested libraries through their intended APIs rather than wrapping existing code in a compatibility layer that bypasses them.

**The owner's packages:** Install every JavaScript package and Rust crate the owner maintains (`@alexgorbatchev/*`, `ts-unused`, and anything else from `github.com/alexgorbatchev`) from GitHub by full commit SHA. Never use a registry version, a tarball URL, a packed `.tgz`, a branch, or a tag.

- **`package.json`:** `"<name>": "github:alexgorbatchev/<repo>#<sha>"`, with any package manager.
- **`Cargo.toml`:** `<crate> = { git = "https://github.com/alexgorbatchev/<repo>.git", rev = "<sha>" }`.
- **Which SHA:** If the repository has a `package` branch, pin a commit of that branch, because its source commits contain no build output; `git ls-remote https://github.com/alexgorbatchev/<repo> refs/heads/package` prints the newest one. Otherwise pin a pushed source commit.
- **After changing such a package:** Push its `main`, run `just package-commit` there if it has a `package` branch, and pin the SHA that prints. Consumers need no registry release. Never rewrite or delete a `package` branch, because lockfiles refer to its commits.
- **Exception:** Keep the npm version of a JavaScript package whose repository is private, because public CI and image builds cannot fetch it.

**Web interfaces:** Build every new web UI that ships with a project as a Bun React project on `@alexgorbatchev/shadcn`, checked by `@alexgorbatchev/typescript-ai-policy` and `ts-unused`, without waiting for the user to name them. This includes a page that a Rust, Go or Python program embeds or serves; do not write server-rendered templates or hand-written HTML, CSS and JavaScript instead. Read [shared component library](references/typescript/react-development.md#shared-component-library) before the first edit. Use another stack only when the user or the project's own instructions choose one, and leave an existing UI on its stack unless the task is to rebuild it.

## Language and tooling references

- [Go conventions](references/go/conventions.md): Go projects, setup/layout, parameter design, mandatory libraries, and stdlib preferences.
- [Python tooling](references/python/tooling.md): Python projects (`uv`, project-root `.venv`, `pytest`, `ruff`, `mypy`).
- [Rust conventions](references/rust/conventions.md): Rust projects, toolchain/layout, 5 GB storage policy, safety/concurrency, verification, and crate/binary releases.
- [TypeScript conventions](references/typescript/conventions.md): TypeScript/TSX, prohibited patterns, file naming/ownership, module structure, and TypeScript 7 coexistence/LSP.
- [Bun runtime](references/bun/runtime.md): Bun projects, native APIs (bundling, SQLite, S3/R2, Redis/Valkey, tar/gzip archives, crypto/utilities), 5 GB build storage, and `bun lint`/`bun fmt`/`bun check`/`ts-unused` setup.
- [Android (Kotlin/Compose) conventions](references/android/conventions.md): Kotlin/Compose projects, pinned Gradle/AGP/SDK toolchain, Kover 90% coverage, Roborazzi visual testing, R8 release config, and OIDC sign-in.
- [Tailwind v4 and Bun integration](references/bun-tailwind/integration.md): Tailwind v4 setup, theme tokens, `@source` scanning, and Bun plugin wiring (apply Bun-specific wiring only in Bun projects).
- Justfiles or development tasks: read [task automation](references/cli/best-practices.md#task-automation-justfile), [modular justfiles](references/just/modular-justfiles.md), and the matching template: [Go](references/go/justfile.md), [Python](references/python/justfile.md), [Rust](references/rust/justfile.md), [Bun](references/bun/justfile.md), or [Android](references/android/justfile.md).
- CLI applications: read [CLI best practices](references/cli/best-practices.md) (includes Python `typer`/`click` and Rust `clap` rules) plus [Go CLI](references/go/cli.md) or [TypeScript CLI](references/typescript/cli.md) when applicable.

## Topic references

Read each reference before working in its domain:

- [Git integration](references/git-integration.md): merging/landing branches into `main` or `master`, or retiring owned branches/worktrees.
- [Release policy](references/releases.md): creating, editing, publishing, or verifying releases, release notes, tags, or assets, or choosing where a private app publishes encrypted downloads.
- [Go CI and releases](references/go/github-ci-cd-releases.md): Go CI, `golangci-lint` pinning, tagged releases, GoReleaser, and binary version metadata. Templates: [CI](references/go/github-actions-ci.yml), [release](references/go/github-actions-release.yml), [GoReleaser](references/go/goreleaser.yml).
- [Go release notes](references/go/go-release-notes.md): Go 1.24–1.26 idioms or toolchain upgrades.
- [Go disk usage](references/go/disk-usage.md): Go builds, tests, coverage, profiling, or 5 GB storage cleanup.
- [Rust disk usage](references/rust/disk-usage.md): Rust builds, tests, `cargo-llvm-cov` coverage, profile changes, or 5 GB artifact cleanup.
- [GPUI development](references/rust/gpui.md): GPUI apps, rendering traps, input/focus, headless screenshots, profiling, or Linux CI smoke tests.
- [GPUI on Android](references/rust/gpui-android.md): GPUI apps on Android (read alongside [GPUI development](references/rust/gpui.md)).
- [Android app updates](references/android/app-updates.md): adding, changing, or publishing in-app updates for any Android app, GPUI or not, including the mandatory `android-updater-kit` crate/package, where to publish, and update keys.
- [TypeScript testing](references/typescript/testing.md): TypeScript unit/integration tests and fixture rules.
- [React development and testing](references/typescript/react-development.md): any new web UI in any language's project, the shared component library, embedded pages, React components, styling ownership, test IDs, and React testing.
- [Storybook](references/typescript/storybook.md): Storybook setup, story file contracts, browser `play` tests, and `act(...)`/warning debugging.
- [Password manager forms](references/web/password-manager-forms.md): building or reviewing sign-in, sign-up, set-password, change-password, reset, or one-time-code forms.
- [Bun React Compiler](references/bun/react-compiler.md): Bun React Compiler bundling/`Bun.serve` plugin or the mandatory `@alexgorbatchev/typescript-ai-policy` React lint/format policy.

## UI evidence

For every UI-related change—including CLI output, TUIs, desktop GUIs, web, and mobile apps—capture and show the user before-and-after screenshots. This applies to appearance, content, and interaction changes, even when the expected appearance is unchanged.

1. Capture the actual interface before editing and again from the final implementation across affected states and acceptance criteria, using comparable inputs, viewport/terminal dimensions, device config, and theme; label intentional differences. For new UI, capture the existing entry point or empty state; never fabricate a before image when no prior interface exists—explicitly note its absence and show the new UI.
2. Load `agent-snip` and use it for all screenshot work: capture of windows from task-launched instances, isolated displays, and Android ADB (`agent-snip screen capture --adb [SERIAL]`), PNG dimensions and logical scale (`image info`), fitting or tiling HiDPI PNGs before inspection, cropping and coordinate grids, pixel/palette contrast and single-pass batch alignment probing (`image probe --box`, `image probe --spec`), post-capture annotation, and before/after pixel diffing—including mismatched-dimension pairs (`agent-snip image diff`). Use a specialized capture driver only when evidence depends on browser DOM (`agent-browser`), terminal/TUI state (`termctrl`, `vhs`), mobile device/APK workflows (`android-dev`), or deterministic headless app scenes ([gpui-screenshots](references/rust/gpui.md#testing-screenshots-and-profiling) for GPUI), and pass those PNGs through `agent-snip` for inspection, measurement, annotation, and comparison. If a project uses bespoke screenshot capture, dimension-reading, resizing, diffing, or annotation scripts or tools (such as custom ImageMagick, Pillow, shell, or hand-rolled headless wrappers), alert the user and offer to switch it to `agent-snip` (and `gpui-screenshots` for GPUI projects) instead of extending the bespoke method. Text dumps, mockups, generated images, and test results do not substitute for screenshots; add a recording or interaction check alongside stills when motion or interaction requires it.
3. Open and inspect the captured images before presenting them or declaring completion (`agent-snip image diff` supplements inspection, never replaces opening the images). Compare before/after against the request and layout, content, readability, and interaction criteria; repair defects, rerun affected checks, and recapture until the evidence reflects the final implementation. File creation or automated checks alone do not establish visual acceptance.
4. Obtain a blind review of the final screenshots before acceptance: give a separate reviewer (such as a subagent or another session) only the screenshots and applicable design rules—no ticket, diff, or statement of intent—so review covers the whole frame, including persistent chrome (headers, sidebars, toolbars). Nobody signs off their own screenshots. Fix findings, including those outside the change, under **out-of-scope repair**, and recapture.
5. Present clearly labeled **Before** and **After** images inline when supported or through accessible image attachments/links, with the acceptance result and any limitations; saving files or mentioning paths without making them viewable does not fulfill delivery. Retain evidence under **Development artifacts** so cleanup does not break delivered links; follow `github-pr` attachment guidance when publishing on a PR.
6. If capture, inspection, or blind review fails, attempt recovery under **Verify and report**. A capture tool that crashes or returns wrong output is a defect to repair before capturing; a permission denial is a user action to request. Capture by window ID from an instance you launched for the task (a separate build with its own data, a second machine, or a dedicated test user). On the user's active desktop, never send keystrokes or clicks, never quit or relaunch an app they have running, and never capture a screen or region that can include other apps' windows. A screenshot the user attached of the current state is a valid Before image; label it user-supplied and do not pixel-diff it. Recover a missed baseline from the pre-change revision in an isolated environment without disturbing current work. If no isolated instance can show the interface, report the exact blocker and missing evidence, continue independent work, and do not claim UI acceptance while required evidence is unavailable or unreviewed.

### README screenshots and feature glossary

Every project with a user interface (web, desktop, mobile, or TUI) maintains current README screenshots and a visual glossary of its features and interface parts:

- **README screenshots:** Keep `README.md` screenshots current with the real interface using representative non-private data and a reproducible capture task (such as `just screenshots` backed by `agent-browser`, `gpui-screenshots`, `vhs`/`termctrl`, or `agent-snip` as appropriate). When a UI project lacks README screenshots or a capture task, add them; whenever a change alters visible UI, recapture the affected README screenshots, inspect and blind-review them under **UI evidence**, and commit them in the same change. Follow `docs-writer` for README structure and copy.
- **Feature glossary:** Load `ui-glossary` before creating, extending, or refreshing the project's visual glossary of features, regions, controls, states, and motions. When a UI project has no glossary yet, create one with `ui-glossary`; whenever a change adds, alters, or removes visible UI, refresh the affected glossary entries and run its offline check in the same change. If `ui-glossary` is unavailable, report the missing skill and suspend only the glossary step.

## Development artifacts

1. Choose storage before creating artifacts. Put disposable scratch files, build/test intermediates, drafts, captured output, and toolchain temp dirs in git-ignored `.tmp/` (never rely on `.tmp/` surviving a session). Put session-surviving files in git-ignored root directories: `.cache/` for regenerable caches/mirrors; `.state/` for state, locks, queues, and retained logs/reports. Ignore `.dist/` and `dist/` for generated build output (preserving intentionally tracked distributions) and ignore SQLite sidecars (`*.sqlite-wal`, `*.sqlite-shm`).
2. Give each build command a unique owned `.tmp/` child and scope build-tool temp variables to that command (`GOTMPDIR` for Go, `TMPDIR` for a Bun build). Remove that child after its last consumer finishes, including on failure or cancellation. For pre-existing compiler scratch, follow the shared cleanup rule under **Due Diligence**. Otherwise remove only paths you created. Never wipe `.tmp/` by name.
3. Keep test suites on the system temp directory; never globally export project-local `TMPDIR`, `TMP`, `TEMP`, or `GOTMPDIR` into tests (long paths break Unix sockets, home paths alter path rendering, and Git discovery can reach the enclosing repo). When compilation and testing share an environment, keep system-temp defaults unless build-only overrides are removed before tests start. Tests own and remove their temp files under **Test cleanup**.
4. Create Unix domain sockets in a short, unique per-run directory such as `/tmp/<project>-XXXXXX`; stop consumers before deleting that exact directory on exit, failure, or cancellation. Never reuse a predictable shared socket directory.

## Test cleanup

1. Before running added or changed tests, baseline the system temp directory, `.tmp/`, and the process list.
2. Register cleanup for everything each test creates—files/directories in the project, system temp, home, or caches, plus every child process, process group, server, or browser—running on success, failure, timeout, and cancellation.
3. Stop child processes by signaling their process group to terminate, waiting a bounded grace period, then killing survivors; let graceful shutdown remove process-owned files before deleting their directories.
4. Diff directories and processes against the baseline after the run and report leftovers. Fix leaks in changed and existing tests under **out-of-scope repair**.

## CI dependency caching

1. When adding or changing CI, keep built-in setup-action caching enabled (e.g., `actions/setup-go`, `actions/setup-node`, `golangci/golangci-lint-action`) and add `actions/cache` only for downloads those actions do not cover, keyed by lockfile or tool version.
2. Use a prebuilt container image for `apt`/system packages instead of treating a download cache as a system-package restore. For Playwright, set the job's `container:` to the official `mcr.microsoft.com/playwright:v<version>` image matching the project's Playwright version rather than running `playwright install --with-deps`.
3. Inspect step timings from a real run after changing the job. If a dependency or setup step dominates duration, fix it under **out-of-scope repair**; if a run is unavailable, report timing verification as unrun under **Verify and report**.

## Work tracking

Apply **When to use a ticket** in the `issue-tracker` skill before filing a ticket. Load that skill for ticket lifecycle, discovery links, CLI commands, and public-project privacy rules; if unavailable, consult `AGENT=1 issue-tracker --help` and relevant subcommand help. Set `AGENT=1` on every invocation.

Keep the tracker repository, projects, and boards private even when the code repository is public. Treat tickets as approved work; do not ask for separate approval to manage or implement them.

If the CLI is missing or authentication fails, report the exact error and the recovery command supported by the CLI or its docs (never invent one), and repair it as a failing tool the user owns under the shared due-diligence instructions. Continue the code work meanwhile and record the untracked work once the CLI works.

## Verify and report

1. Select the smallest sufficient checks under [testing and coverage](references/testing-and-coverage.md), using scoped recipes under the [task automation contract](references/cli/best-practices.md#task-automation-justfile). Run aggregate `just check` only when its full scope applies. While POC mode is on, select applicable non-test recipes instead.
2. When a required reference, toolchain, dependency contract, or configuration is unavailable, attempt recovery from project sources or official docs. If still missing, do not invent it—record what is missing, affected work, attempted recovery, and the input needed to resume; suspend only dependent work and continue independent authorized work.
3. Inspect the final diff for unintended changes and applicable reference requirements. Complete authorized integration under the applicable Git and release policies (an unmerged branch is not completed delivery when integration is required) and record the verified revision and integration result in the task record immediately.
4. Complete task-owned cleanup: stop temporary processes after their last consumer, remove disposable artifacts under **Development artifacts**, and retire owned branches/worktrees under [Git integration](references/git-integration.md). Preserve unpublished work, retained evidence, durable state, and resources needed by other workers. Record outstanding cleanup with ownership and prerequisites; resume from actual repository/process state after interruption. For tracked work, reconcile the ticket under **Work tracking** against verified results. Continue to the next task only when queue execution is authorized.
5. Report the resulting behavior or artifact, executed checks and results, measured test-command durations, unrun checks, leftover test artifacts/processes, material limitations/blockers, and follow-up work. Distinguish reference walkthroughs from executed checks, never claim completion while required work remains blocked, and apply the POC reporting rule when its marker is present.
