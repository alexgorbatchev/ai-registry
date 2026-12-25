#!/usr/bin/env bash
# Publish a signed APK, encrypted, for installed copies to update to.
#
#   scripts/release-update.sh KEY NOTES.md SIGNED.apk [--previous OLD.apk]...
#
# KEY is the 32-byte update key. NOTES.md and the version are public. Each
# --previous APK is one that was published before, as signed, and gets a smaller
# download. Needs gh, signed in to GitHub, jq, Rust and the Android build tools.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
repo={{RELEASE_REPO}} app={{SLUG}} title={{SHELL_TITLE}}
(($# >= 3)) || { sed -n '2,/^set/s/^# \{0,1\}//p' "$0" >&2; exit 2; }
key=$1 notes=$2 apk=$3
shift 3
fail() { echo "release-update.sh: $1" >&2; exit 1; }
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)

version=$("$tools/aapt2" dump badging "$apk" | sed -n "s/^package:.* versionName='\([^']*\)'.*/\1/p")
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "$apk has no MAJOR.MINOR.PATCH version"
signer=$("$tools/apksigner" verify --print-certs "$apk" | sed -n 's/.*certificate SHA-256 digest: //p')
pinned=$(openssl x509 -in release-signing-cert.pem -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr A-F a-f)
[[ $signer == "$pinned" ]] || fail "$apk is not signed with the release key"
tag=$app-v$version
base=https://github.com/$repo/releases/download/$tag
published=$(gh api "repos/$repo/releases" --paginate --jq '.[].tag_name')
[[ $'\n'$published$'\n' != *$'\n'$tag$'\n'* ]] || fail "$tag is already published. Raise the version"

mkdir -p .tmp
work=$(mktemp -d "$PWD/.tmp/release.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/public"
cp "$apk" "$work/$app.apk"
updater=$(scripts/updater.sh)
bash "$updater/scripts/manifest.sh" --notes "$notes" --base-url "$base" --output "$work/public/update.json" \
    --key "$key" "$@" "$work/$app.apk"

# The source is private, so nothing readable may leave this machine.
files=("$work"/public/*.enc)
for file in "${files[@]}"; do
    [[ $(head -c 7 "$file") == ANDAPK1 ]] || fail "$(basename "$file") is not encrypted"
done
jq -e '[.apks[] | ., (.patches.from // {})[] | .encryption == "ANDAPK1"] | length > 0 and all' \
    "$work/public/update.json" >/dev/null || fail "The manifest lists an unencrypted download"

gh release create "$tag" "${files[@]}" --repo "$repo" --title "$title $version" --notes-file "$notes" --latest=false
for file in "${files[@]}"; do
    curl -fsSL --retry 5 --retry-all-errors "$base/$(basename "$file")" | cmp - "$file" ||
        fail "$(basename "$file") does not download as uploaded. The update is not offered yet"
done

# This commit offers the update to installed copies.
path=repos/$repo/contents/$app/update.json
change=(-f "message=$title $version" -f "content=$(base64 <"$work/public/update.json" | tr -d '\n')" -f branch=main)
if old=$(gh api "$path" --jq .sha 2>/dev/null); then change+=(-f "sha=$old"); fi
gh api -X PUT "$path" "${change[@]}" --jq .commit.html_url
