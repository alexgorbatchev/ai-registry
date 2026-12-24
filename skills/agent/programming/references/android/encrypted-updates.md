# Android encrypted self-hosted updates

Pattern for delivering in-app APK updates from a public GitHub Releases repository without exposing private `BuildConfig` URLs or storing a GitHub token on the device: encrypt each signed APK with a pre-provisioned 32-byte AES-256 key and decrypt and verify it on-device before invoking Android's installer.

Publish to the shared `bins` repository as [Private apps with public downloads](../releases.md#private-apps-with-public-downloads) describes. `GitHubAppUpdateSource.kt` instead expects a repository with one app and `android-v<versionCode>` tags. For `bins`, make it read `<app>/update.json`: its release list covers only the newest 30 releases of all apps together.

Drop-in Kotlin templates live under `assets/android/updates/`:

- [EncryptedUpdateBundle.kt](../../assets/android/updates/EncryptedUpdateBundle.kt): chunked AES-256-GCM decryptor
- [GitHubAppUpdateSource.kt](../../assets/android/updates/GitHubAppUpdateSource.kt): GitHub Releases checker + `ApkIdentity` verifier
- [AppUpdateInstaller.kt](../../assets/android/updates/AppUpdateInstaller.kt): `AtomicFile` key store (`noBackupFilesDir`), `PackageManager` signer check, `FileProvider` + `ACTION_VIEW` install intent
- [EncryptedUpdateBundleTest.kt](../../assets/android/updates/EncryptedUpdateBundleTest.kt): unit and `MockWebServer` tests
- [android_update_paths.xml](../../assets/android/updates/android_update_paths.xml): `FileProvider` cache-path XML

## Wire format

- **Header (24 bytes, passed as AAD on every chunk):**
  - Bytes `0..7`: 8-byte ASCII magic (default `ANDAPK1\n`)
  - Bytes `8..15`: 8-byte random nonce prefix
  - Bytes `16..19`: big-endian `int32` `versionCode` (`1..2_100_000_000`)
  - Bytes `20..23`: big-endian `int32` plaintext APK byte size (`1..134_217_728`, max 128 MiB)
- **Records:** plaintext split into `1 MiB` (`1,048,576` byte) chunks, each encrypted with **AES-256-GCM** (128-bit tag), 12-byte nonce `prefix[0..7] || uint32be(chunkIndex)` starting at `0`, AAD = exact 24-byte header.
- **Integrity:** trailing bytes, truncation, version mismatch, header edits, or chunk tampering fail authentication before any APK is exposed.

## Provisioning and on-device verification

- **Bootstrap build:** embed the 32-byte key in `BuildConfig` only for the initial private ADB install and pass `--no-configuration-cache --no-build-cache` so the key cannot leak into cached normal builds. Persist the key atomically into `context.noBackupFilesDir` on first launch (preserving any already-stored key), then delete the bootstrap APK and any temporary key files.
- **Archive verification before install:** decrypt into app-private `cacheDir`, verify the header `versionCode` matches the offered version, verify the archive's `packageName` equals the installed app, `longVersionCode == expectedVersionCode` and strictly exceeds the installed `longVersionCode`, and `apkContentsSigners` matches the installed app's signers. Delete the staged APK on any error or after install completes.
- **Signer pinning:** commit only the public signing certificate PEM (`release-signing-cert.pem`) into the app repo—never the keystore or symmetric update key—and verify every signed release APK against it before encrypting and publishing.
