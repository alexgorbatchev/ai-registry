# Android (Kotlin/Compose) conventions

## Pinned toolchain and compatibility

Verified baseline:

- **JDK / Gradle:** JDK 21 (`jvmToolchain(21)`, `JavaVersion.VERSION_21`, `JvmTarget.JVM_21`), Gradle `8.14.2` (bundled wrapper under `assets/android/gradle-wrapper/`)
- **Android SDK:** `compileSdk = 36`, `targetSdk = 36`, Build Tools `36.0.0`, `minSdk = 29` (or newer)
- **AGP / Kotlin / Compose:** AGP `8.11.1`, Kotlin `2.2.20`, Compose BOM `2026.06.01`, Kover `0.9.11`, Robolectric `4.17`, Roborazzi `1.78.0`, OkHttp `5.4.0`, Coroutines `1.11.0`, Serialization `1.9.0`

**Dependency bump trap:** libraries compiled with Kotlin 2.4 metadata or declaring `minCompileSdk = 37` fail under Kotlin 2.2.20 / SDK 36; check before upgrading. Exclude `META-INF/versions/9/OSGI-INF/MANIFEST.MF` in `android.packaging.resources.excludes` when combining `okhttp-coroutines` with `jspecify`.

## Deployment configuration and release builds

- Read private deployment values (server URLs, OAuth client IDs, resources) from `~/.gradle/gradle.properties` (with environment-variable fallback) exposed as `BuildConfig` fields; never commit real values.
- Allow blank values in debug builds and unit tests, and attach the non-blank verification task to `packageRelease` / `bundleRelease` — **not** `preReleaseBuild`, which also runs during release unit tests.
- Enable `isMinifyEnabled = true` and `isShrinkResources = true` on `release` builds; a release build is not verified until its minified, signed APK runs on a device or emulator.
- **Memory trap:** idle Gradle + Kotlin daemons hold ~8 GiB of RAM. On memory-constrained hosts or parallel CI/preflight runs, pass `--no-daemon -Dorg.gradle.jvmargs=-Xmx2g -Dkotlin.compiler.execution.strategy=in-process`.

## In-app updates

Using `gpui-mobile-updater` is mandatory for in-app updates, including in apps without Rust. Read [Android app updates](app-updates.md) before adding, changing or publishing them.

## Architecture and Kover coverage

- Keep domain decisions, parsers, state machines, and formatters in plain Kotlin packages separated from Compose `ui` and Android framework glue, and enforce **90% line coverage** with `:app:koverVerify`.
- Exclude only the Compose `ui` package, thin Android glue adapters (activities, services, receivers, workers, Keystore/DataStore wrappers), and generated classes (`BuildConfig`, `R`, `*ComposableSingletons*`, `*$$serializer`).

## Compose UI, icons, and Roborazzi visual testing

- **Icons:** use Material Symbols Outlined vector drawables (`res/drawable/ic_*.xml` via `painterResource`); never add `material-icons-extended` (bloats unminified debug APKs by tens of MB). Drive light/dark colors solely from Material 3 theme roles.
- **Robolectric + Roborazzi:** put Compose UI/screenshot tests in `src/testDebug` with `robolectric.pixelCopyRenderMode = hardware` (otherwise elevation shadows fail to render). Reusable templates live in `assets/android/testing/` ([ScreenshotSupport.kt](../../assets/android/testing/ScreenshotSupport.kt), [HomeScreenScreenshotTest.kt](../../assets/android/testing/HomeScreenScreenshotTest.kt)).
- **Capture matrix:** test at `360dp`, `412dp`, and `360dp` at `fontScale = 1.3`. When maintaining a committed UI catalog, render at `412dp` `mdpi` (`1px/dp`) for small Git diffs and register the catalog directory as a Gradle test task input so edits invalidate build caches.
- **Blinking cursor trap:** screens/dialogs with a focused `TextField` hang `waitForIdle()` forever; set `mainClock.autoAdvance = false` and advance the clock explicitly.
- **Full-page scrolling capture:** render in a tall window (`6000dp`), measure the lowest leaf semantics node's `boundsInRoot.bottom`, resize the root container to that height + bottom padding, then capture.

## OIDC sign-in (AppAuth)

Use AppAuth (`net.openid:appauth`) with a public OIDC client, redirect URI `<applicationId>:/oauth2redirect` (`manifestPlaceholders["appAuthRedirectScheme"] = applicationId`), and scopes `openid profile offline_access <api-scope>`. Encrypt stored tokens with Android Keystore and set `android:allowBackup="false"` plus `dataExtractionRules` so device transfers do not copy undecryptable Keystore blobs.
