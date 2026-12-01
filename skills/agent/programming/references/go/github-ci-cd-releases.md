# Go CI/CD & Versioned Releases

## Templates & Action Pinning

Start from the checked-in templates instead of writing workflow YAML from scratch, replacing every `replace-with-*` placeholder before adoption:

- [github-actions-ci.yml](./github-actions-ci.yml) — baseline CI workflow
- [github-actions-release.yml](./github-actions-release.yml) — CI and tag-triggered release workflow
- [goreleaser.yml](./goreleaser.yml) — baseline GoReleaser config

Before copying or updating a workflow, query each action's upstream latest stable release and read its release notes and `action.yml`. Use the latest stable major tag, verify runner requirements and inputs, and exclude prereleases. Do not assume checked-in template versions are current or silence deprecated-runtime warnings with environment overrides.

## CI & Linting

- Apply [impact-based selection and timing](../testing-and-coverage.md) to local and CI recipes. The templates show whole-module validation; adapt selection to actual inputs and dependent packages with a conservative unknown-impact fallback, and avoid a separate duplicate `go build` when selected checks already establish compilation.
- For whole-module validation, run `just check` (see [Go justfile](justfile.md)) using `extractions/setup-just` and `golangci/golangci-lint-action` with an explicit `version` and `install-only: true`.
- **Pin `golangci-lint` explicitly (exception to `go.mod` `tool` directives)**: upstream recommends binary/action installation and warns `go install` / `tool` directive builds are not guaranteed. Pin `version` in `golangci-lint-action` for CI, and use a pinned binary install path or vendored bootstrap locally — never leave the version implicit.

## Tagged Releases & GoReleaser

- Prefer GoReleaser for multi-platform binary releases, starting from [github-actions-release.yml](./github-actions-release.yml) and [goreleaser.yml](./goreleaser.yml) (archives + `checksums.txt`, `fetch-depth: 0`, `permissions.contents: write`). Expand permissions only intentionally (e.g., signing, SBOM, provenance).
- Gate releases strictly on annotated `v*` tags (`git tag -a`, which GoReleaser uses for changelog and release metadata) after CI passes (`needs: [check]`). Never trigger production releases from arbitrary branch pushes.
- Follow [Release policy](../releases.md) for publication authorization, release notes, and tag safeguards (never silently replace an existing tag; if an unpublished release pipeline fails, confirm nothing was published before removing and re-creating a tag).

## Version Metadata & Pre-Tag Gate

Choose one strategy explicitly:

- **CLIs exposing `--version` (required)**: inject `var version = "dev"` via GoReleaser `ldflags` (`-s -w -X main.version={{.Version}}`). Verify a release-equivalent binary reports only the raw tag version per [Go CLI](cli.md) — never `dev`.
- **Binaries without `--version`**: rely on Go 1.24+ embedded main-module VCS metadata (`runtime/debug`), pass `-buildvcs=false` only for a concrete reason, and document that only embedded build metadata is present rather than claiming `--version` parity.

Before creating and pushing the release tag:

1. Confirm CI is green on the target commit and `.goreleaser.yml` matches the version strategy with all placeholders replaced.
2. For CLIs with `--version`, build a release-equivalent binary and verify `--version` prints the expected tag value.
3. Ship only when archive/file names, the GitHub Release tag, and runtime `--version` output all match the tag.
