## Check existing configuration

Load the local config from `SKILL.md` and follow its `account_guidance` and repository guidance before asking for account details. The config stores account metadata and credential locations only — never password or private-key contents. After setup, save verified reusable metadata there with owner-only permissions, outside public repositories.

Read only relevant credential names or metadata; never dump secret files or keychains. A certificate without its private key cannot sign. Never revoke or rotate certificates as routine setup. Credentials belong to the developer account/team (usable across apps), and an app-specific password is for Apple's notarization client rather than tied to one bundle.

Validate candidate profiles directly with `xcrun notarytool history`. If a profile is unavailable and the machine config provides `apple_id`, `team_id`, and an app-specific password source, validate with `--apple-id`, `--team-id`, and `--password`. Reuse that authentication for the task if the remote session cannot store a profile.

## Configure a reusable profile

1. Require active Apple Developer Program membership, a valid Developer ID Application identity + private key, and installed `notarytool` and `stapler`. Prefer a scoped `DEVELOPER_DIR` over changing the global developer directory when selecting Xcode/CLT.
2. Reuse configured account/team defaults (asking for missing details rather than guessing) and store credentials via `xcrun notarytool store-credentials` (check `--help` for Apple ID vs App Store Connect API key flags). Never pass `--no-validate`.
3. **Apple ID auth:** First check configured `password_env` in the environment, then load only its selected assignment from `password_source` with command tracing disabled (never source an unrelated secrets file in full). Pass via `--password "$VAR"` without printing or inlining literal values. Verify credential type from config/guidance — a variable named “key” (e.g., `APPLE_NOTARIZATION_KEY`) does not prove it is an App Store Connect API key. Prompt for local interactive entry only when no usable configured credential exists; never request passwords in chat.
4. **App Store Connect API key:** Keep the private key outside the repository; do not convert authentication methods or create new keys unnecessarily.
5. Verify with `xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" --output-format json` that authentication succeeds and matches the intended signing team (an empty history is valid).

On credential failure, retain the signed staging artifact and report the actual auth error without secrets, naming the exact prerequisite and local action needed (account approval alone does not install a signing identity or configure `notarytool`).
