#!/usr/bin/env bash
# Publish a signed APK as a GitHub release, for installed copies to update to.
#
#   scripts/release-update.sh NOTES.md SIGNED.apk [--previous OLD.apk]...
#
# Each --previous APK is one that was published before, as signed, and gets a
# smaller download. Needs gh, signed in to GitHub, jq and the Android build
# tools, and Rust to make smaller downloads.
set -euo pipefail
cd "$(dirname "$0")/.."
repo={{RELEASE_REPO}} app={{SLUG}} title={{SHELL_TITLE}}
(($# >= 2)) || { sed -n '2,/^set/s/^# \{0,1\}//p' "$0" >&2; exit 2; }
notes=$1 apk=$2
shift 2
fail() { echo "release-update.sh: $1" >&2; exit 1; }
[[ $(git branch --show-current) == main && -z $(git status --porcelain) ]] || fail "Commit everything on main first"
git fetch --quiet --tags origin
[[ $(git rev-parse HEAD) == "$(git rev-parse origin/main)" ]] || fail "main differs from origin/main"
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)

version=$("$tools/aapt2" dump badging "$apk" | sed -n "s/^package:.* versionName='\([^']*\)'.*/\1/p")
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "$apk has no MAJOR.MINOR.PATCH version"
signer=$("$tools/apksigner" verify --print-certs "$apk" | sed -n 's/.*certificate SHA-256 digest: //p')
pinned=$(openssl x509 -in release-signing-cert.pem -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr A-F a-f)
[[ $signer == "$pinned" ]] || fail "$apk is not signed with the release key"
tag=v$version
! git rev-parse --quiet --verify "refs/tags/$tag" >/dev/null || fail "$tag exists. Raise the version"

mkdir -p .tmp
work=$(mktemp -d "$PWD/.tmp/release.XXXXXX")
trap 'rm -rf "$work"' EXIT
cp "$apk" "$work/$app.apk"
updater=$(scripts/updater.sh)
bash "$updater/scripts/manifest.sh" --notes "$notes" --output "$work/update.json" \
    --base-url "https://github.com/$repo/releases/download/$tag" "$@" "$work/$app.apk" >"$work/patches"
files=("$work/$app.apk" "$work/update.json")
while IFS= read -r patch; do files+=("$patch"); done <"$work/patches"

git tag "$tag"
git push --quiet origin "$tag"
gh release create "$tag" --repo "$repo" --verify-tag --title "$title $version" --notes-file "$notes" "${files[@]}"
