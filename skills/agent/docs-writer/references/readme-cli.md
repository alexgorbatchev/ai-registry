# CLI README Variant

Read [readme.md](readme.md) first. Template: [readme-cli-template.md](../assets/readme-cli-template.md).

## Formatting

Format `# How It Works`, `# How it Really Works`, and `# Setup` strictly as `-` bulleted lists.

## `# How it Really Works`

Cover terminal-observable behavior: files read/written (config, cache, state, output), external binaries or services invoked, run cost, work skipped on repeat runs, stdout vs stderr separation, exit-code meanings, and dual-mode output (`AGENT=1`) when supported.

## `# Installation` (GitHub Releases only)

- Document downloading a prebuilt binary from GitHub Releases: one sentence linking the latest release page for the user's platform, followed by a single macOS `curl` / `tar` example.
- Release archive names include the version (e.g., `mytool_X.X.X_darwin_arm64.tar.gz`).
- Never use `gh release download` or any `gh` CLI command in installation instructions.
- Never instruct end users to clone and build (`cargo build`, `go build`, `bun build`, `make`, etc.).

## `# Setup`

For published CLI tools, omit `# Prerequisites`; place `# Installation` first, then optional `# Setup`, then `# Quick Start`.

- List only runtime requirements of the published artifact (credentials, accounts, external binaries/runtimes), linked with which operation needs each and how to configure it. Omit when no runtime setup is needed.
- Never list compilers, SDKs, task runners, or test tools used only to build/develop the project, and do not infer runtime requirements from the implementation language. Put development prerequisites in `AGENTS.md` or contributor docs.
- Never list `gh` as an installation prerequisite; list it in `# Setup` only when the tool itself invokes `gh` at runtime.

## `# Quick Start`

Minimal copy-pasteable shell invocations in new-user order, with a realistic `Sample Output:` block matching real formatting for at least the primary command.

## `# Options & Flags`

Use this exact column format:

```markdown
| Flag | Short | Default | Description |
| :--- | :--- | :--- | :--- |
| `--config <path>` | `-c` | `~/.config/mytool.json` | Path to custom configuration file |
```

List global flags first. Give each subcommand with its own flags a separate table under a `` `mytool <subcommand>` `` label. Defaults must match the source code, not help prose.
