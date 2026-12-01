# Importing images and Storybook screenshots

Pipeline for placing local images into Penpot through the plugin.

## Transport

`penpot.uploadMediaUrl` fetches from the Penpot server (which cannot reach localhost), and raw bytes do not scale through tool calls. Fetch from loopback in the user's browser instead:

1. Start [serve-assets.ts](../scripts/serve-assets.ts) in the background on the image directory (`bun scripts/serve-assets.ts --help` for usage and `.b64` protocol).
2. Test one short-timeout plugin fetch first. Recent Chrome holds HTTPS → `127.0.0.1` fetches until the user approves a "local network access" prompt, causing gateway timeouts; if the server logs no request, ask the user to approve the prompt in the Penpot tab and retry.
3. Plugin `fetch` exposes only `ok`, `status`, `statusText`, `url`, `text()`, and `json()` (no `arrayBuffer()` or `blob()`): fetch `<path>.b64`, decode, and upload via `penpot.uploadMediaData`.

## Plugin helpers

Install into `storage` once per session (reinstall after reconnect or file switch); set `storage.base` to the server URL:

```js
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LUT = new Uint8Array(128); for (let i = 0; i < 64; i++) LUT[A.charCodeAt(i)] = i;
storage.base = 'http://127.0.0.1:47831/';
storage.b64 = (s) => {
  s = s.replace(/[^A-Za-z0-9+/]/g, '');
  const n = s.length, out = new Uint8Array(Math.floor(n * 3 / 4)); let o = 0;
  for (let i = 0; i < n; i += 4) {
    const a = LUT[s.charCodeAt(i)], b = LUT[s.charCodeAt(i + 1)];
    const c = i + 2 < n ? LUT[s.charCodeAt(i + 2)] : 0, d = i + 3 < n ? LUT[s.charCodeAt(i + 3)] : 0;
    out[o++] = (a << 2) | (b >> 4);
    if (i + 2 < n) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (i + 3 < n) out[o++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, o);
};
storage.getJSON = async (path) => { const r = await fetch(storage.base + path); if (r.status !== 200) throw new Error('fetch ' + r.status + ' ' + path); return r.json(); };
storage.loadImage = async (path, name) => {
  const r = await fetch(storage.base + path + '.b64');
  if (r.status !== 200) throw new Error('fetch ' + r.status + ' ' + path);
  return penpot.uploadMediaData(name, storage.b64(await r.text()), 'image/png');
};
storage.imgs = storage.imgs || {};
```

- Upload in parallel batches of ~8, capped at a few dozen per call to stay under the ~30s gateway timeout. Cache results in `storage.imgs` keyed by path — re-uploading creates duplicate media objects, so check `storage.imgs` before retrying an interrupted call.
- Apply uploads as fills (`rect.fills = [{ fillOpacity: 1, fillImage: img }]`) on rectangles sized to logical dimensions (`pixel / scale`).
- Serve per-page payloads (names, paths, sizes, doc text) as JSON files under the served directory and fetch via `storage.getJSON` so tool calls stay small.

## Storybook screenshots

Build static Storybook first, then run [capture-storybook.ts](../scripts/capture-storybook.ts) from the **project directory** so it resolves the project's Playwright (`bun <skill-dir>/scripts/capture-storybook.ts --help` for flags, `--variant` syntax, cropping, manifest/failure files, and exit codes):

- Match `--variant` keys/values to the project's Storybook preview globals. Stories that force their own globals ignore variants; overlays with full-screen backdrops keep full-page dimensions.
- Trial with `--filter <regex>` before capturing a large catalog.

## Building reference boards

- Put reference boards in a separate unpublished file connected to the library (see [file split](reusable-library.md#file-split)).
- Follow the [Pencil showcase/spec layout](pencil-library.md#showcase-and-spec-boards) (one page per component with showcase board + spec board filled from project documentation, not invented descriptions), styled with the library's tokens/assets.
- Export one story board and spec board with `export_shape` and verify `fillImage` before generating the remaining pages.
