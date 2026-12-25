#!/usr/bin/env bash
# Print the folder with the gpui-mobile-updater that gradle.properties pins, and fetch it first if it is missing.
set -euo pipefail
cd "$(dirname "$0")/.."
# A Git hook that runs a build points these at this repository.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
commit=$(sed -n 's/^updater\.commit=//p' gradle.properties)
[[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo "updater.sh: set updater.commit in gradle.properties to a full commit" >&2; exit 1; }
folder=$PWD/.cache/gpui-mobile-updater/$commit
if [[ ! -d $folder ]]; then
    mkdir -p "$(dirname "$folder")"
    staging=$(mktemp -d "$folder.XXXXXX")
    trap 'rm -rf "$staging"' EXIT
    git -C "$staging" init --quiet
    git -C "$staging" fetch --quiet --depth 1 https://github.com/alexgorbatchev/gpui-mobile-updater.git "$commit" >&2
    git -C "$staging" checkout --quiet --detach FETCH_HEAD
    # Another build may have fetched it meanwhile.
    [[ -d $folder ]] || mv "$staging" "$folder"
fi
echo "$folder"
