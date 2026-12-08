---
name: apple-notarize-app
description: Use when signing, notarizing, stapling, or verifying a macOS app for distribution outside the Mac App Store.
author: alexgorbatchev
metadata:
  created_on: 2026-10-26 14:46
  last_modified: 2026-12-08 11:37
  status: current
---

## Identify the artifact and credentials

Before asking setup questions, read `${APPLE_NOTARIZE_CONFIG:-$HOME/.config/apple-notarize-app/config.json}` when present. Use its `apple_id`, `team_id`, `notary_profile`, `signing_identity_sha1`, `password_env`, `password_source`, and `account_guidance` as machine defaults (expand `~` in paths). Explicit invocation settings and verified project configuration take precedence. Do not ask the user to repeat usable saved values; read `account_guidance` when signing or credentials need repair.

1. Resolve target app, version, architectures, intended output, and any existing release from the request and repository guidance. Distinguish local development builds, installed apps, and published downloads — checking one does not establish the status of the others. Ask if the target remains ambiguous while continuing independent inspection.
2. Inspect existing build and signing workflows first. Use the intended release artifact; never silently substitute a debug build, rebuild a released version from different source, bump its version, or move a release tag.
3. Verify `notarytool`, `stapler`, and the valid **Developer ID Application** identity + private key for the intended team (`security find-identity -v -p codesigning`). If the configured fingerprint changed, find the valid replacement for the same team rather than assuming membership is missing; resolve identity or team ambiguity before signing.
4. Validate the configured Keychain profile (default `AppleNotarization`) with `xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" --output-format json`. If the profile is missing or locked, validate the saved account, team, and configured app-specific password directly with `notarytool history` before requesting input. Load [references/setup.md](references/setup.md) for credential setup or repair.

Keep credential values out of chat, logs, repository files, and command tracing. Consult current Apple notarization docs and installed tool `--help` when platform flags are uncertain.

## Prepare and sign

1. Stage a copy in an ignored working directory with `ditto` (resolve app symlinks to the real bundle first), preserving the original artifact. Record bundle identifier, version, architectures, current signature, and entitlements.
2. Prefer the project's release/archive export workflow when it produces valid signatures and entitlements. For manual signing, sign nested frameworks, helpers, extensions, plug-ins, and executables inside-out, with the outer app last. Never use `codesign --deep` for signing or apply the main app's entitlements indiscriminately to nested targets.
3. Sign executables with Developer ID, hardened runtime (`--options runtime`), and secure timestamp (`--timestamp`). Keep verified production entitlements, exclude `com.apple.security.get-task-allow=true`, and never add broad runtime exceptions merely to pass notarization.
4. Require `codesign --verify --deep --strict --verbose=2 "$STAGED_APP"` to pass and inspect `codesign -d --verbose=4` plus entitlements for the intended Developer ID authority, TeamIdentifier, runtime flag, and timestamp. Reuse a valid existing signature; re-signing changes the CDHash and invalidates prior tickets.

## Submit and resolve the result

Archive with `ditto -c -k --sequesterRsrc --keepParent "$STAGED_APP" "$SUBMISSION_ZIP"`, submit via `xcrun notarytool submit "$SUBMISSION_ZIP" --output-format json` with the validated credentials, and persist the submission ID and archive SHA-256 in the ignored working directory. Use the same credentials for `notarytool wait` (`--timeout 60s`), `info`, and `log`.

- A wait timeout leaves Apple's submission running: keep waiting on the same ID instead of uploading duplicates. If submission output is lost, reconcile recent `notarytool history` against the artifact before retrying.
- Require explicit `Accepted` status. Fetch and inspect `notarytool log` even after acceptance to separate warnings from blocking errors. On rejection, fix the reported cause, repeat affected build/signing checks, and resubmit.
- Diagnose credential, network, and propagation failures before declaring a blocker. Retain submission IDs and staged artifacts when user action is required; report the exact missing prerequisite and continue independent authorized work. Never disable Gatekeeper or strip quarantine as a substitute for verification.

## Staple, package, and verify

After acceptance, staple to the `.app` (never its ZIP) and run all four independent checks: `xcrun stapler staple "$STAGED_APP"`, `xcrun stapler validate "$STAGED_APP"`, `codesign --verify --deep --strict --verbose=2 "$STAGED_APP"`, and `spctl --assess --type execute --verbose=4 "$STAGED_APP"` (require `Notarized Developer ID`, or the OS's documented equivalent).

1. Build the final distribution ZIP **after stapling** with `ditto -c -k --sequesterRsrc --keepParent`. Never distribute the pre-stapling submission ZIP, and never modify or re-sign executable contents after notarization without repeating submission and stapling.
2. Extract the final ZIP into a fresh directory and repeat stapler validation, strict `codesign --verify`, and Gatekeeper assessment on the extracted app. Run the project's release smoke check (especially if hardened runtime was newly enabled) and report any untested runtime behavior.
3. Generate SHA-256 checksums for the final archive using its basename. Preserve established asset filenames without adding signing-status suffixes unless requested. Publish only within authorized scope: inspect existing release assets first, replace or delete only when authorized, leave no obsolete assets or conflicting signing claims, and regenerate checksums and download links if an archive is renamed.
4. After an authorized upload, verify remote asset metadata and the downloaded artifact's checksum. Report the verified path or download link, submission status, stapling and Gatekeeper results, and any remaining blocker. Never claim another app or release is notarized based on this submission.

For DMG, PKG, or nested installers, preserve the requested format and apply its format-specific signing and stapling rules (ZIPs cannot carry stapled tickets themselves).
