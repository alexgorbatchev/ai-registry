# Captures

`captures.mjs` exports the settings and one capture per entry. Comments in the template explain the settings; `node refresh.mjs --help` lists the commands.

## Requirements

- Node 22 or newer, and `ffmpeg` with `ffprobe` on `PATH`, built with `libwebp` and `libvpx-vp9`.
- Playwright and its Chromium for web pages. The script uses the project's own `playwright`, `@playwright/test`, or `playwright-core`. In a project without one, add it as a development dependency at the version the owner's other projects pin. In a project without JavaScript, put it in `glossary/package.json` and ignore `glossary/node_modules/`.
- Keep `"type": "module"` in `glossary/package.json`; the site and scripts need it when the project itself uses CommonJS.

## Fields of a capture

- `source`: path or paths of the files that implement the part. Required, and must exist. It stays out of the published page.
- `path`: page to open, relative to `url`. Defaults to `/`.
- `target`: selector of the part. The picture is the standard frame centred on it, or a larger one of the same shape if it doesn't fit. A part as wide as the window shrinks until its text is unreadable: photograph it in a narrower `viewport`, or aim at its most telling piece.
- `padding`: least space around the target, in CSS pixels. Defaults to 16.
- `spotlight: true`: outlines the target and dims everything else. Use it for a part that is hard to pick out of its surroundings.
- `prepare(page)`: brings the part into the state to show, before the picture is taken: open a menu, scroll, select a row.
- `viewport`, `context`: window size and Playwright context options for this capture. Settings of the same names apply to all captures. The defaults are 1280×800, the light color scheme, `en-US`, UTC, and reduced motion for stills only.
- `background`: color behind a picture that doesn't fill the frame.
- `quality`: 0–100 for lossy stills. Leave it unset for interfaces; set about 90 for photographs or painted canvases.
- `tolerance`: share of pixels that may differ before the media count as changed. Raise it only for a capture with noise that cannot be frozen.

For a clip, set `seconds` in the capture and `clip: true` in the entry, and give one of:

- `frame(page, t, target)`: draws the moment `t`, from 0 up to 1. Prefer it whenever the application can show a given time: every run is identical, and slow rendering cannot make it stutter. CSS and Web Animations can be stepped like this:

  ```js
  frame: (page, t) =>
    page.evaluate((ms) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = ms;
      }
    }, t * 1200),
  ```

- `act(page, target)`: performs the interaction in real time. Leave a moment of stillness at both ends so that the loop reads clearly, and finish before `seconds`.

`poster` picks the still shown before a clip plays, as a fraction of its length. Defaults to 0.75. Choose a moment that identifies the part without the movement.

## Repeatable, publishable data

- Photograph seeded or stubbed data. Use `setup(page)` with `page.route`, a demo account, or a fixture database. Never photograph a real account, and never put credentials in `captures.mjs`; read them from the environment.
- Freeze what changes between runs: `page.clock.setFixedTime` for dates, fixed seeds for generated content, and stubs for remote images and counters.
- A still is taken once two consecutive pictures match. If it never settles, find what moves and stop it in `prepare`, or record a clip.

## Other sources

`produce(directory)` replaces `path`, `target`, `prepare`, `frame`, and `act`. It writes a PNG, or a movie when `seconds` is set, into the given empty directory with the platform's own tool, and returns its path. The script fits it into the frame, converts it, and compares it. Use the project's existing way to render a scene without a desktop session; do not photograph the user's screen.

```js
T01: {
  source: "src/ui/status.rs",
  background: "#1e1e2e",
  async produce(directory) {
    const path = join(directory, "status.png");
    await run("cargo", ["run", "--example", "snapshot", "--", "status", path]);
    return path;
  },
},
```

`run` comes from `media.mjs`, `join` from `node:path`. For canvas or WebGL applications, prefer `frame` on a page that draws one effect at a time with the application's own rendering code. An entry isolated like that needs a `note` if it looks different in the application.
