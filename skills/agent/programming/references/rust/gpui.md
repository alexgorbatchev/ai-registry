# GPUI development

Non-obvious GPUI constraints, traps, and verification patterns. When targeting Android, also read [GPUI on Android](gpui-android.md).

## Dependencies, profiles, and Linux linking

- **Do not manually `=X.Y.Z`-pin GPUI crates in app manifests:** `gpui-pre-*` platform crates (`gpui-pre-platform`, `gpui-pre-mobile`) and component libraries (such as `ely-core`) already declare exact `=0.3.x` requirements on `gpui-pre` internally, and `Cargo.lock` locks resolved versions. Use normal version ranges (e.g. `"0.3"`) in app manifests so upgrades do not rot; just keep ecosystem crates compatible with the same `gpui-pre` patch release, because `gpui-pre` breaks across `0.3.x` patches and Cargo cannot unify two different `=0.3.x` requirements in one graph.
- **Optimize dependencies in dev builds:** Unoptimized GPUI rendering and text shaping are unusably slow. Set `[profile.dev.package."*"] opt-level = 2` (and `debug = false`) while keeping workspace crates at dev defaults.
- **Linux `xkbcommon` linking without `-dev` packages:** GPUI on Linux links `libxkbcommon` and `libxkbcommon-x11` (CI needs `libxkbcommon-dev libxkbcommon-x11-dev`). On machines with only versioned runtime `.so.*` files installed, symlink the matching arch paths from `ldconfig -p` to unversioned `libxkbcommon.so` and `libxkbcommon-x11.so` in git-ignored `.cache/linkdeps` and export `LIBRARY_PATH` in task recipes.

## Windows, chrome, and lifecycle

- **Window placement vs. server titlebars:** `cx.open_window` positions the outer frame while `window_bounds` sizes content, so a server-side titlebar shifts content down by its height. Subtract a titlebar allowance on Linux (`0` on macOS when the toolbar is the transparent titlebar) from `display.visible_bounds()` before centering, and shift `bounds.origin.y` up by half that allowance so the bottom edge does not clip behind a dock or taskbar.
- **Guard `traffic_light_position` in tests:** Computing macOS `TitlebarOptions::traffic_light_position` can touch AppKit main-thread APIs while `#[gpui::test]` runs off the main thread; set it only when `!cx.is_test()`.
- **Linux client decorations:** With `WindowDecorations::Client`, use `WindowBackgroundAppearance::Transparent` on Linux (so client shadows and rounded corners composite over the desktop) and `Opaque` on macOS. Draw custom window controls only on Linux under `Decorations::Client { .. }`, and round the outer frame only when `!tiling.is_tiled()`.
- **Clean up external resources in `cx.on_app_quit`:** GPUI app exit does not guarantee every entity's `Drop` runs; tear down child processes, sockets, and pending writes in `cx.on_app_quit(...)`.

## Layout, rendering, and paint traps

- **Never set `line_height` on the root window element:** GPUI lays out deferred layers (dialogs, popovers, menus) with the window's inherited `line_height` but paints them with their own, pushing button and input labels off-center. Set `line_height` on individual panels instead.
- **Tooltips do not inherit window font:** Tooltips render outside the window element tree and fall back to the system font unless the tooltip root sets `.font_family(...)`. Test this by reading `window.text_style().font_family` inside a `canvas` prepaint callback within the tooltip view.
- **Snap 1px hairlines to device pixels:** `1px` borders, gridlines, and tree guides on fractional logical coordinates can vanish at `scale_factor() == 1.0` while looking fine at `2.0`. Paint hairlines in `canvas` snapped via `(coord * scale).floor() / scale`, and review captures at 1x as well as HiDPI.
- **Offset submenus past parent menu padding and border:** Anchoring a submenu to its row's corner overlaps the parent menu's padding and border. Offset the anchor outward by `parent_padding + parent_border + gap` horizontally and `-inset` vertically, and use `anchored().snap_to_window_with_margin(margin)` on root menus and submenus.
- **`occlude()` blocks scroll wheel events:** Reserve `occlude()` for controls inside titlebar drag regions, modal backdrops, and sheet bodies; placing it over scrollable areas swallows wheel scrolling.
- **Use the app clock for custom animations:** Read `cx.background_executor().now()` instead of `std::time::Instant::now()` so `advance_clock` drives fades deterministically in tests and slow CI runners do not flake.
- **Cache independent views and avoid background-entity redraws:** Mount independently updating panes (such as live charts and scrollable lists) as separate `Entity` views via `entity.cached(StyleRefinement::default()...)`. Do not read rapidly ticking entities directly in the root window's `render()` when only summary status is displayed; mirror displayed fields and notify only on change.

