# Modular justfiles

Give every subproject, package, library, app, service, and tool directory its own `justfile` and link it from the parent with `mod`, per [nested justfiles](../cli/best-practices.md#nested-justfiles).

## Conventions and traps

- **Responsibility boundary**: The root `justfile` owns workspace orchestration (`check`, `test`, `lint`, `build`) and delegates to subprojects strictly through `just <module> <recipe>`. Never execute subproject tools, scripts, or entrypoints directly from the parent. Submodule `justfile`s run only their own component's commands.
- **Filename**: Always name child files lowercase `justfile` directly inside the submodule directory—never `mod.just`, `sub.just`, or `<name>.just`. Use an alternative name (such as `mod.just`) only if `justfile` in that directory is already reserved (e.g., an external symlink template).
- **Submodule recipes & `[default]`**: Provide every recipe required by the [task automation contract](../cli/best-practices.md#task-automation-justfile) plus the matching language `justfile.md` template. Mark the primary entrypoint `[default]` so `just <module>` runs it without a sub-recipe argument.
- **Module name collisions**: Never define a recipe with the same name as a declared `mod` (for example, a `cli` recipe alongside `mod cli`); `just` fails to parse (`module <name> ... is redefined as a recipe`), and `just <module>` already invokes the submodule's `[default]` recipe.
- **Working directory**: Submodule recipes run in the submodule's directory by default. Only when a tool expects repo-root-relative paths (workspace caches, shared DBs, root-relative arguments), add `set working-directory := "../.."` (relative path to repo root); every path in root-anchored recipes must still belong to that submodule's own directory.

## Root orchestration template

Declare `mod` entries at the top of the parent `justfile`, delegate lifecycle recipes via `just <module> <recipe>`, and forward arbitrary flags with `*args`:

```justfile
mod web 'apps/web/justfile'
mod core 'packages/core/justfile'
mod cli 'tools/cli/justfile'

default:
    @just --list

check:
    just core check
    just web check
    just cli check

test:
    just core test
    just web test
    just cli test

web-dev *args:
    just web dev {{ args }}
```

## Verification and formatting

- Inspect registered submodules and recipes with `just --list --list-submodules`.
- Format every justfile in the repo (`just --fmt` and `just -f <submodule>/justfile --fmt`) and enforce `just --fmt --check` in CI.
