#!/bin/bash

# Fetch what /commons is built from: legalese/commons main, with only each
# law's subject.json, each encoding's encoding.json and the .l4 files checked
# out. Blobless and sparse, so the rest of the repository stays on GitHub
# (about 80 MB, 10 seconds). scripts/build-commons.mjs reads it.

set -e

REPO_URL="https://github.com/legalese/commons.git"
BRANCH="main"
DIR=".commons"

echo "Fetching legalese/commons..."

rm -rf "$DIR"
git clone --quiet --filter=blob:none --no-checkout --depth 1 --branch "$BRANCH" "$REPO_URL" "$DIR"
cd "$DIR"
git sparse-checkout set --no-cone \
  '/subjects/**/subject.json' \
  '/subjects/**/encoding.json' \
  '/subjects/**/*.l4'
# After --no-checkout the index is empty: read HEAD into it and write the
# sparse files (their contents are fetched in one batch).
git read-tree -mu HEAD

echo "legalese/commons $(git log -1 --format='%h, %cs') fetched to $DIR"
