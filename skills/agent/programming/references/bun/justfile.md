# Bun justfile

Bun implementation of the [task automation contract](../cli/best-practices.md#task-automation-justfile). Read that contract first for the required recipes and the read-only `check` rule. Tool selection, the `unused` requirement, and tool invocation rules are in [Bun runtime: Linting & Formatting](runtime.md#linting--formatting); React projects replace the formatting and lint recipes as described in [Bun React Compiler](react-compiler.md#required-react-policy).

This TypeScript template requires Bun 1.5.0 or newer, installed `ts-unused` and `@types/bun` development dependencies, lint and format config files, a `tsconfig.json`, and behavioral tests. Formatting, lint, and type checking are Bun built-ins: install no `oxlint` or `oxfmt`, and keep `--no-script` so a `package.json` script of the same name does not run instead. Drop `run`, `run-ai`, and `build` for libraries without an executable. Replace `src/cli.ts` and `mytool` with the actual entrypoint and binary name.

```justfile
set dotenv-load := false

default:
    @just --list

# Run the CLI in human mode
run *args:
    bun src/cli.ts {{args}}

# Run the CLI in agent-facing mode
run-ai *args:
    AGENT=1 bun src/cli.ts {{args}}

# Compile a standalone binary into bin/
build:
    mkdir -p bin
    bun build --compile --outfile bin/mytool src/cli.ts

fmt:
    bun fmt --no-script

fmt-check:
    bun fmt --no-script --check

lint:
    bun lint --no-script --deny-warnings

fix:
    bun lint --no-script --fix
    bun fmt --no-script

typecheck:
    bun check --no-script

unused:
    bun run --bun ts-unused check tsconfig.json

test:
    bun test

# Validate without modifying files
check: fmt-check lint typecheck unused test
```

Scope these commands to the project's source and test directories when a repository contains unrelated assets or packages. `bun check` emits nothing: a build that emits JavaScript or declarations keeps `tsc`, with `typescript` as a development dependency.
