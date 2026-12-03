# Android justfile

Android (Gradle/Kotlin) implementation of the [task automation contract](../cli/best-practices.md#task-automation-justfile). Read that contract first for the required recipes and the read-only `check` rule.

Generate `local.properties` (git-ignored) in every new worktree via `just setup` so plain `./gradlew` finds `ANDROID_HOME`. Keep the bundled Gradle 8.14.2 wrapper (`assets/android/gradle-wrapper/`) checked into the project.

```justfile
export ANDROID_HOME := env("ANDROID_HOME", if os() == "macos" { home_directory() / "Library" / "Android" / "sdk" } else { home_directory() / "Android" / "Sdk" })

gradle := "./gradlew --console=plain"

default:
    @just --list

# Write git-ignored local.properties with sdk.dir
setup:
    printf 'sdk.dir=%s\n' "$ANDROID_HOME" > local.properties

# Build the debug APK
build:
    {{gradle}} :app:assembleDebug

# Build the unsigned release APK
release:
    {{gradle}} :app:assembleRelease

# Run unit tests and enforce the 90% Kover coverage gate
test:
    {{gradle}} :app:testDebugUnitTest :app:koverVerify

# Run selected unit tests without the coverage gate
test-unit *args:
    {{gradle}} :app:testDebugUnitTest {{args}}

# Record Roborazzi screenshots into app/build/outputs/roborazzi
screenshots:
    {{gradle}} :app:recordRoborazziDebug :app:testDebugUnitTest --rerun --tests '*ScreenshotTest*'

# Run Android lint on the debug variant
lint:
    {{gradle}} :app:lintDebug

# Validate without modifying source files
check: test lint build

# Install the debug APK on the connected device
install:
    {{gradle}} :app:installDebug
```
