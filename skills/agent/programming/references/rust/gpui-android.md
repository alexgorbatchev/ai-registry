# GPUI on Android

Non-obvious build, packaging, runtime, and input traps for running GPUI on Android via `gpui-pre-mobile` (`longbridge/gpui-mobile`). Read [GPUI development](gpui.md) alongside this reference.

## Crate wiring and desktop-first testing

- **Separate platform crates cleanly:** `gpui_platform` has no Android backend. Gate `gpui_platform` under `[target.'cfg(not(target_os = "android"))'.dependencies]` in any shared UI crate, and put `gpui-mobile = { package = "gpui-pre-mobile", ..., default-features = false }` (imported as `gpui_mobile`) plus `android-activity` (`features = ["native-activity"]`) under `[target.'cfg(target_os = "android")'.dependencies]`.
- **Match `gpui-pre-mobile`'s git rev to your `gpui-pre` patch:** `gpui-pre-mobile` pins an exact `=0.3.x` `gpui-pre` version internally; pick a git revision targeting the same `gpui-pre` patch your other crates require rather than adding manual `=X.Y.Z` pins to your own manifest.
- **Use `crate-type = ["rlib", "cdylib"]`:** Android loads the `cdylib` (`lib<name>.so`), while `rlib` plus desktop `gpui` / `gpui_platform` (`test-support`, `font-kit`, `runtime_shaders`, `wayland`, `x11`) in `[dev-dependencies]` lets `cargo test` and headless phone-sized PNG captures run on desktop CI. Keep Android-only glue in `#[cfg(target_os = "android")] mod android;` and exclude it from desktop coverage gates.

## Cross-compilation, profiles, and APK packaging

- **Minimum API 26, 16 KB pages, and fontconfig:**
  - `gpui-mobile` requires Android API 26+ for Vulkan (`<triple>26-clang`).
  - For Android 15+ 16 KB page devices, export `CARGO_TARGET_<TRIPLE_UPPER>_RUSTFLAGS="-Clink-arg=-Wl,-z,max-page-size=16384"` for every Android target and align the APK with `zipalign -f -P 16 4`.
  - Export `RUST_FONTCONFIG_DLOPEN=on` when cross-compiling so the text shaper loads Android fonts without linking `libfontconfig`.
- **Never run debug builds in Android emulators:** `wgpu` attaches Vulkan debug labels in debug builds that crash the emulator's software Vulkan driver during pipeline/layout creation. Build emulator APKs with a fast release-derived profile (`inherits = "release"`, `lto = false`, `codegen-units = 16`, `debug = "line-tables-only"`) and phones with `--profile release`.
- **Packaging without Gradle:** A `GpuiInputActivity`-only GPUI app needs no Gradle. Package directly with SDK CLI tools (`aapt2`, `javac -source 11 -target 11`, `d8 --release --min-api 26`, `llvm-strip`, `zipalign -f -P 16 4`, `apksigner`), resolving `GpuiInputActivity.java` and `GpuiClipboard.java` directly from `gpui-pre-mobile`'s Cargo checkout via `cargo metadata` (`example/android/gradle/app/src/main/java/dev/gpui/mobile/`).

## In-app updates

Using the `gpui-mobile-updater` crate is mandatory for in-app updates. Read [Android app updates](../android/app-updates.md) before adding, changing or publishing them.

## Manifest, Activity bridge, and startup

- **Suppress Activity recreation on `android-activity`:** Set `android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden|keyboard|navigation|uiMode|density|fontScale"`, `android:launchMode="singleTask"`, `android:windowSoftInputMode="adjustResize"`, and `<uses-feature android:glEsVersion="0x00030000" android:required="true" />`. Recreating the Activity on `android-activity` spawns a new native thread while `AndroidDispatcher` stays bound to the old `ALooper`, tripping GPUI's `is_main_thread()` assertion and leaving a black screen.
- **Target SDK 34 unless migrating insets:** `android:targetSdkVersion="34"` keeps `adjustResize` and `getSystemWindowInset*` predictable without Android 15+ forced edge-to-edge changes; targeting 35+ requires migrating inset reads to `WindowInsets.Type.systemBars() | displayCutout() | ime()`.
- **Subclass `dev.gpui.mobile.GpuiInputActivity`, not raw `NativeActivity`:**
  - `NativeActivity`'s `dlopen` does not register JNI native methods (`GpuiInputActivity.onCreate` calls `System.loadLibrary` from `android.app.lib_name` first) and provides no IME proxy (`gpuiShowKeyboard`/`gpuiHideKeyboard`/`gpuiResetComposition`).
  - Override `gpuiShowKeyboard(int type, long session)` to remap default text (`type == 0`) to `4` (`TYPE_TEXT_VARIATION_URI`) when inputs hold technical values that must not be autocorrected (`1` email, `2` phone, `3` number, `4` URI, `5` decimal).
