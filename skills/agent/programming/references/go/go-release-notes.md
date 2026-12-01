# Go Release Notes (Go 1.24+)

Recent language and tooling additions useful when choosing idioms, configuring CI/tooling, or updating `go.mod`. Day-to-day coding rules live in [Go conventions](conventions.md).

## Go 1.24 (Feb 2025)

- **Language**: Generic type aliases are fully supported.
- **Tooling**:
  - First-class module tool dependencies via `tool` directives in `go.mod`, `go get -tool`, and the `tool` meta-pattern (`go get tool`, `go install tool`); `go run` and `go tool` binaries are cached in the build cache.
  - `go build` embeds main-module VCS version info automatically (including `+dirty`).
  - `go build -json` / `go install -json` structured output; expanded `go test -json` build events.
  - `GOAUTH` for private module fetch authentication; `GODEBUG=toolchaintrace=1` for toolchain selection debugging; `GOCACHEPROG` graduated from experiment.
  - `#cgo noescape` and `#cgo nocallback` performance annotations.
  - `go vet` added the `tests` analyzer and improved `printf`, `buildtag`, and `copylock`.

## Go 1.25 (Aug 2025)

- **Runtime**: Default `GOMAXPROCS` adapts to Linux container CPU limits and updates periodically when limits change.
- **Tooling**:
  - `ignore` directive in `go.mod` excludes directories from package pattern matching; `work` package pattern targets all workspace/main-module packages.
  - `go` no longer auto-adds a `toolchain` line when updating `go` lines in `go.mod` / `go.work`.
  - `go build -asan` enables leak detection at process exit by default; auxiliary tools are built on demand by `go tool`.
  - `go version -m -json` (machine-readable build info) and `go doc -http` (local doc server).
  - `go vet` added `waitgroup` and `hostport` analyzers.

## Go 1.26 (Feb 2026)

- **Language**:
  - Built-in `new(expr)` accepts expressions for inline pointer initialization (e.g., `new(yearsSince(born))`).
  - Generic types may self-reference in type parameter constraints (e.g., `type Adder[A Adder[A]] interface { ... }`).
- **Tooling**:
  - `go fix` rewritten as an analyzer-based modernizer hub with `//go:fix inline` support.
  - `go mod init` defaults new modules to an older, broadly compatible `go` version line (raise it explicitly to `go 1.26+`).
  - `cmd/doc` and `go tool doc` were removed; use `go doc`.
  - `pprof -http` defaults to flame graph view.
