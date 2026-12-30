# Android app updates

Every Android app that updates itself outside an app store must use [`android-updater-kit`](https://github.com/alexgorbatchev/android-updater-kit), whether its interface is GPUI, Blood, Compose or plain Java. Never write another update checker, downloader, decryptor or installer, and never add another update library. Replace an existing one with this kit when working on an app's updates. If it lacks something an app needs, add it there.

- **Integrate:** Follow the kit's README at the commit the app pins. Rust apps add the crate and compile its Java files. Blood apps add the `blood` package from the same commit and compile its Java files. Apps without Rust or Blood compile the Java files alone.
- **Pin:** Pin a full commit SHA under **The owner's packages** in [Libraries and dependencies](../../SKILL.md#libraries-and-dependencies). Take the Java files and the release scripts from that same commit, so the app and its manifests agree.
- **Show the notes:** Draw every release note with the offered update. The release scripts refuse a release without notes.
- **Show accurate errors:** Display the updater's actual failure `detail` (`state.failure_message()` in Rust and Blood, or `state.detail` in Java) whenever it is non-empty. Never hardcode `"Check your Wi-Fi"` or `"Check your connection"` for `Unreachable` or `Network`, since those states also cover HTTP 404/5xx, invalid manifests, TLS failures, and timeouts while online.

## Where to publish

| Source repository | Publish to | Encryption |
| :--- | :--- | :--- |
| Private | The owner's public [`alexgorbatchev/bins`](https://github.com/alexgorbatchev/bins) repository, under [Private apps with public downloads](../releases.md#private-apps-with-public-downloads) | Required |
| Public | The app's own GitHub Releases | Only if the APK contains private data |

Write the manifest, patches and encrypted files with the crate's `scripts/manifest.sh`, passing `--key` when encryption is required.

## Keys and signing

- **Give a phone the key:** Make a build that contains the key with the crate's `scripts/with-key.sh`, install it over ADB, open the app once, then delete that build and any temporary copy of the key. Never publish either.
- **Pin the signer:** Commit only the public signing certificate (`release-signing-cert.pem`) to the app's repository, never the keystore or the update key. Verify each signed release APK against that certificate before publishing.

## Compose templates

`assets/android/updates/` connects a Compose app to the crate. Replace the `{{...}}` placeholders when copying a file.

- [AppUpdates.kt](../../assets/android/updates/AppUpdates.kt) holds the one updater of the process, and [UpdateView.kt](../../assets/android/updates/UpdateView.kt) and [UpdateCard.kt](../../assets/android/updates/UpdateCard.kt) show every state, with tests in [UpdateViewTest.kt](../../assets/android/updates/UpdateViewTest.kt) and [UpdateCardScreenshotTest.kt](../../assets/android/updates/UpdateCardScreenshotTest.kt).
- [updater.sh](../../assets/android/updates/updater.sh) fetches `android-updater-kit` at the `updater.commit` in `gradle.properties` for apps without Rust. Copy its `android/java` without `NativeBridge.java` into a generated source directory, and exclude the package `io.github.alexgorbatchev.updater` from Kover.
- [release-encrypted.sh](../../assets/android/updates/release-encrypted.sh) publishes for a private source repository, and [release-public.sh](../../assets/android/updates/release-public.sh) for a public one.
