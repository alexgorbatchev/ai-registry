# Release policy

Use the repository’s release pipeline when available; inspect its configuration before manually creating a competing release or uploading artifacts.

## Release notes

Write `## Summary` with preferably 2–5 concise bullets about user-visible changes or operational impact verified in the shipped commit range. Exclude routine version bumps and housekeeping; say directly when a release contains only documentation or infrastructure changes. Omit installation instructions and commit lists/changelogs unless requested. Generated notes are draft material, not the final text; apply these preferences to notes published by automation too.

## Publication safeguards

- Authorization to make a change that reaches its consumers only through a release, such as a fix to a published library that another project needs, also authorizes releasing it. The owner's JavaScript packages and Rust crates do not need a release for this: consumers pin a commit under **The owner's packages** in [Libraries and dependencies](../SKILL.md#libraries-and-dependencies). After the change is integrated and the release pipeline's required checks pass, bump the version, create the tag and publish through the repository's release pipeline without asking again. Do not release for review-only requests, work that stops at an open PR, or explicit limits such as "do not release"; other releases need existing authorization. Create a missing tag only at an unambiguous authorized commit, and verify its remote target before publishing. Never silently tag the default branch or replace an existing tag. For manual GitHub release creation from an existing tag, use `--verify-tag`.
- Replace an existing asset only with explicit authorization covering that asset, its replacement, and deletion risk (`gh release upload --clobber` deletes before uploading). Reuse prior approval; when details or authorization are missing, prepare the work and suspend only the dependent publication.
- Verify the published repository, tag, title, notes, draft/prerelease/latest state, and expected assets; report the release URL.

## Private apps with public downloads

When a private app needs downloads that work without a login, such as in-app updates, publish encrypted packages in the owner's public [bins](https://github.com/alexgorbatchev/bins) repository. All such apps share it. Do not create a release repository per app, make the source repository public, or put a GitHub token in the app. Publishing an app there for the first time needs the owner's approval.

- **Layout:** Attach the packages to a release tagged `<app>-v<version>`. Commit the app's update manifest as `<app>/update.json` on `main`; apps read it from `https://raw.githubusercontent.com/alexgorbatchev/bins/main/<app>/update.json`. Never use `releases/latest`, which can belong to another app.
- **Order:** Upload the packages, download them without credentials and check that they decrypt to the signed originals, then commit `update.json`. That commit offers the update to installed copies.
- **What to encrypt:** Encrypt the package and every patch or other file derived from it. Tags, file names, `update.json` and release notes stay public, so keep private addresses, hostnames and tokens out of them.
- **Keys:** Never upload a key or a build that contains one. Install that build directly on the device. Give an app its own key if anyone other than the owner receives it, because a key shared between apps opens all of their packages.

Android apps whose source repository is private always publish updates this way, through the updater and key handling in [Android app updates](android/app-updates.md).
