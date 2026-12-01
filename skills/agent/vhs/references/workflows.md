# Golden tests, CI, and publication

## Golden integration tests

`Output artifacts/actual.ascii` (or `.txt`/`.test`) writes terminal buffer rows after each visible command with separators — not continuous output, process exit status, colors, pixels, or an automatic diff.

- Wait immediately after async commands so the snapshot at `Enter` is not captured before output arrives.
- Run separate `vhs` processes for separate golden outputs — v0.12.1's snapshot writer is process-global.
- Keep target output within initial buffer rows (or clear/reset) due to the `Wait+Screen`/buffer scrollback quirk.
- Stabilize timestamps, random values, paths, locale, font, and geometry at the fixture/application level. Render to an actual file separate from the approved baseline, compare with `diff -u` (fail CI on differences), assert exit codes outside VHS when required, and verify the test fails on a real regression. Never normalize away substantive regressions or auto-regenerate baselines during test runs.

## CI

- `charmbracelet/vhs-action` inputs: `version` (default `latest`), `path`, `token`, and `install-fonts` (string `'false'`/`'true'`; does not guarantee arbitrary fonts — explicitly install required custom fonts).
- Pin the action to a verified commit SHA (never `@main`), set `version` explicitly, install/build the target binary and fixtures beforehand, preserve stderr on failure, and inspect outputs even on exit 0.
- Treat asset-only updates and baseline changes as reviewable changes; avoid unattended external publication or automatic commits unless requested.

## GIF publication

Publishing (`vhs publish <file.gif>`, `vhs <file> --publish`, or `VHS_PUBLISH=true`) requires explicit user authorization and a lowercase `.gif`. It creates/uses an Ed25519 key and `known_hosts` in VHS's user data directory and uploads over SSH port 22 to `ghost.charm.sh` (TOFU; rejects changed host keys — never disable host-key checks). Report the returned URL and confirm the file was uploaded; do not publish merely to obtain an embed URL.
