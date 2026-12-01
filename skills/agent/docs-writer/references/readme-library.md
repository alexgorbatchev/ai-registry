# Library & Service README Variant

Read [readme.md](readme.md) first. Template: [readme-library-template.md](../assets/readme-library-template.md).

## Formatting

`# What It Does` is a bulleted list. `# How It Works` and `# How it Really Works` use bullets or short numbered steps, kept consistent with each other.

## `# How it Really Works`

Cover consumer-observable behavior: network/filesystem access, in-memory state or caching between calls, concurrency safety, blocking vs async calls, failure/throw contract, environment variables read, import-time vs call-time behavior, peer dependencies, and supported runtime/platform versions.

## `# Prerequisites`

Bulleted list of runtime requirements the consumer must already provide (runtime + minimum version, peer dependencies, reachable services/DBs, env credentials). Omit when the package manager handles everything.

## `# Installation`

Single copy-pasteable command for the canonical package manager first; add alternatives only if genuinely supported. Never tell consumers to clone the repository.

## `# Quick Start`

Smallest complete runnable example in the target language (import, construct, call, result) working against a default installation. Add 1–2 labeled follow-up examples only for materially different usage.

## `# API` and `# Configuration`

Replace `# Options & Flags` with whichever applies.

- `# API` (small surface): table with columns `Export | Signature | Description`.
- `# API` (large surface): `###` subsection per entry point with signature, parameters, return value, and throws; link generated API docs instead of transcribing every type.
- `# Configuration`: table covering options and environment variables:

```markdown
| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `timeout` | `number` | `30000` | Milliseconds before a request is abandoned |
| `MYLIB_API_KEY` | env | none | Credential read at client construction |
```

## `# Compatibility` (optional)

Include when consumers need supported runtime/platform versions, versioning policy, and major-bump semantics — factual current state, not a migration guide or changelog.
