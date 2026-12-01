# WebGPU

Capturing and testing WebGPU pages (`three.js WebGPURenderer`, Babylon.js, raw WebGPU). Without `--webgpu`, pages load and screenshot cleanly with a black canvas.

## Launch preset and platform matrix

`--webgpu` (`AGENT_BROWSER_WEBGPU=1`, or `"webgpu": true` in `~/.agent-browser/config.json` / `--config`) adds `--enable-unsafe-webgpu` everywhere and SwiftShader software Vulkan flags on Linux (no GPU required).

| Platform | Headless WebGPU render/readback | WebGPU canvas screenshots |
| --- | --- | --- |
| macOS | Works (Metal) | Works headless |
| Windows | Works (D3D) | **Headless captures black** — run `--headed` in a logged-in interactive desktop session (not SSH/Session 0; e.g., `schtasks /IT`) |
| Linux | Works (SwiftShader Vulkan) | **Headless unsupported upstream** — add `--headed` (auto-starts Xvfb when `DISPLAY` is unset) |

The Windows/Linux screenshot gap is an upstream headless-Chrome presentation limitation — no flag combination fixes headless canvas capture. Rendering, `eval` offscreen readbacks, and compute work headless everywhere.

## Linux, containers, and hardware Vulkan

- On displayless Linux, `--headed` automatically starts a private Xvfb display when `xvfb` is installed and tears it down with the browser (`AGENT_BROWSER_NO_XVFB=1` opts out). **Never wrap `agent-browser` in `xvfb-run`**: it kills the display when the CLI exits while the browser daemon keeps running.
- SwiftShader Vulkan requires system packages `libvulkan1` and `mesa-vulkan-drivers` (plus `xvfb` and `xauth` for `--headed` screenshots). Without them, `requestAdapter()` returns `null` or fails with `A valid external Instance reference no longer exists`.
- On ARM64 Linux (no Chrome for Testing builds), use system Chromium via `AGENT_BROWSER_EXECUTABLE_PATH=/usr/bin/chromium`.
- To prefer a real Linux Vulkan GPU over SwiftShader, override **both** driver and adapter (the preset pins `--use-vulkan=swiftshader`, so overriding only the adapter still enumerates SwiftShader):

  ```bash
  agent-browser --webgpu --args "--use-vulkan=native,--use-webgpu-adapter=default" open <url>
  ```

## Pipeline verification

- `agent-browser doctor --webgpu` probes offscreen WebGPU render + pixel readback (reporting the adapter) and headless screenshot capture (expected to fail headless on Linux/Windows).
- `agent-browser doctor --webgpu --headed` validates the capture path (using auto-Xvfb on displayless Linux).

## Silent failure traps

- **Secure contexts only**: `navigator.gpu` is `undefined` on plain `http://` LAN addresses and `data:` URLs regardless of flags; use `https://`, `http://localhost`, or `file://`.
- **Async init and silent WebGL2 fallback**: screenshotting at `load` captures a blank canvas without error. Wait for an app-ready flag or two `requestAnimationFrame` ticks (`eval "new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))"`). Three.js `WebGPURenderer` silently falls back to WebGL2 when no adapter is available; verify with `eval "document.querySelector('canvas').getContext('webgpu') ? 'webgpu' : 'webgl-fallback'"`.
- **Pixel readback inside `eval`**: never read back via `drawImage(webgpuCanvas)` (timing-dependent; reads transparent black on Windows). Render to an offscreen `GPUTexture` (`RENDER_ATTACHMENT | COPY_SRC`), `copyTextureToBuffer`, and `mapAsync`.
- **Performance**: SwiftShader is CPU-rasterized (single-digit FPS on heavy scenes) — fine for screenshots; use hardware Vulkan/Metal/D3D for smooth video recording.
