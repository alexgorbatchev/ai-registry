# README Contract

Single source of truth for `README.md` structure, tone, and content. Read this first, then the one matching variant:

- **CLI tools and terminal programs**: [readme-cli.md](readme-cli.md)
- **Libraries, packages, services, and applications**: [readme-library.md](readme-library.md)

Never restate these shared rules in a variant file, another skill, or a project.

## Authoring rules

- **Present-state only**: Describe what the project does today in present tense — never changelog, PR summary, or assistant narration. Ban phrases such as `now supports`, `recently added`, `this change adds`, `updated to support`, `used to`, `with this update`, `no longer requires`, and conversational filler.
- **Grounded in verified code**: Verify every command, flag, default, path, prerequisite, and version against manifests, source, and `--help` output; never infer a feature from a filename.
- **Audience and value first**: Opening paragraph (1–3 sentences) states what the project does, who it is for, and the problem it solves, with **no header above it**.
- **Copy-pasteable**: Commands and snippets run as written with realistic arguments and output.
- **Naming consistency**: Pick one canonical name from source, wrap it in backticks, and use it consistently (do not alternate between repo slug, package name, and command/import name).
- **No contributor guidance**: Build-from-source, test commands, and release procedures belong in `AGENTS.md` or contributor docs, not the README.
- **Editing existing READMEs**: Preserve working structure; delete stale text rather than appending corrections beneath it; rewrite surrounding prose in one present-tense voice leaving no trace of the edit.
- **UI screenshots**: Projects with a user interface (web, desktop, mobile, or TUI) include current screenshots in `README.md` showing the real interface with non-private data, recaptured via the project's screenshot task whenever visible UI changes (follow `programming` for capture tooling, inspection, and blind review).

## Section order

Use this exact order (sections marked `*` are specified by the variant):

1. **Intro paragraph** — 1–3 sentences, no header above it.
2. `# What It Does` — bulleted feature highlights, active voice, bold descriptive prefix per bullet.
3. `# How It Works` — plain-language user-facing walk-through.
4. `# How it Really Works` — same story in depth (exact casing).
5. `# Prerequisites` — external runtime requirements with links; omit if none. Published CLI tools omit this and use `# Setup` after `# Installation`.
6. `# Installation` `*`
7. `# Quick Start` `*`
8. `# Options & Flags` or `# Configuration` `*`
9. *Optional domain sections* (e.g., `# Supported Providers`, `# Advanced Usage`).
10. `# License` — always last, one line, linking `LICENSE`.

## The two `How It Works` sections

Both describe the **program**, never the codebase.

- `# How It Works`: plain-language walk-through from user input to output.
- `# How it Really Works`: deeper, **not more internal** — services called and payloads sent, files read/written and where, costs, work skipped, and observable trade-offs. Every bullet must be user-verifiable by running the program and must affect how users trust or use it. Never document frameworks, libraries, module/package layout, internal types, argument parsing, or DI. Cover only points that matter.

| Wrong (internal assembly) | Right (observable behavior) |
| :--- | :--- |
| Commands are built on Cobra with a subject-verb hierarchy (`db backup`, `db restore`). | Backups land in `$XDG_DATA_HOME/mytool/backups`, one file per run, and are never pruned automatically. |
| Uploads stream through backpressure-aware buffers in a worker pool. | An interrupted upload resumes from the last committed chunk, so a failed run never re-sends what arrived. |
| Responses are stored in a JSON envelope keyed by SHA-256 in `internal/cache`. | Files are matched by content across runs, so renaming a file still hits cache and is never billed twice. |
