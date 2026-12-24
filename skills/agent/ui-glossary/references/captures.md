# Captures

`captures.mjs` exports the settings and one capture per entry. Comments in the template explain the settings; `node refresh.mjs --help` lists the commands.

Contents: [Requirements](#requirements), [Fields of a capture](#fields-of-a-capture), [Settings beside the captures](#settings-beside-the-captures), [Repeatable, publishable data](#repeatable-publishable-data), [GPUI applications](#gpui-applications), [Other sources](#other-sources).

## Requirements

- Node 22 or newer, and `ffmpeg` 5.1 or newer with `ffprobe` on `PATH`, built with `libwebp` and `libvpx-vp9`.
- Playwright and its Chromium, for web pages only. The script uses the project's own `playwright`, `@playwright/test`, or `playwright-core`. In a project without one, add it as a development dependency at the version the owner's other projects pin. In a project without JavaScript, put it in `glossary/package.json` and ignore `glossary/node_modules/`.
- `agent-snip` 1.4 or newer, for clips of native windows and Android devices only.
- Keep `"type": "module"` in `glossary/package.json`; the site and scripts need it when the project itself uses CommonJS.

## Fields of a capture

- `source`: where the code of the part is, as one or several `path#text`. `text` is a piece of the one line where that code starts, such as `src/ui.rs#fn speed_control` or `src/app.css#.toolbar {`. The block that starts there counts: every following line that is indented deeper or closes it. `path` alone means the whole file, which suits a file that holds just this part. The offline check fails once that code changes, until the entry is photographed again. It stays out of the published page.
- `path`: page to open, relative to `url`. Defaults to `/`.
- `target`: selector of the part. The picture is the standard frame centred on it, or a larger one of the same shape if it doesn't fit. A part as wide as the window shrinks until its text is unreadable: photograph it in a narrower `viewport`, or aim at its most telling piece.
- `padding`: least space around the target, in CSS pixels. Defaults to 16.
- `spotlight: true`: outlines the target and dims everything else. Use it whenever the picture also shows another entry's part, or the target fills less than about half of the frame. Leave it out for dialogs, whole screens, and clips. The outline must hold the named part and no other entry's part.
- `prepare(page)`: brings the part into the state to show, before the picture is taken: open a menu, scroll, select a row.
- `viewport`, `context`: window size and Playwright context options for this capture. Settings of the same names apply to all captures. The defaults are 1280×800, the light color scheme, `en-US`, UTC, and reduced motion for stills only.
- `background`: color behind a picture that doesn't fill the frame.
- `quality`: 0–100 for lossy stills. Leave it unset for interfaces; set about 90 for photographs or painted canvases.
- `tolerance`: share of pixels that may differ before the media count as changed. Fix text that differs in each run in the fixture instead: a set clock, key, process ID, and directory. Use `tolerance` only when that is impossible, and never above 0.002: a changed title can be under 0.005.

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

A recording of `act` counts as changed only when two attempts look alike, and never for starting up to a second sooner or later, so one that differs every time fails. Free the machine and try again, or draw the clip with `frame`.

## Settings beside the captures

- `shared`: code behind every picture, such as the main stylesheet, in the form of `source`. When it changes, the offline check asks for a run without codes.
- `idle`: longest wait for a page to stop loading, in milliseconds. Defaults to 5000. Lower it for an application with a connection that never closes, and make sure that late images still show.
- `serve`: starts the application. A refresh refuses to run when something else already answers at `url`, since that may be an older version. `--reuse` uses it anyway.
- `screens`: whole windows for the Screens tab, where people choose a part to get its code. Cover each main screen, so that most entries appear on one. The name is what people read.

  ```js
  screens: {
    "Main window": { path: "/", parts: ["P01", "P02"] },
    Settings: { path: "/", prepare: (page) => page.click("text=Settings"), parts: ["S01", "S04"] },
    "Phone, connected": { scene: "phone/host", parts: { C03: { x: 16, y: 80, width: 379, height: 120 } } },
  },
  ```

  A page takes `path`, `prepare`, `viewport`, and `context` as a capture does, and `parts` lists the entries whose `target` shows there. A scene marks every capture that names the same scene and has a `target`. For a part photographed in another scene, such as a clip, give its box on this screen in `parts`. Refreshing an entry also refreshes the screens it is on.

## Repeatable, publishable data

- Photograph seeded or stubbed data. Use `setup(page)` with `page.route`, a demo account, or a fixture database. Never photograph a real account, and never put credentials in `captures.mjs`; read them from the environment.
- Freeze what changes between runs: `page.clock.setFixedTime` for dates, fixed seeds for generated content, and stubs for remote images and counters.
- A still is taken once two consecutive pictures match. If it never settles, find what moves and stop it in `prepare`, or record a clip.

## GPUI applications

Desktop and mobile applications built with GPUI are photographed through their headless scenes, which need no desktop session, phone, or browser. A scene is a named, seeded state of the real interface, rendered by the `gpui-screenshots` library.

1. Look for an existing scene command, such as a `screenshots` recipe that accepts `list` and `capture`. Without one, add the library following the owner's GPUI guidance, and give each window or screen its own scene built from the application's real views and made-up data.
2. Name each command in `scenes`. An application with a desktop and a mobile interface has one for each; keep both in one glossary, with a group per platform when their parts differ.
3. Give each capture a `scene`, written as `command/scene`. It replaces `path`, `prepare`, `viewport`, `frame`, and `act`. All scenes of one command are rendered in a single run.

```js
scenes: {
  desktop: ["just", "gui", "screenshots"],
  phone: ["just", "mobile", "screenshots"],
},
captures: {
  D01: { source: "gui/src/sidebar.rs", scene: "desktop/overview", target: { x: 0, y: 40, width: 220, height: 600 } },
  M01: { source: "mobile/src/host.rs", scene: "phone/host" },
},
```

- `target` is a box in the logical pixels of the window. Without one, the picture shows the whole window. `padding`, `spotlight`, and `background` work as for web pages. Look at the full scene first (`capture <directory> <scene>`) and measure the box there; its `--manifest` gives the size and scale. A layout change can move the part out of its box without any error, so check these pictures after every layout change. Where the application can measure the part in its real view, have it add `target` with that box to the scene in the manifest, and write `target: "scene"` in the capture: the box then follows the layout.
- A wide window shrinks a wide part until its text is unreadable. Add the same scene in the narrowest window the application supports, and photograph the part there.
- Scenes of one run often share fixtures, so a scene that adds samples, connects, or advances the clock can change those after it. Give such a scene fixtures of its own; otherwise a picture differs between a full refresh and one of a single code. Check both.
- Look for data from the machine itself in seeded scenes: its address, home directory, process IDs, or the time of day. Leave out a part that shows an address or a personal path. Give harmless text that differs in each run a fixed value in the fixture.
- Never let a scene perform a real effect to reach a state, such as signalling the made-up process IDs of a fixture.
- Render mobile scenes at the logical size of a phone, with its density and safe areas. A whole phone screen becomes small in a landscape frame, so aim at a part for anything with text that must be read.
- For a clip, add a separate scene whose step saves its own frames when `GLOSSARY_FRAMES` is set:

  ```rust
  if let Ok(frames) = std::env::var("GLOSSARY_FRAMES") {
      let frames = std::path::Path::new(&frames).join("menu-opens"); // the scene's name
      std::fs::create_dir_all(&frames)?;
      for frame in 0..60 {
          // Change the state here.
          driver.advance(Duration::from_millis(50)); // 1000 / GLOSSARY_FPS
          driver.settle()?;
          let handle = driver.handle();
          let picture = driver.cx().capture_screenshot(handle)?;
          picture.save(frames.join(format!("{frame:04}.png")))?;
      }
  }
  ```

  The frames are spread over `seconds`, so save `seconds × fps` of them for natural speed. An animation that reads the real clock ignores the driver's; set its progress from the frame number instead.
- Headless scenes show no system bars, on-screen keyboard, or native dialogs. When one of those is the subject, photograph a device or emulator holding demo data with `produce`.

## Other sources

`produce(directory)` covers terminals, other native toolkits, and real devices. It replaces `path`, `target`, `prepare`, `frame`, and `act`. It writes a PNG, or a movie when `seconds` is set, into the given empty directory with the platform's own tool, and returns its path. The script fits it into the frame, converts it, and compares it. It cuts a movie at `seconds` and refuses a shorter one. Use the project's existing way to render a scene without a desktop session; do not photograph the user's screen.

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

`run` comes from `media.mjs`, `join` from `node:path`.

For a clip of a native window or an Android device, call `film` from `media.mjs`, which records with `agent-snip`. Load the `agent-snip` skill before choosing `target`, its options for what to record. Record only an instance started for the glossary with demo data: a window on an isolated display, or an emulator or device holding nothing personal.

```js
M04: {
  source: "app/src/main/kotlin/Drawer.kt",
  seconds: 4,
  async produce(directory) {
    return film(join(directory, "drawer.mp4"), {
      target: ["--adb", "emulator-5554"],
      seconds: 4,
      delay: 2000,
      act: () => run("adb", ["-s", "emulator-5554", "shell", "input", "tap", "80", "160"]),
    });
  },
},
```

- Give `film` the same `seconds` as the capture.
- `act` starts `delay` milliseconds after the recorder, 1000 by default. Use 2000 for `--adb`. Return the interface to its starting state before calling `film`, because a clip that fails or looks changed is recorded up to three times.
- Add `--box` to `target` to frame the part, in the pixels of a full screenshot. As with a scene's box, check the clip after every layout change.

For canvas or WebGL applications, prefer `frame` on a page that draws one effect at a time with the application's own rendering code. An entry isolated like that needs a `note` if it looks different in the application.
