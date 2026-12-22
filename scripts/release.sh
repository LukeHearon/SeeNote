#!/usr/bin/env bash
# Cut a release: test, fast-forward main onto development, bump the version,
# push the tag (GitHub Actions then builds a draft release), and bring the
# version-bump commit back into development. With a notes file, the draft is
# created here with those notes, and the build uploads its files into it.
#
# Usage: scripts/release.sh <x.y.z> [notes.md]
# Run from the development or main branch with a clean working tree.

set -euo pipefail

version="${1:-}"
notes="${2:-}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Usage: scripts/release.sh <x.y.z> [notes.md]" >&2
  exit 1
fi

if [[ -n "$notes" ]]; then
  if [[ ! -s "$notes" ]]; then
    echo "Release notes file '$notes' is missing or empty." >&2
    exit 1
  fi
  if ! gh auth status >/dev/null 2>&1; then
    echo "Attaching release notes needs the GitHub CLI, logged in (gh auth login)." >&2
    exit 1
  fi
  # Absolute, because the script changes directory below.
  notes="$(cd "$(dirname "$notes")" && pwd)/$(basename "$notes")"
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

if [[ -n "$notes" ]]; then
  echo "== Creating the draft release with notes"
  # tauri-action reuses a draft with this tag. The title matches the workflow's.
  gh release create "v$version" --draft --verify-tag \
    --title "SeeNote v$version" --notes-file "$notes" ||
    echo "Could not create the draft. Add the notes on GitHub once the build has made it." >&2
fi

echo "== Bringing the version bump back into development"
git checkout development
git merge --ff-only main

echo
echo "Released v$version. GitHub Actions is building the draft release."
echo "development now includes the version-bump commit (not pushed)."
