# Tool overlays

Each directory directly under `tools/` is a tool overlay: everything one third-party tool or one integration with a tool or service needs, removed from the generated output and the harness files on the next build when its directory is deleted. Read Tool Overlays in the [generation contracts](../docs/internal/references/registry-generation.md#tool-overlays-tools) before changing how a tool layers, its `tool.json`, or how settings sync routes edits into it. The steps for onboarding a new tool are under Tool Overlays in the root [README](../README.md#tool-overlays).

Each tool documents itself in its own `AGENTS.md`: what it does, where its parts live, how to test it, and what to watch out for. Update that file in the same change as the tool.

## How the build uses a tool

The ignored `tools/dotfiles-managed-skills/` overlay holds skills published by personal Dotfiles install hooks. Dotfiles owns those bundles and removes them on uninstall or orphan cleanup. Bootstrap reads the current overlay on each run. These skills do not use the Registry vendoring lockfile.

- The build reads [system injectors](../docs/internal/references/registry-generation.md#system-injectors) under `injectors/`, `skills/`, `commands/`, `hooks/`, `harnesses/<target>/skills/`, `harnesses/<path>` settings layers and `tool.json`. Everything else at a tool's root, such as `AGENTS.md`, `justfile`, `bunfig.toml` and `__tests__/`, stays out of the generated output. A skill template can still include a root file through EJS, as `rea/` does with `instructions.md`.
- Tools layer in code-point name order after the public sources and before private overlays. A `harnesses/<path>` file must match a synced settings file and holds only the tool's own entries; its list entries append to the registry's, so a tool's hooks join the registry's hooks for the same event.
- A tool whose `requires` path is missing on this machine is skipped with a `⏭️ Skipping tool overlay` build line, and none of its parts reach the output. A tool that is skipped here cannot be checked through this machine's `.output/`.
- Every file in `hooks/` ships into `${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/` beside the harness hooks, where the Claude Code, Codex and Antigravity hook commands run it. A file named like a hook already staged fails the build.
- Shipped hook scripts resolve imports from the repository root's `node_modules`: declare a hook's runtime dependency in the root `package.json`. A hook can import the shared helpers in `harnesses/claude-code/hooks/` as `../../../harnesses/claude-code/hooks/<module>`, because the source and the generated copy both sit three levels below the registry root.

## Names

- `guard-<name>/` holds one command guard: a `PreToolUse` hook that blocks one class of shell commands. Keep each guard in its own folder so deleting the folder removes only that guard.
- A leading dot disables a tool (for example `.orca/` or `.omnigraph/`): the build, `just tools` and root `just typecheck` skip hidden directories. Remove the dot to enable the tool.
- Other tools are named after the tool or the host they integrate with, such as `claudecode-statusline/` or `t3code-antigravity/`.

## Tests

A tool with scripts keeps its tests in `__tests__/` and a `justfile` with the recipes `fmt`, `fmt-check`, `lint`, `fix`, `test`, `coverage` and `check`, which reuse registry-cli's installed Oxfmt, Oxlint and settings, its test supervisor (`run-tests.sh`) and its coverage checker. `bunfig.toml` preloads `__tests__/setup.ts`, which points the test scratch root at a fixture from `__tests__/fixtures.ts`, the tool's entrypoint to the registry-cli fixture factories. `coverage` enforces 90% line and function coverage over `hooks/*.ts`; a tool with no script, such as an inline shell hook, has no `coverage` recipe.

Root `just test`, `just check`, `just coverage`, `just fmt` and `just fix` run the recipe of the same name in every enabled tool that defines it, through `just tools <recipe>`; root `just typecheck` covers enabled tools' TypeScript. For a disabled tool, run its recipes directly, for example `just -f tools/.aerospace-sidebar/justfile check`.
