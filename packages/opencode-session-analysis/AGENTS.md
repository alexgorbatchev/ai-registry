# OpenCode Session Analysis Package

This package provides tools and CLI commands for analyzing OpenCode session logs and skill usage.

## Commands

- Test: `just session-analysis test` from the repository root, or `just test` in this package
- Fixture lifecycle: import `factory_testDirectory` from `./fixtures` so each fixture registers cleanup immediately. The preload owns the run root and redirects `TMPDIR`; the test recipe uses registry-cli’s shared supervisor to stop child processes and remove scratch on failure, timeout, or interruption. Tests share the registry-cli fixture implementation, while the package’s TypeScript configuration remains non-emitting.
- Validate: `just session-analysis check` (`bun fmt` and `bun lint` checks, `bun check`, ts-unused, CLI help smoke run, tests); `just session-analysis fix` applies formatting and lint fixes

## Boundaries & Quality Rules

- For executable behavior changes, follow the root testing and coverage policy in [Commands and validation](../../AGENTS.md#commands-and-validation); it applies to this package's non-test source.
