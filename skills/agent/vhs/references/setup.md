# Setup, containers, and remote SSH rendering

## Dependencies

VHS requires `ffmpeg` (with encoders/filters for chosen formats), **`ttyd >= 1.7.2`**, and the platform default shell (`bash` on Unix, `cmd` on Windows) on `PATH` **even when `Set Shell` picks another shell**. A Chromium-compatible browser is managed via `go-rod`, which checks installed candidates and can auto-download one; do not invent VHS-specific browser-path flags or env vars.

## Containers

Official image `ghcr.io/charmbracelet/vhs` uses workdir `/vhs`:

```sh
docker run --rm -v "$PWD:/vhs" ghcr.io/charmbracelet/vhs demo.tape
```

- Resolve and pin the image digest for reproducible automation rather than assuming a release tag exists.
- Ensure target binaries match the container's Linux architecture and install required fonts in a derived image.
- If Chromium sandboxing fails in a container, verify the actual error before setting `VHS_NO_SANDBOX=1` (any nonempty value including `0` disables browser sandboxing only, not tape shell execution).

## Remote SSH rendering (`vhs serve`)

`vhs serve` listens on `localhost:1976` by default and reads tape content on SSH stdin **without a PTY**:

```sh
ssh -T -p 1976 localhost < demo.tape > demo.gif
```

- Executes in the server's environment; local binaries and relative files are not transferred.
- Stderr carries diagnostics; stdout carries only the single primary video slot (precedence: MP4 > WebM > GIF). Screenshot, text, and raw-frame outputs remain server-side. Check the SSH exit code and inspect the output file signature.
- Environment configuration: `VHS_HOST` (`localhost`), `VHS_PORT` (`1976`), `VHS_KEY_PATH` (default `.ssh/vhs_ed25519`), `VHS_AUTHORIZED_KEYS_PATH` (empty = **no key restriction**), and `VHS_UID`/`VHS_GID` (both default `0`; privilege drop is attempted only when both are nonzero and does not isolate filesystem or network). Supply authentication and OS/container isolation before binding beyond loopback.
- The hosted `vhs.charm.sh` endpoint is an external service; verify availability and obtain authorization before sending tapes or data.
