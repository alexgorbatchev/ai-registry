# GPUI on Android

Non-obvious build, packaging, runtime, input, and testing requirements for running GPUI on Android via `gpui-pre-mobile` (`longbridge/gpui-mobile`). Read [GPUI development](gpui.md) alongside this reference for shared GPUI rules.

## Contents

- [Crate layout and desktop-first testing](#crate-layout-and-desktop-first-testing)
- [NDK toolchain, 16 KB pages, and build profiles](#ndk-toolchain-16-kb-pages-and-build-profiles)
- [Packaging an APK without Gradle](#packaging-an-apk-without-gradle)
- [AndroidManifest, styles, and Activity bridge](#androidmanifest-styles-and-activity-bridge)
- [Runtime startup, GPU fallback, and threading modes](#runtime-startup-gpu-fallback-and-threading-modes)
- [Input, insets, Back button, and JNI traps](#input-insets-back-button-and-jni-traps)
- [Emulator and device verification](#emulator-and-device-verification)

## Crate layout and desktop-first testing

- **Build both `rlib` and `cdylib`:** Set `crate-type = ["rlib", "cdylib"]` on the mobile crate so Android loads `lib<name>.so` while desktop `cargo test` and headless screenshot examples link the `rlib` directly without an emulator.
- **Pin `gpui-pre-mobile` to your exact `gpui-pre` version:** Place `gpui-mobile = { package = "gpui-pre-mobile", ..., default-features = false }` (imported as `gpui_mobile`), `android-activity` (`features = ["native-activity"]`), `android_logger`, `jni`, and `libc` under `[target.'cfg(target_os = "android")'.dependencies]`. Pin `gpui-pre-mobile` to a revision built for the exact same `gpui-pre` release used elsewhere in the workspace.
- **Isolate platform glue to one module:** Keep all JNI, `android_main`, and Android lifecycle hooks in `#[cfg(target_os = "android")] mod android;` plus `android/` manifest/Java/res files. Inject platform capabilities (device name, safe-area inset receiver, `raw_keys` flag, `leave` callback) into shared GPUI views through a small struct. Put desktop `gpui` + `gpui_platform` (`test-support`, `font-kit`, `runtime_shaders`, `wayland`, `x11`) in `[dev-dependencies]` so UI logic and phone-sized PNG captures (e.g. `411x840`) run on desktop CI. Exclude `android.rs` from desktop coverage gates and verify it on an emulator or device.

## NDK toolchain, 16 KB pages, and build profiles

- **Minimum API 26 for Vulkan:** `gpui-mobile` requires Android API 26+. Point Cargo and `cc` at the NDK LLVM toolchain (`$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/<host>/bin`) for `aarch64-linux-android` (phones) and `x86_64-linux-android` (x86_64 emulators):
  - `CARGO_TARGET_<UPPER>_LINKER=$llvm/<triple>26-clang`
  - `CC_<lower>=$llvm/<triple>26-clang`, `CXX_<lower>=$llvm/<triple>26-clang++`
  - `AR_<lower>=$llvm/llvm-ar`, `RANLIB_<lower>=$llvm/llvm-ranlib`
- **16 KB ELF page alignment (Android 15+):** Export `CARGO_TARGET_<UPPER>_RUSTFLAGS="-Clink-arg=-Wl,-z,max-page-size=16384"` for every Android target, and align the final APK with `zipalign -f -P 16 4`. Missing either causes install or runtime failures on 16 KB-page devices.
- **Disable system fontconfig linkage:** Export `RUST_FONTCONFIG_DLOPEN=on` when building for Android so the text shaper loads Android fonts without linking `libfontconfig`.
- **Never run debug builds in Android emulators:** Debug builds cause `wgpu` to attach Vulkan debug labels that crash the emulator's software Vulkan driver during pipeline/layout creation. Build emulator APKs with `--profile profiling` (`inherits = "release"`, `lto = false`, `codegen-units = 16`, `debug = "line-tables-only"`) for speed, and ship `--profile release` for phones.

## Packaging an APK without Gradle

When the Android wrapper uses only `NativeActivity` / `GpuiInputActivity` and no Jetpack/Kotlin dependencies, package the APK directly with Android SDK CLI tools (`build-tools/<newest>` and `platforms/<newest>/android.jar`) to avoid Gradle overhead:

1. Cross-compile `lib<crate>.so` for the requested targets (`aarch64-linux-android` for phones, `x86_64-linux-android` for desktop emulators).
2. Resolve `gpui-pre-mobile`'s checkout path via `cargo metadata --format-version 1 --locked` and locate `GpuiInputActivity.java` and `GpuiClipboard.java` under `example/android/gradle/app/src/main/java/dev/gpui/mobile/`.
3. Compile and link resources: `aapt2 compile --dir <android>/res -o res.zip`, then `aapt2 link -I "$ANDROID_PLATFORM" --manifest AndroidManifest.xml --version-code <monotonic-int> --version-name <ver> --java gen/ -o app.apk res.zip`.
4. Compile Java (`javac -source 11 -target 11 -classpath "$ANDROID_PLATFORM"`) with `GpuiInputActivity.java`, `GpuiClipboard.java`, your `Activity` subclass, and generated `R.java`, then dex with `d8 --release --min-api 26 --lib "$ANDROID_PLATFORM"`.
5. Strip each `lib<crate>.so` with `$NDK_LLVM/llvm-strip` into `lib/arm64-v8a/` or `lib/x86_64/`, zip `classes.dex` and `lib/` into `app.apk`, run `zipalign -f -P 16 4`, and sign with `apksigner sign` using a persistent keystore so `adb install -r` upgrades in place without signature mismatches.

## AndroidManifest, styles, and Activity bridge

- **Suppress Activity recreation on the `android-activity` path:** Set `android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden|keyboard|navigation|uiMode|density|fontScale"`, `android:launchMode="singleTask"`, and `android:windowSoftInputMode="adjustResize"`, plus `<meta-data android:name="android.app.lib_name" android:value="<crate_lib_name>" />` and `<uses-feature android:glEsVersion="0x00030000" android:required="true" />`. Activity recreation on `android-activity` spawns a new native thread while `AndroidDispatcher` remains bound to the old thread's `ALooper`, tripping GPUI's `is_main_thread()` assertion and leaving a black screen.
- **Target SDK and window insets:** `android:targetSdkVersion="34"` preserves predictable `adjustResize` and `getSystemWindowInset*` behavior without Android 15+ forced edge-to-edge regressions; if targeting 35+, migrate inset reads to `WindowInsets.Type.systemBars() | displayCutout() | ime()`.
- **Match launch styles to light/dark GPUI themes:** Define `res/values/styles.xml` (`Theme.Material.Light.NoActionBar`) and `res/values-night/styles.xml` (`Theme.Material.NoActionBar`) with matching `windowBackground`, `statusBarColor`, `navigationBarColor`, `windowLightStatusBar`, `windowLightNavigationBar`, and `windowDrawsSystemBarBackgrounds=true` to avoid a white launch flash.
- **Subclass `dev.gpui.mobile.GpuiInputActivity`, not raw `NativeActivity`:**
  - `NativeActivity`'s `dlopen` does not register JNI native methods; `GpuiInputActivity.onCreate` loads `android.app.lib_name` via `System.loadLibrary` before `super.onCreate` so JNI symbols resolve.
  - `GpuiInputActivity` attaches an invisible UI-thread `EditText` proxy required for multistage soft-keyboard IME input (`gpuiShowKeyboard`, `gpuiHideKeyboard`, `gpuiResetComposition`).
  - Override `gpuiShowKeyboard(int type, long session)` to remap default text (`type == 0`) to `4` (`TYPE_TEXT_VARIATION_URI`) when your inputs hold hostnames, codes, or commands and should not be autocorrected. Built-in `type` codes: `1` email, `2` phone, `3` number, `4` URI, `5` decimal.
- **UDP multicast / mDNS discovery:** Android drops multicast packets unless the manifest declares `CHANGE_WIFI_MULTICAST_STATE` and the Activity acquires a non-reference-counted `WifiManager.MulticastLock` in `onResume()` and releases it in `onPause()`.

## Runtime startup, GPU fallback, and threading modes

- **Standard `android_main` startup order:**
  1. Initialize `android_logger::init_once(...)`.
  2. Call `gpui_mobile::android::jni::install_panic_hook()` immediately — without it, Rust panics terminate silently without appearing in `logcat`.
  3. Run the GPU fallback sentinel check in `app.internal_data_path()` before initializing the platform.
  4. Call `platform::init_platform(&app)`, then `gpui::Application::with_platform(platform::shared_platform().into_rc()).with_assets(...).run(...)`.
- **Vulkan-to-OpenGL crash-loop fallback:** Some Android drivers (older Adreno GPUs, headless software Vulkan emulators) crash natively inside Vulkan pipeline creation before Rust can recover. Write a sentinel file (e.g. `drawing`) in `internal_data_path()` before platform init and delete it only after `launch(...)` succeeds; if the sentinel already exists on startup, call `gpui_mobile::android::host::set_gpu_backend(GpuBackend::Gl)` before `init_platform`.
- **When to use `gpui_mobile::android::host` instead of `android-activity`:** If embedding GPUI inside a standard Java/Kotlin Activity (`SurfaceView`) or supporting multiple/recreated Activities, use `gpui_mobile::android::host`. It owns a single process-lived `gpui-main` render thread:
  - Call `set_activity` before `start`/`start_with_assets` so `AssetManager` is captured before fonts load.
  - Pass the same `HostId` across `surfaceDestroyed`/`surfaceCreated` cycles for one Activity; duplicate `surfaceCreated`/`surfaceChanged` calls for the same `ANativeWindow` must resize rather than rebuild the Vulkan surface (which fails with `ERROR_NATIVE_WINDOW_IN_USE_KHR`).
  - `surface_destroyed` must block until the render thread detaches the surface; returning early causes a use-after-free in `ANativeWindow_lock`.
  - Forward `onConfigurationChanged` (`newConfig.uiMode`) via `host::configuration_changed` if `uiMode` is in `configChanges`, or night mode will not update until resume.
  - Register `on_gpu_outcome` to remember `GpuOutcome::GlAfterVulkanFailed` across launches.

## Input, insets, Back button, and JNI traps

- **Forward raw printable keys into GPUI text inputs (AOSP digits bug):** `gpui-mobile` dispatches Android `KeyEvent`s as `PlatformInput::KeyDown` without routing printable characters through GPUI's `EntityInputHandler`. Soft keyboards such as AOSP emit digits as raw `KeyEvent`s rather than IME `commitText`, and hardware keyboards emit all keys that way — causing GPUI `TextInput` fields to drop typed digits silently. Fix on Android by attaching an `on_key_down` listener on the root view: for printable non-control `keystroke.key_char` with no `control`/`alt`/`platform` modifiers, call `cx.stop_propagation()`, set a re-entrancy guard flag, and schedule `window.defer(cx, move |window, cx| { window.dispatch_keystroke(keystroke, cx); /* clear guard */ })` so GPUI routes the keystroke into the focused input handler.
- **Apply safe-area and IME insets in logical pixels:** Forward `getWindow().getDecorView().setOnApplyWindowInsetsListener` values via a JNI method into an `async_channel::bounded(1)` using `force_send` (newest replaces unread), consume them in a GPUI `cx.spawn` task, and divide each inset by `window.scale_factor()` before padding the root container and clearing the bottom of sheets and toasts above the keyboard.
- **Handle Android Back properly:** `gpui-mobile` maps `AKEYCODE_BACK` to `KeyDownEvent` with `key == "escape"`. Intercept it in `.capture_key_down(...)` on the root view to close sheets and pop screens. On the root screen, background the task via JNI `activity.moveTaskToBack(true)` (`platform::with_env` + `platform::activity(env)` with `jni::jni_str!("moveTaskToBack")` and `jni::jni_sig!("(Z)Z")`) instead of calling `cx.quit()`, which kills the process.
- **Lifecycle hooks and mobile `rem` scaling:** `gpui-mobile` wires Android `onPause`/`onResume` and `LostFocus`/`GainedFocus` into `cx.observe_window_activation(window, ...)` — pause polling and background tasks when `!window.is_window_active()`. Call `window.set_rem_size(...)` (e.g. `px(18.)`) in the root view to scale `rem`-based GPUI component trees for mobile viewing distance, and wrap shorter desktop-sized input widgets in a padded container whose `on_click` calls `window.focus` on the inner input's `FocusHandle`.
- **JNI classloader and local-ref rules on native threads:** Raw `JNIEnv::FindClass` from Rust threads uses `BootClassLoader` and cannot see app classes (`dev.gpui.mobile.*` or your Activity). Use `gpui_mobile::android::jni::find_app_class` (`activity.getClassLoader().loadClass(...)`, never `activity.getClass().getClassLoader()`). Always call `env.exception_clear()` after checked JNI errors and wrap calls on long-lived native threads in `env.with_local_frame(...)` to avoid local-reference table overflow.

## Emulator and device verification

- **Emulator multicast isolation:** The Android emulator's NAT blocks host-to-emulator UDP multicast; test mDNS/LAN discovery with an announcer running inside the emulator or on a physical phone over Wi-Fi.
- **Paths desktop tests miss:** Desktop `VisualTestContext` tests do not exercise `gpui-mobile`'s JNI bridge — verify AOSP raw-key digit entry, bottom-sheet clearance above the real IME, Vulkan/GL startup, `moveTaskToBack`, and dark/light launch styles on an emulator or device.
