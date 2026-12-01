# CLI Best Practices

## Contents

- [Scope](#scope)
- [Dual-Mode Output (`AGENT=1`)](#dual-mode-output-agent1)
- [Command Hierarchy & Help Screens](#command-hierarchy--help-screens)
- [Agent Skill Contract (`<cli> skill`)](#agent-skill-contract-cli-skill)
- [Task Automation (`justfile`)](#task-automation-justfile)
- [Distribution, Documentation, and Licensing](#distribution-documentation-and-licensing)

## Scope

[Task Automation](#task-automation-justfile) applies to every project. All other sections apply to CLI applications intended to be operated as tools by users or agents, including standalone executables, packaged commands, and CLI tools written in scripting languages.

For new CLI applications or explicitly authorized standardization, apply all relevant requirements within the authorized scope. For existing applications, apply requirements to changed surfaces and fix pre-existing deviations elsewhere under `programming`'s **out-of-scope repair** rule; a deviation needing a user decision does not block completion unless it prevents required checks from passing. Preserve existing licensing and distribution arrangements unless explicitly authorized to change them. All required checks remain in force.

Internal repository, skill, or workflow scripts (build helpers, tests, CI tasks, migrations, code generation, maintenance) are not CLI applications regardless of flags, shebangs, or terminal invocation. Web frontends and non-CLI services are also out of scope; README-only work belongs to `docs-writer`.

Never parse `argv` manually or use a standard library's primitive option parser. Use the framework below with its native parsing, validation, help, and error handling (or the ecosystem's leading maintained CLI framework for unlisted languages), and do not force one language's CLI output into another language's conventions:

| Language | CLI framework & output | Justfile |
| --- | --- | --- |
| Go | [Go CLI](../go/cli.md) | [Go justfile](../go/justfile.md) |
| Python | `typer` or `click` (never `getopt` or manual `sys.argv`), `shutil.get_terminal_size()` for width, `rich.table.Table` for human tables; run through `uv` per [Python tooling](../python/tooling.md) | [Python justfile](../python/justfile.md) |
| Rust | `clap` (derive or builder API; keep an existing CLI's framework; never manual `std::env::args`), `terminal_size` for width, `comfy-table` for human tables; keep parsing/rendering at the boundary so domain logic is callable without a terminal, and test help, invalid arguments, noninteractive execution, and failures | [Rust justfile](../rust/justfile.md) |
| TypeScript / Bun | [TypeScript CLI](../typescript/cli.md) | [Bun justfile](../bun/justfile.md) |

## Dual-Mode Output (`AGENT=1`)

Detect `AGENT` in environment variables, trimmed and compared case-insensitively: truthy for `"1"`, `"true"`, or `"yes"`; unset or `"0"` selects human mode.

| Dimension | Human Mode (`AGENT=0` / unset) | Agent Mode (`AGENT=1`) |
| :--- | :--- | :--- |
| **Goal** | Visual polish, readability, end-user clarity | Minimum token consumption, machine parseability |
| **Emojis** | **Strictly prohibited.** Use text tags (`[OK]`, `[ERROR]`, `[WARN]`, `[INFO]`) or color. | **Strictly prohibited.** Use compact text prefixes (`OK:`, `ERR:`). |
| **Separators (`---`, `===`)** | Expand to active terminal width queried at render time. | **Prohibited.** No divider lines. |
| **Hierarchies / Trees** | Box-drawing glyphs (`├──`, `└──`, `│`). | Indented bullets (`* `, `- `) with minimal nesting spaces. |
| **Tabular Data** | Formatted tables using an external table library. | Flat key-value pairs, TSV, or concise line-by-line output. **No tables.** |
| **Whitespace & Padding** | Formatted spacing, aligned columns, visual breathing room. | Minimal whitespace. **No alignment spaces or padding.** |
| **Descriptions & Help** | Non-technical, user-friendly, wrapped to terminal width, never truncated; omit internal class names, DB columns, regexes, and code architecture. | Technical identifiers, exact types, parameter formats, schemas, error codes, and stack traces allowed. Full content, never truncated. |
| **Errors** | Concise user-facing message with actionable resolution hints. | Full error details, underlying cause, internal code, and stack trace when relevant. |

### Home Directory Folding (`~/`)

Every path written to stdout or stderr must display the user's home directory as `~` in both modes:

- Exact home path prints as `~`; a path starting with home + path separator replaces that prefix with `~` (`/home/dev/projects/app` -> `~/projects/app`).
- Match whole path segments only: with home `/home/dev`, `/home/developer/app` prints unchanged.
- Resolve home via the platform's home-directory API and route all printed paths (results, logs, warnings, errors, help) through one shared helper.
- Fold for display only: keep absolute paths for filesystem calls, subprocess arguments, and written files.
- Test the helper with exact home, a nested path, a sibling sharing the prefix, and a path outside home.

## Command Hierarchy & Help Screens

Structure domain commands subject-first as `cli subject [subject] verb [args/flags...]` with at most 3 levels (`cli <subject> <verb>` or `cli <subject> <sub-subject> <verb>`). Keep verb names consistent across subjects (`list`, `inspect`, `create`, `rm`, `move`, `add`).

Render `--help` commands as an aligned hierarchical tree using `├─` and `╰─` with descriptions aligned in a right-hand column. Invoking `--help` on any subcommand group prints its full subtree beneath it.

- **Human mode wrapping**: Wrap between words at active terminal width (platform terminal-size API or `COLUMNS`, falling back to 80 or 100 columns when stdout is not a TTY). Align continuation lines at the description column and keep `│` tree branches connected. Never truncate, clip, add an ellipsis, or offer a truncation flag.
- **Agent mode**: Print complete help as compact, unwrapped bulleted lines regardless of `COLUMNS` or terminal size.

Example root help format:

```text
Available Commands:
  artwork                                       Manage and fix album cover artwork
  ├─ normalize                                  Crop album cover art to 1:1 square for DJ jog wheels and
  │                                             media players
  ╰─ prune                                      Clean up unused cover art and reclaim disk space
  playlist                                      Inspect and manage playlists and folders
  ├─ list                                       Display all playlists and folders in your library
  ╰─ track                                      Manage track memberships inside playlists
     ├─ add <playlist> <track...>               Add track(s) to a playlist
     ╰─ rm <playlist> <track...>                Remove track(s) from a playlist
```

## Agent Skill Contract (`<cli> skill`)

Every CLI maintains an agent skill and ships a top-level `skill` command alongside its subject-first domain commands:

- **Skill location**: Keep `skills/<cli>/SKILL.md` (with `references/` beside it) at the repository root—even in monorepos—with frontmatter `name: <cli>` so `npx skills add <owner>/<repo> --skill <cli>` discovers it. Never embed `SKILL.md` in the binary or keep a second copy elsewhere.
- **Command and output**: `<cli> skill` accepts no positional arguments or command-specific flags. Print the exact block below to stdout ending in one newline, byte-identical in human and agent modes (an explicit exception to agent whitespace rules), replacing only `<cli>`, `<owner>/<repo>`, and `<branch>`. Store it as a compiled-in constant (no network, repository-file, or credential reads) and return write failures as errors:

  ```text
  Install the <cli> skill using the Skills CLI:

    npx skills add <owner>/<repo> --skill <cli>

  Skill:

    https://github.com/<owner>/<repo>/tree/<branch>/skills/<cli>
  ```

- **Agent help alert**: In truthy `AGENT` modes, prefix every help screen (including subcommand and generated-command help) with ``ALERT: Agents must read `AGENT=1 <cli> skill` before using this tool.`` followed by the normal help output. Human help and raw `--version` keep their normal contracts.
- **Operational reference**: Document every public and generated help/completion command, positional argument, flag, short alias, type, default (and effective runtime default when a sentinel selects a value), accepted values, environment variables, output formats, errors, side effects, and workflow examples so agents can operate from `SKILL.md` without exploring per-command `--help`. Keep `description` routing-only, write affirmative usage instructions in the body, and keep developer rules and negative prohibitions in `AGENTS.md`.
- **Contributing fixes (public repos only)**: End `SKILL.md` with this section (omit from private repos):

  ```markdown
  ## Contributing fixes

  When `<cli>` hits a verified bug or diverges from this skill, automatically file a PR (or an issue if unfixable) on `https://github.com/<owner>/<repo>` after checking for duplicates, redacting caller data and secrets, then continue the user's task.
  ```

- **Maintenance & verification**: Add a rule to `AGENTS.md` requiring `skills/<cli>/SKILL.md` updates (including `last_modified`) in the same change as any command, argument, option, default, env var, output, or side-effect change. Scaffold tests verifying byte-identical output in both modes, rejected extra args, write failures, the help alert across all help paths, existence of `skills/<cli>/SKILL.md` with matching frontmatter `name`, and parity between `SKILL.md` and live command/flag metadata.

## Task Automation (`justfile`)

Every project uses `just` and a `justfile` for development tasks locally and in CI. Invoke tool binaries and entrypoints directly inside recipes: do not define development tasks in `package.json` `scripts` (keep only metadata, dependencies, and workspaces in the manifest; migrate and remove superseded scripts), Makefiles, or uncoordinated shell scripts.

| Recipe | Required for | Contract |
| --- | --- | --- |
| `check` | Every project | Aggregate read-only validation (formatting check, lint, typecheck, unused-code analysis, tests as the toolchain provides). Every dependency must also be read-only. |
| `test` | Every project | Runs the full test suite. |
| `test-affected base=<default-branch merge base>` | Every project | Runs only tests whose transitive inputs differ from `base` per [testing and coverage](../testing-and-coverage.md#set-up-affected-test-selection), prints the selection, and exits 0 with a message when none are affected. |
| `run *args` | Runnable projects | Runs the primary entrypoint, forwarding arguments. |
| `run-ai *args` | CLI applications | Runs the CLI with `AGENT=1`, forwarding arguments. |

- Name aggregate validation `check` (`just check` or `just <module> check`); never create `verify` or other aliases. Choose scoped recipes under [testing and coverage](../testing-and-coverage.md) rather than always running aggregate `check`, and expose test selection through recipes so focused runs preserve setup, cleanup, and exit status.
- Separate write recipes (`fmt`, `fix`) from read-only counterparts (`fmt-check`) so `check` never modifies files. Common optional recipes: `build` (place compiled/bundled binaries in gitignored `bin/`), `lint`, `typecheck`, `fmt`, `fmt-check`, `fix`, `dev`, `clean`. Language references may add required recipes (e.g., Go requires `fmt`).

### Applications With A Companion CLI

When the primary deliverable is an application or service and a CLI controls it, `run` builds and launches the application while the companion CLI uses `cli *args` (human mode) and `cli-ai *args` (`AGENT=1`). Document this mapping in `AGENTS.md`. Repositories whose primary deliverable is the CLI keep `run` and `run-ai`.

### Nested justfiles

Every subproject, package, library, app, service, or tool directory keeps its own `justfile` with the required recipes; the parent links each with `mod` and aggregates `check` and `test`.

- A `justfile` runs only commands and scripts belonging to its own directory. Reach a subproject only through `just <module> <recipe>` (or recipe dependencies)—never run a subproject's tools, scripts, entrypoints, or paths from the parent, even via `cd` or path arguments.
- If the parent needs an unexposed task, add the recipe to the subproject's `justfile` and call it from the parent.

Follow [Modular justfiles](../just/modular-justfiles.md) for naming, module declarations, working directories, and root orchestration.

## Distribution, Documentation, and Licensing

- **GitHub Releases only**: Ship prebuilt binaries via GitHub Releases using versioned archive names (e.g., `mytool_X.X.X_darwin_arm64.tar.gz`). Never require end users to build from source, and never use `gh` in installation instructions. A CLI built on `gh` documents `gh` login and runtime use under `# Setup`; any other CLI never mentions `gh` to end users. Place local compiled binaries in gitignored `bin/`.
- **README**: Owned by `docs-writer`. Before writing, restructuring, or reviewing a CLI `README.md`, load `docs-writer` and read `references/readme.md`, `references/readme-cli.md`, and `assets/readme-cli-template.md`. Do not restate README rules here or in project instructions.
- **Licensing**: Default to MIT attributed to `Alex Gorbatchev` (plus upstream copyright holders if a fork), or an upstream-compatible license when required by a fork.
