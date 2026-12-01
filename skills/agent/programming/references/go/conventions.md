# Go Conventions & Project Setup

## Project Setup & Layout

- Provision new Go CLIs and libraries with `go-scaffold` (available in `$PATH`).
- Target the latest stable Go toolchain: declare `go 1.26` or higher in `go.mod`. Because Go 1.26's `go mod init` defaults to an older compatible version, raise the `go` line explicitly.
- Place executable entrypoints at `cmd/<app-name>/main.go` and build binaries strictly into `bin/<app-name>` (never `bin/app`, repo root, or source directories). Git-ignore `/bin/`, `*.test`, `*.out`, and `*.prof`; never commit compiled binaries.
- Organize packages under `internal/` by domain responsibility (`order/`, `product/`), never by technical layer (`models/`, `services/`, `repositories/`). Avoid catch-all `util`, `common`, or `helpers` packages.
- Declare repository dev/build tools with `tool` directives in `go.mod` (Go 1.24+) rather than `tools.go` blank imports. Exception: pin `golangci-lint` via its official binary/action installer (see [Go CI and releases](github-ci-cd-releases.md)).
- Follow XDG Base Directory conventions (`$XDG_CONFIG_HOME`, `$XDG_DATA_HOME`, `$XDG_CACHE_HOME`, `$XDG_STATE_HOME`) for user files unless overridden by requirements or CLI flags. Check the explicit `XDG_*_HOME` environment variable before falling back to `os.UserConfigDir()` / `os.UserCacheDir()`, which ignore XDG variables on macOS.
- Automate tasks with [Go justfile](justfile.md). For CLI applications, follow [Go CLI](cli.md).

## Design & Idioms

- **DRY threshold**: Extract duplicated logic (3+ lines) on the second occurrence rather than waiting for a third.
- **No mock-only interfaces**: Define interfaces at the consumer only when 2+ production implementations exist or a package boundary genuinely requires decoupling. Never create a 1:1 mirror interface for a single concrete struct solely to mock it in tests — test against real implementations (`httptest.NewServer`, `t.TempDir()`, in-memory SQLite, `testcontainers-go`, real structs with test config, or lightweight fakes).
- **Parameter & call-site ordering**:
  - Prefer an options struct once a function grows past 3–4 parameters.
  - In APIs you control, put callback parameters last (sizes, flags, and state before the callback) and ordinary arguments before multiline composite literals so nothing dangles after a closing brace (`}, status)`).
  - When a call needs both a composite literal and a callback, bind the literal to a local variable and keep the callback last. Do not compress a multiline expression onto one line merely to hide trailing arguments.
  - Never reorder an external API's signature; when a fixed signature leaves trailing arguments after a multiline expression, bind that expression to a named local before the call.

  ```go
  // GOOD — state before callback; ordinary argument before multiline struct literal
  cmd.Header(3, status, func(c *frame.Canvas, s frame.Snapshot) {
      c.Fill(header)
  })
  Configure(enabled, Options{
      Foreground: White,
      Background: Red,
  })
  ```

- **Modern runtime & tooling**: Do not hardcode `GOMAXPROCS` unless profiling justifies it (Go 1.25+ adjusts automatically to Linux container CPU limits). Consider `go fix` (Go 1.26+ modernizer) when upgrading older idioms; see [Go release notes](go-release-notes.md) for Go 1.24–1.26 additions.

## Dependencies & Library Selection

Before introducing new third-party functionality:

1. Research established, maintained Go libraries solving the problem.
2. Rank candidates by maturity and adoption (GitHub stars, commit activity, release cadence, issue turnaround, adoption).
3. Present ranked candidates with GitHub URLs, feature summaries, and adoption metrics, and let the user select before writing code or adding imports.

### Mandatory Libraries

- **CLI applications**: `github.com/spf13/cobra` + `github.com/alexgorbatchev/cobra-help-tree/v4` (never stdlib `flag` or custom `os.Args` parsers; see [Go CLI](cli.md)).
- **LLM completions & AI workflows**: `github.com/mozilla-ai/any-llm-go` for completions, chat streaming, embeddings, tool calling, reasoning, and provider switching.
- **Containerized integration tests**: `github.com/testcontainers/testcontainers-go`.

### Standard Library Over Third-Party

Do not add third-party packages when Go's standard library suffices:

| Avoid | Use stdlib |
| --- | --- |
| `gorilla/mux`, `chi` (basic routing) | `net/http.ServeMux` (Go 1.22+ patterns) |
| `logrus`, `zap` (basic logging) | `log/slog` |
| `testify` | `testing` + table-driven tests |
| UUID libraries (simple IDs) | `crypto/rand` + hex formatting |
| Config libraries (basic envs) | `os.Getenv` + typed struct |
