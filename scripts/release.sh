#!/usr/bin/env bash
# Cut a release: test, fast-forward main onto development, bump the version,
# push the tag (GitHub Actions then builds a draft release), and bring the
# version-bump commit back into development.
#
# Usage: scripts/release.sh <x.y.z>
# Run from the development or main branch with a clean working tree.

set -euo pipefail

version="${1:-}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Usage: scripts/release.sh <x.y.z>" >&2
  exit 1
fi

cd "$(git rev-parse --show-toplevel)"

start_branch="$(git branch --show-current)"
if [[ "$start_branch" != "development" && "$start_branch" != "main" ]]; then
  echo "Run this from development or main (you are on '$start_branch')." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "The working tree has uncommitted changes. Commit or stash them first." >&2
  exit 1
fi

if git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then
  echo "Tag v$version already exists." >&2
  exit 1
fi

git fetch origin
if ! git merge-base --is-ancestor origin/main main; then
  echo "Local main is missing commits from origin/main. Pull main first." >&2
  exit 1
fi

trap 'echo; echo "Release stopped. You are on branch: $(git branch --show-current)" >&2' ERR

echo "== Running checks"
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml

echo "== Fast-forwarding main"
git checkout main
if [[ "$start_branch" == "development" ]]; then
  git merge --ff-only development
fi

echo "== Bumping version to $version"
npm version "$version"
git push origin main --follow-tags

echo "== Bringing the version bump back into development"
git checkout development
git merge --ff-only main

echo
echo "Released v$version. GitHub Actions is building the draft release."
echo "development now includes the version-bump commit (not pushed)."