## Input, focus, and overlays

- **Override keys inside focused text inputs:** Wrap the input in `.key_context("Scope")` and register `cx.bind_keys(...)` *after* component-library init using `"Scope > <InputContext>"` so navigation keys (`up`, `down`, `enter`, `escape`, `pageup`, `pagedown`) win over the input's own bindings.
- **Check `key_char` for punctuation shortcuts:** Symbols such as `?` and `/` sit on different physical keys and shift states across layouts; match `keystroke.key_char.as_deref()` before `keystroke.key`.
- **Focus lifecycle:** GPUI has no automatic modal focus stack — explicitly call `window.focus(&self.focus, cx)` when a dialog unmounts or window shortcuts stop firing. Conversely, GPUI already focuses tracked elements on mouse press; skip redundant manual focus calls in press handlers.
- **Divider drag cursors:** `.on_drag` requires returning a drag view (`cx.new(|_| EmptyView)`), and `DragMoveEvent` must call `cx.set_active_drag_cursor_style(CursorStyle::ResizeLeftRight, window)` (or `ResizeUpDown`) or the cursor resets when leaving the thin handle.

## Testing, screenshots, and profiling

- **Component init in tests:** Test platforms lack bundled asset sources; call component test initializers (e.g. `init_for_tests`) under `#[cfg(test)]` while still registering app fonts via `add_fonts`.
- **Element bounds and real threads in `#[gpui::test]`:** Tag non-queryable elements with `.debug_selector(|| "name".into())` and locate them via `cx.debug_bounds("name")` (`&'static str`). Call `cx.executor().allow_parking()` whenever a test interacts with real OS threads, Unix sockets, or Tokio tasks, or the deterministic test executor deadlocks or panics.
- **Headless PNG capture sequence:** Use `HeadlessAppContext::with_platform(platform.text_system(), assets, gpui_platform::current_headless_renderer)` with `gpui_platform::current_platform(true)` (`headless = true`):
  - Apply dark/light appearance *after* `open_window` + `run_until_parked()` (new windows take the test platform default).
  - Newly opened menus and popovers finish layout on the next frame: run `cx.run_until_parked()`, `window.refresh()`, and `cx.run_until_parked()` before `cx.capture_screenshot(handle)`.
  - Advance app-clock animations and hover tooltips with `cx.advance_clock(...)` on `HeadlessAppContext` (or `cx.executor().advance_clock(...)` in `TestAppContext`/`VisualTestContext`). For third-party animations using wall-clock `Instant::now()`, sleep past their duration, then run `window.refresh()`, `cx.notify()`, and `cx.run_until_parked()`.
- **macOS main-thread platform rule:** `gpui_platform::current_platform(true)` panics if constructed off the OS main thread on macOS, breaking `cargo test` worker threads. Construct the platform text system in `main()` for standalone binaries (screenshot/profiling tools) and pass `Arc<dyn PlatformTextSystem>` down.
- **Headless allocation gates:** `HeadlessAppContext::with_asset_source(text_system, assets)` runs real layout and paint without a GPU; pairing it with a counting `#[global_allocator]` produces exact per-second allocation counts that catch broken view caching and hidden-view redraws.
- **Linux X11 idle wake-ups and `perf` stacks:** GPUI's X11 backend wakes the main thread at the display refresh rate while visible even when idle (appearing as refresh-timer work and `[vdso]` clock reads). Deep GPUI closure nesting breaks DWARF unwinding in `perf`; build profiling binaries with `RUSTFLAGS="-C force-frame-pointers=yes"`.
- **Linux CI Vulkan smoke tests:** Ubuntu 22.04's software Vulkan driver presents blank single-color frames under Xvfb. Build release binaries on `ubuntu-22.04` for glibc reach, but run Xvfb visual smoke tests on `ubuntu-24.04` (`mesa-vulkan-drivers`) and assert multiple rendered colors (`identify -format "%k" > 50`).
