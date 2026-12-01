# GPUI development

Non-obvious constraints, traps, and verification patterns for GPUI applications. When also targeting Android, read [GPUI on Android](gpui-android.md) alongside this reference.

## Contents

- [Dependencies, profiles, and Linux linking](#dependencies-profiles-and-linux-linking)
- [Windows, chrome, and lifecycle](#windows-chrome-and-lifecycle)
- [Layout, rendering, and paint traps](#layout-rendering-and-paint-traps)
- [Input, focus, and overlays](#input-focus-and-overlays)
- [Testing and headless screenshots](#testing-and-headless-screenshots)
- [Performance, profiling, and CI packaging](#performance-profiling-and-ci-packaging)

## Dependencies, profiles, and Linux linking

- **Pin GPUI crates together:** Pin `gpui` (or `gpui-pre`), `gpui_platform` (`gpui-pre-platform`), and any GPUI component or mobile platform crate to the exact same GPUI version (`=X.Y.Z`). Platform and component crates share unversioned internals and fail to compile or break across mismatched versions.
- **Keep desktop platform deps off mobile targets:** Gate `gpui_platform` under `[target.'cfg(not(target_os = "android"))'.dependencies]` when a UI crate is shared with Android. Keep `test-support` features strictly in `[dev-dependencies]`.
- **Isolate GUI crates from workspace defaults:** In a workspace containing a core/CLI alongside a GPUI app, set `default-members` to exclude the GUI crate so default Cargo commands and headless CLI cross-builds do not require GUI system libraries.
- **Optimize dependencies in dev builds:** Unoptimized GPUI rendering and text shaping are unusably slow. Set `[profile.dev.package."*"] opt-level = 2` (and `debug = false` to limit artifact size) while keeping workspace crates at dev defaults for fast incremental compiles. Add a `profiling` profile (`inherits = "release"`, `lto = false`, `codegen-units = 16`, `strip = false`, `debug = "line-tables-only"`) for fast release-like builds.
- **Linux `xkbcommon` linking without `-dev` packages:** GPUI on Linux links `libxkbcommon` and `libxkbcommon-x11` (CI needs `libxkbcommon-dev libxkbcommon-x11-dev`). On machines that only have versioned runtime `.so.*` libraries installed, resolve the matching architecture paths from `ldconfig -p`, symlink them to unversioned `libxkbcommon.so` and `libxkbcommon-x11.so` under git-ignored `.cache/linkdeps`, and export `LIBRARY_PATH` in task recipes rather than requiring root package installs.

## Windows, chrome, and lifecycle

- **Window placement accounts for titlebar height:** `cx.open_window` places the outer window frame while `window_bounds` sizes the content area, so a server-side titlebar shifts content downward by its height. Subtract a titlebar allowance on Linux (`0` on macOS when the toolbar is the transparent titlebar) from `display.visible_bounds()` before clamping and centering, and shift `bounds.origin.y` up by half that allowance so the bottom edge does not slip behind a taskbar or dock.
- **Guard `traffic_light_position` in tests:** Computing macOS `TitlebarOptions::traffic_light_position` can touch AppKit main-thread APIs while `#[gpui::test]` runs off the main thread. Set `traffic_light_position` only when `!cx.is_test()`. Reserve left toolbar padding for traffic lights only when `cfg!(target_os = "macos") && !window.is_fullscreen()`.
- **Linux client decorations and transparency:** With `WindowDecorations::Client`, set `WindowBackgroundAppearance::Transparent` on Linux (so client shadows and rounded corners composite over the desktop) and `Opaque` on macOS. Render custom window controls only on Linux when `matches!(window.window_decorations(), Decorations::Client { .. })`, and round the outer frame only when `!tiling.is_tiled()`.
- **Bundle fonts and track appearance:** Load required fonts and icon faces via `include_bytes!` + `cx.text_system().add_fonts(...)` so rendering stays identical across OSes and headless environments. Subscribe with `cx.observe_window_appearance(window, ...)` to follow runtime light/dark mode switches.
- **Propagate launch errors and clean up on quit:** `Application::run` owns the main thread and returns `()`. Carry launch failures out through `Rc<RefCell<Option<Error>>>`, call `cx.quit()`, and map the stored error to `ExitCode::FAILURE`. Tear down child processes, sockets, and pending writes in `cx.on_app_quit(...)` — process exit does not guarantee every entity's `Drop` runs. For single-window apps, register `cx.on_window_closed` to call `cx.quit()` once `cx.windows().is_empty()`.

## Layout, rendering, and paint traps

- **Never set `line_height` on the root window element:** GPUI lays out deferred layers (dialogs, popovers, menus) using the window's inherited `line_height` but paints them with their own line height, pushing labels inside buttons and inputs off-center. Apply `line_height` to individual panels or content containers instead.
- **Tooltips do not inherit window font:** Tooltip views render outside the main window element tree and revert to the system font unless the tooltip root explicitly sets `.font_family(...)`. Verify with a test reading `window.text_style().font_family` inside a `canvas` prepaint callback within the tooltip view.
- **Snap 1px hairlines to device pixels:** `1px` borders, gridlines, and tree guides on fractional logical coordinates can vanish at `scale_factor() == 1.0` even when visible at `2.0`. Paint hairlines inside `canvas` with coordinates snapped via `(coord * scale).floor() / scale`, and review screenshots at 1x as well as HiDPI.
- **Anchor submenus outside parent padding and border:** Anchoring a submenu to its triggering row's corner places it inside the parent menu's padding and border so it overlaps the parent edge. Offset the anchor outward by `parent_padding + parent_border + gap` horizontally and `-inset` vertically, and use `anchored().snap_to_window_with_margin(margin)` on both root menus and submenus.
- **`occlude()` blocks scroll wheel events:** Use `occlude()` for interactive controls inside titlebar drag regions, modal backdrops, and sheet bodies, not casually around scrollable areas where it swallows wheel scrolling.
- **Use the app clock for custom animations:** Read `cx.background_executor().now()` instead of `std::time::Instant::now()` for fades and transitions. Wall-clock fades flake on slow CI runners and cannot be advanced deterministically in `TestAppContext` or `HeadlessAppContext`.
- **Cache independent subtrees and avoid hidden-state redraws:**
  - Mount independently updating panes (such as live charts and scrollable lists) as separate `Entity` views via `entity.cached(StyleRefinement::default()...)` so scrolling or hovering one does not repaint the other.
  - Do not read rapidly updating entities directly inside the root window's `render()` when only a small summary matters; mirror only the displayed status fields and call `cx.notify()` when those actually change, or background updates will redraw the entire window every tick.
  - Gate smoothing/easing steps (such as chart ceiling easing) on actual data arrivals rather than every `render()`, or unrelated hover/scroll repaints accelerate the curve.
  - Collapse collinear/flat segments before feeding `PathBuilder` cubic beziers (`cubic_bezier_to`) and build per-row sparkline series only for metrics actually rendered.

## Input, focus, and overlays

- **Override keys inside focused text inputs via key-context precedence:** Text inputs consume navigation keys (`up`, `down`, `enter`, `escape`, `pageup`, `pagedown`) in their own key context. Wrap the input container in `.key_context("Finder")` (or a feature context) and call `cx.bind_keys(...)` *after* component-library initialization using the scoped context `"Finder > <InputContext>"` so list-navigation actions win over the field's bindings.
- **Match `key_char` for punctuation shortcuts:** Symbols like `?` and `/` sit on different physical keys and shift states across keyboard layouts. Check `keystroke.key_char.as_deref()` before falling back to `keystroke.key`.
- **Restore focus after dialogs close:** Track whether a modal/dialog covered the window and call `window.focus(&self.focus, cx)` when it closes (or restore the prior `FocusHandle`), otherwise focus remains orphaned on the unmounted dialog and window shortcuts stop firing. Avoid redundant manual focus calls on pointer press — GPUI focuses tracked elements automatically on press.
- **Keep resize cursors active during divider drags:** Use `.on_drag(state, |state, pos, _, cx| { ...; cx.new(|_| EmptyView) })` on the resize handle, handle `DragMoveEvent` on the parent, and call `cx.set_active_drag_cursor_style(CursorStyle::ResizeLeftRight, window)` (or `ResizeUpDown`) on move so the resize cursor persists when the pointer outruns the handle.

## Testing and headless screenshots

- **Init component libraries for tests without assets:** Under `#[cfg(test)]`, test platforms lack bundled asset sources; call component test initializers (such as `init_for_tests`) while still registering app-bundled fonts via `add_fonts`.
- **Target elements deterministically:** Attach `.debug_selector(|| "name".into())` to elements that cannot be queried natively, then resolve them in `VisualTestContext` via `cx.debug_bounds("name")` and `cx.simulate_click(bounds.center(), Modifiers::none())`.
- **Allow parking when tests use real threads or sockets:** Call `cx.executor().allow_parking()` at the start of any `#[gpui::test]` that interacts with real OS threads, Unix sockets, or Tokio tasks; otherwise GPUI's deterministic executor deadlocks or panics.
- **Headless PNG capture sequence:** Construct `HeadlessAppContext::with_platform(platform.text_system(), assets, gpui_platform::current_headless_renderer)` using `gpui_platform::current_platform(true)` (`headless = true`).
  - Apply theme appearance *after* `open_window` + `run_until_parked()`, because new windows inherit the test platform's default appearance.
  - Newly opened menus, popovers, and views finish layout on the next frame: after each state step, run `cx.run_until_parked()`, call `window.refresh()`, and run `cx.run_until_parked()` again before `cx.capture_screenshot(handle)`.
  - Advance app-clock animations and tooltip delays with `cx.advance_clock(...)` on `HeadlessAppContext` (or `cx.executor().advance_clock(...)` in `TestAppContext`/`VisualTestContext`). For third-party animations using wall-clock `Instant::now()`, sleep past their duration, then run `window.refresh()`, `cx.notify()`, and `cx.run_until_parked()` before capture.
- **macOS main-thread platform rule:** `gpui_platform::current_platform(true)` must be constructed on the OS main thread on macOS. Because `cargo test` runs tests on worker threads, construct the platform text system on `main()` in standalone binaries (screenshot or profiling runners) and pass `Arc<dyn PlatformTextSystem>` down; use `#[gpui::test]` for unit tests or guard direct `current_platform` tests on macOS.

## Performance, profiling, and CI packaging

- **Gate frame cost with headless allocation counts:** Build a profiling runner using `HeadlessAppContext::with_asset_source(text_system, assets)` (no GPU required) plus a counting `#[global_allocator]`. Per-second allocation counts are exact and reproducible across machines, reliably catching broken view caching, hidden-view redraws, and excess per-row allocations that wall-clock CI benchmarks miss.
- **Linux X11 idle behavior and `perf` stacks:**
  - GPUI's X11 backend wakes the main thread at the display refresh rate while the window is visible even when idle (appearing as refresh-timer work and `[vdso]` clock reads). Measure idle CPU and peak RSS (`/proc/<pid>/smaps_rollup`) under `xvfb-run` with `env -u WAYLAND_DISPLAY -u WAYLAND_SOCKET` and isolated `XDG_CONFIG_HOME`/`XDG_CACHE_HOME` after a ~60s warm-up.
  - Deep GPUI closure nesting defeats DWARF unwinding in `perf`. Build profiling binaries with `RUSTFLAGS="-C force-frame-pointers=yes"` into a dedicated `--target-dir`. Never share a Cargo target directory across Git worktrees when tests embed source paths.
- **Linux CI build vs. smoke-test OS split:** Build Linux release binaries on `ubuntu-22.04` (and `ubuntu-22.04-arm`) for broad glibc compatibility, but run `xvfb-run` visual smoke tests on `ubuntu-24.04` with `mesa-vulkan-drivers`, `xvfb`, `x11-utils`, and `imagemagick`. Ubuntu 22.04's software Vulkan driver presents blank single-color frames. Assert that the process stays alive, creates its X11 window (`xwininfo`), and renders more than one flat color (`identify -format "%k" > 50`).
