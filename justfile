mod registry-cli 'packages/registry-cli/justfile'
mod template-resolver 'packages/template-resolver/justfile'
mod session-analysis 'packages/opencode-session-analysis/justfile'
mod disk-cleanup 'skills/user/disk-cleanup/justfile'
mod claude-code-hooks 'harnesses/claude-code/hooks/justfile'
mod ux-flow-redesign 'skills/agent/ux-flow-redesign/justfile'
mod ux-flow-implementation 'skills/agent/ux-flow-implementation/justfile'
mod cpu-mem-debugging 'skills/agent/cpu-mem-debugging/justfile'
mod ui-glossary 'skills/agent/ui-glossary/justfile'

# List available commands
default:
    @just --list --list-submodules

# Install dependencies and point Git at the checked-in hooks
setup:
    bun install
    just registry-cli install-git-hooks

# Type check every TypeScript source in the repository
typecheck:
    bun check --no-script -p tsconfig.json

# Type check, then build generated harness outputs; pass -y to confirm prompts
[positional-arguments]
build *args: typecheck
    just registry-cli build "$@"

# Refresh enabled system prompt injectors, optionally selecting names
[positional-arguments]
refresh *args:
    @just registry-cli refresh "$@"

# Install dependencies, build, and apply generated outputs to harness homes
[positional-arguments]
bootstrap *args:
    just registry-cli bootstrap "$@"

# Validate the bootstrap flow against .tmp/bootstrap-smoke/
bootstrap-smoke:
    just registry-cli bootstrap-smoke

# Pull, bootstrap, and push under the scheduled-update lock
scheduled-update:
    just registry-cli scheduled-update

# Refresh the checked-in OpenCode docs snapshot
sync-opencode-docs:
    just registry-cli sync-opencode-docs

# Vendor an external skill: just skills-add 'npx skills add <source> --skill <name>'
[positional-arguments]
skills-add *args:
    just registry-cli skills-add "$@"

# List the skills the Skills CLI finds in this repository
skills-list:
    npx skills add . --list

# Refresh vendored external skills, then rebuild
skills-update:
    just registry-cli skills-update
    just build

# Run a recipe in every tool overlay whose justfile defines it, such as `just tools test`
[positional-arguments]
tools recipe:
    #!/usr/bin/env bash
    set -euo pipefail
    for justfile in tools/*/justfile; do
      [[ -e "$justfile" ]] || continue
      if just --justfile "$justfile" --summary | tr ' ' '\n' | grep -qxF "$1"; then
        just --justfile "$justfile" --working-directory "${justfile%/justfile}" "$1"
      fi
    done

# Run the registry CLI, Claude Code hooks and tool overlay coverage gates
coverage:
    just registry-cli coverage
    just claude-code-hooks coverage
    just tools coverage

# Run every package's tests
test:
    just registry-cli test
    just template-resolver test
    just session-analysis test
    just disk-cleanup test
    just claude-code-hooks test
    just ux-flow-redesign test
    just ux-flow-implementation test
    just cpu-mem-debugging test
    just ui-glossary test
    just tools test

# Apply formatting in every package
fmt:
    just registry-cli fmt
    just template-resolver fmt
    just session-analysis fmt
    just disk-cleanup fmt
    just claude-code-hooks fmt
    just ux-flow-redesign fmt
    just ux-flow-implementation fmt
    just cpu-mem-debugging fmt
    just ui-glossary fmt
    just tools fmt

# Apply lint fixes and formatting in every package
fix:
    just registry-cli fix
    just template-resolver fix
    just session-analysis fix
    just disk-cleanup fix
    just claude-code-hooks fix
    just ux-flow-redesign fix
    just ux-flow-implementation fix
    just cpu-mem-debugging fix
    just ui-glossary fix
    just tools fix

# Validate without modifying source files
check: typecheck
    just registry-cli check
    just template-resolver check
    just session-analysis check
    just disk-cleanup check
    just claude-code-hooks check
    just ux-flow-redesign check
    just ux-flow-implementation check
    just cpu-mem-debugging check
    just ui-glossary check
    just tools check

# Validate this repository's .cronrc
cron-check:
    cron-person dir check .

# Show authorization and tasks for this repository
cron-status:
    cron-person dir status .

# Preview the managed crontab for all authorized directories
cron-show:
    cron-person crontab show

# Authorize this repository's current .cronrc and install the schedule
cron-enable: cron-check
    cron-person allow .
    cron-person crontab sync

# Refresh the managed crontab without changing authorization
cron-sync:
    cron-person crontab sync

# Revoke this repository's authorization and remove its scheduled tasks
cron-disable:
    cron-person deny .
    cron-person crontab sync

# Print the latest scheduled-update output
cron-logs:
    tail -n 100 .state/scheduled-update.log

# Evaluate shared communication instructions against synthetic reply cases
[positional-arguments]
reply-eval *args:
    uv run --no-project python docs/internal/references/reply-eval/run.py "$@"

# Check the reply graders offline
reply-eval-test:
    uv run --no-project python -B -m unittest discover -s docs/internal/references/reply-eval -p 'test_*.py'

# Render all recorded reply trials as an offline HTML report
reply-eval-report:
    uv run --no-project python docs/internal/references/reply-eval/render_report.py

# Remove ignored, reinstallable outputs and expired scratch files
clean:
    #!/bin/sh
    set -eu
    git config --no-includes --file .cleanup --list >/dev/null
    targets=$(git config --no-includes --file .cleanup --get-all clean.path) || test "$?" -eq 1
    printf '%s\n' "$targets" | while IFS= read -r target; do
        case "$target" in
            '') continue ;;
            /*|../*|*/../*|*/..|..|.|./*|*/./*) exit 1 ;;
            */) [ -d "$target" ] && [ ! -L "${target%/}" ] || continue ;;
            *) [ -f "$target" ] && [ ! -L "$target" ] || continue ;;
        esac
        git --literal-pathspecs clean -fdX -- "$target"
    done
    if [ -d .tmp ] && [ ! -L .tmp ] && git check-ignore -q -- .tmp/; then
        find .tmp -xdev -mindepth 1 -maxdepth 1 -type f -mtime +0 -ctime +0 \
            -exec git --literal-pathspecs clean -fX -- {} +
    fi
