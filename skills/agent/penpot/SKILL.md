---
name: penpot
description: Use when reading, creating, organizing, or reviewing Penpot designs through the Penpot MCP plugin, including design-system libraries, design tokens, library colors, typographies, components, variants, pages, boards, image or Storybook screenshot import, exporting shapes, and mirroring another Penpot file's asset organization.
author: alexgorbatchev
metadata:
  created_on: 2026-11-12 16:45
  last_modified: 2026-12-01 10:58
  status: current
---

## Connect and orient

1. Read the server's high-level overview tool once per session before writing plugin code. Check unfamiliar types and members with `penpot_api_info` instead of guessing.
2. Before any write, run a read-only probe returning `penpot.currentFile` (id, name), current page, `penpotUtils.getPages()`, local library counts (colors, typographies, components, token sets), and `penpot.library.connected` names and IDs. Match `file-id=` against any workspace URL the user gave.
3. The plugin acts only on the browser tab where the user connected it; tools cannot open workspace URLs. If the wrong file is connected, ask the user to switch and reconnect, then probe again.
4. A linked library in `penpot.library.connected` can return empty colors, components, and tokens when unpublished or unloaded, and `availableLibraries()` can be empty. Treat empty linked-library contents as unknown and ask the user to connect to the library's own file to inspect it.
5. On suspended-tab / missing-heartbeat or disconnected errors, ask the user to focus the tab or reconnect before retrying (background tabs throttle timers). If heartbeats stay missing after focusing, a long-running script wedged the plugin: ask the user to reload and reconnect, then reinstall `storage` helpers and re-read state.

## Work across files

- Work on one connected file at a time. When using one file as a reference for another, extract needed data to a local file before switching — conversation context can compact and `storage` does not survive file switches.
- Do not modify a reference or library file unless requested.

## Run plugin code

- Batch related reads or writes into one `execute_code` call and return only needed data (do not also log returned data). Gateways time out after ~30s, so split long work and fetch large payloads via loopback (see [image import](references/image-import.md)) instead of pasting them into calls.
- When an MCP gateway pauses a call for approval, show it to the user and resume it only when authorized; resume the paused request rather than rerunning, because partial writes are not rolled back.
- Store session helpers and intermediate state in `storage`; reinstall after file switches or reconnects.
- The plugin sandbox's `eval` is indirect and cannot see call-local bindings like `storage`. Define helpers from complete source or bind explicitly: `new Function('storage', 'penpot', 'penpotUtils', 'return (' + source + ')')(storage, penpot, penpotUtils)`.
- For work that cannot split under ~30s (e.g. waiting for layout), start the async task unawaited, store result/error in `storage`, and poll with short calls while the user keeps the Penpot tab visible.
- Make writes idempotent (read existing assets, update matches by group path and name). After any failed, interrupted, or timed-out write, re-read file state before retrying.

## Plan the library

Before creating or reorganizing reusable assets, read [reusable library structure](references/reusable-library.md) and propose the file split, source of truth, and naming when the file does not already follow it. Confirm before deleting existing duplicate library colors/typographies (user-visible assets), keep reference screenshots in a separate connected unpublished file, and inform the user when "Set as tokens source" or its disabled token import affects their setup.

## Build library assets

- Use the authoritative source (theme CSS, token files, component code) — never sample colors from screenshots or invent missing values.
- For code-generated assets, record build provenance (`{repo, sha, dirty}`) via `setSharedPluginData(namespace, 'source', value)` on each component/board plus a summary on `penpot.currentFile`, using the actual build revision (prebuilt Storybook may lag `HEAD`) and counting uncommitted changes. When backfilling, establish revision from evidence (build times, reflog) and record how.
- Convert CSS colors with [css-color-to-penpot.ts](scripts/css-color-to-penpot.ts) (`bun scripts/css-color-to-penpot.ts --help` for syntax and output). Library colors take uppercase `#RRGGBB` + separate opacity; color tokens take `#RRGGBB` or `rgba(r, g, b, a)`. Turn source aliases into token references (e.g. `{color.border}`); for runtime expressions like `color-mix(..., transparent)`, compute only when exact (percentage mixed with `transparent` = that color at that opacity), otherwise list as skipped with reason.
- Create token sets in precedence order and create target sets/tokens before tokens referencing them (`addToken` rejects unresolved references with `invalid-token-value`); activate a theme after creating its sets.
- Penpot shadow tokens reject negative spread: report the value and ask whether to omit or approximate — never silently clamp.
- Apply `fontFamilies` tokens with `shape.applyToken(token)` and **no** properties argument (passing `['fontFamilies']` fails with `"should be a set of strings"`); verify binding in `shape.tokens`.
- Use only fonts named by the source. Verify exact `name` and `fontId` via `penpot.fonts.findByName()` (lookup can return near matches like Tight or Condensed). Skip system font stacks (e.g. `system-ui`) and report the gap; never substitute stand-in fonts.
- Follow the user's requested organization. For Penpot's Pencil design system, read [Pencil library organization](references/pencil-library.md) first; copy the structure, not its defects.
- Encode runtime variant axes (mode, preset, density) as token sets and theme groups; without tokens, share one group-path scheme across every asset type.
- Build components as flex/grid boards with semantic layer names before creating the component; group variants with `penpotUtils.createVariantContainer()`. When matching rendered geometry, bind padding/gaps to spacing tokens, hug content where the source does, compare laid-out child positions, and keep (and report) absolute positioning where flex cannot reproduce transforms, grid placement, or wrapping.
- For local images or Storybook screenshots, read [image import](references/image-import.md).

## Verify and report

1. Re-read the library and compare against the source inventory (every value once, matching group path, hex, opacity, references, no leftover duplicates); hash sorted joined values in plugin code and locally for large inventories.
2. Export changed boards or main components as PNG and inspect visually before reporting visual work complete. When `export_shape` output cannot be viewed, start [receive-exports.ts](scripts/receive-exports.ts) (`--help` for usage), POST from plugin code, and inspect the saved PNG:

   ```js
   const bytes = await shape.export({ type: 'png', scale: 2 });
   let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
   await fetch('http://127.0.0.1:47832/?name=' + encodeURIComponent(file), { method: 'POST', body: 'b64:' + btoa(bin) });
   ```

   Check `fillImage` on image rectangles when exports are too small to judge. Some self-hosted exporters fall back on web fonts: if rendered text disagrees with shape data, verify `fontId`, `fontFamily`, `fontVariantId`, and `tokens`, and report the exporter limitation instead of changing fonts.
3. Report what was created or updated, what was skipped and why, and any open user decisions.