- **`android_main` startup and Vulkan-to-GL crash-loop fallback:** Call `gpui_mobile::android::jni::install_panic_hook()` first (otherwise Rust panics vanish from `logcat`). Because some Android Vulkan drivers crash natively during pipeline creation before Rust can catch an error, write a sentinel file in `app.internal_data_path()` before `init_platform(&app)` and remove it only after `launch(...)` succeeds; if it already exists on startup, call `gpui_mobile::android::host::set_gpu_backend(GpuBackend::Gl)` before `init_platform(&app)`, then start with `gpui::Application::with_platform(platform::shared_platform().into_rc()).with_assets(...).run(...)`.
- **Host-driven mode (`gpui_mobile::android::host`):** Use `host` instead of `android-activity` when embedding GPUI in a regular Activity (`SurfaceView`) or supporting multiple/recreated Activities (it owns one process-lived `gpui-main` render thread):
  - Call `set_activity` before `start`/`start_with_assets` so `AssetManager` is captured before fonts load.
  - Reuse the same `HostId` across `surfaceDestroyed`/`surfaceCreated` for one Activity; duplicate `surfaceCreated`/`surfaceChanged` on the same `ANativeWindow` must resize rather than rebuild the Vulkan surface (`ERROR_NATIVE_WINDOW_IN_USE_KHR`).
  - `surface_destroyed` must block until the render thread detaches the surface (returning early causes a use-after-free in `ANativeWindow_lock`).
  - Forward `onConfigurationChanged` (`newConfig.uiMode`) via `host::configuration_changed` if `uiMode` is in `configChanges`, and register `on_gpu_outcome` to persist `GpuOutcome::GlAfterVulkanFailed`.

## Input, insets, Back button, and JNI traps

- **AOSP / hardware raw-key bug (digits vanish):** `gpui-mobile` emits Android `KeyEvent`s as `PlatformInput::KeyDown` without routing printable characters to GPUI's `EntityInputHandler`. Soft keyboards such as AOSP send digits as raw `KeyEvent`s instead of IME `commitText`, and hardware keyboards send all keys that way, so GPUI text inputs silently drop them. Fix on Android via a root `on_key_down` listener: for printable non-control `keystroke.key_char` without `control`/`alt`/`platform` modifiers, call `cx.stop_propagation()`, set a re-entrancy guard, and schedule `window.defer(cx, move |window, cx| { window.dispatch_keystroke(keystroke, cx); /* clear guard */ })`.
- **Manual safe-area and IME insets:** `gpui-mobile` does not automatically pad GPUI root views for system bars or the keyboard. Forward `getWindow().getDecorView().setOnApplyWindowInsetsListener` over JNI into an `async_channel::bounded(1)` using `force_send`, read it in a `cx.spawn` task, and divide physical px by `window.scale_factor()` to pad the root view and bottom sheets/toasts.
- **Android Back button:** `gpui-mobile` maps `AKEYCODE_BACK` to `KeyDownEvent` with `key == "escape"`. Handle it in `.capture_key_down(...)` on the root view; at the root screen call JNI `activity.moveTaskToBack(true)` via `platform::with_env` + `platform::activity(env)` (`jni::jni_str!("moveTaskToBack")`, `jni::jni_sig!("(Z)Z")`) instead of `cx.quit()`.
- **Lifecycle, mobile `rem` scaling, and `find_app_class`:** `gpui-mobile` maps `onPause`/`onResume` and `LostFocus`/`GainedFocus` to `cx.observe_window_activation(window, ...)` (pause polling when `!window.is_window_active()`). Call `window.set_rem_size(...)` in the root view to scale `rem`-based desktop GPUI components for phones. Use `gpui_mobile::android::jni::find_app_class(env, "pkg.Class")` on Rust threads rather than raw `FindClass` or `activity.getClass().getClassLoader()` (`NativeActivity` is loaded by `BootClassLoader`).
