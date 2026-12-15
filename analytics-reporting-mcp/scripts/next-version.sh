#!/usr/bin/env bash
# Prints the next version of analytics-reporting-mcp, without the tag prefix,
# or prints nothing when there is nothing to release.
#
#   auto   bump from the conventional commits that touch analytics-reporting-mcp/,
#          context/ or prompts/ since the last release: breaking change major, feat
#          minor, anything else patch.
#   patch  as auto, but release a patch when no commit touched the folders.
#
# Usage: scripts/next-version.sh [auto|patch]
set -euo pipefail

readonly TAG_PREFIX="analytics-reporting-mcp-v"
readonly INITIAL_VERSION="0.1.0"
readonly GIT_CLIFF_VERSION="2.14.2"

mode="${1:-auto}"
if [[ "$mode" != "auto" && "$mode" != "patch" ]]; then
  echo "usage: $0 [auto|patch]" >&2
  exit 2
fi

cd "$(git rev-parse --show-toplevel)"

latest_tag="$(git tag --list "${TAG_PREFIX}*" --sort=-v:refname | head -n 1)"
if [[ -z "$latest_tag" ]]; then
  echo "$INITIAL_VERSION"
  exit 0
fi
current="${latest_tag#"$TAG_PREFIX"}"

# The explicit range starts at the latest tag even when that tag is on a commit
# outside the folder (a manual patch release), which git-cliff would skip.
bumped="$(npx --yes "git-cliff@${GIT_CLIFF_VERSION}" \
  --config analytics-reporting-mcp/cliff.toml --bumped-version "${latest_tag}..HEAD" 2>/dev/null)"
bumped="${bumped#"$TAG_PREFIX"}"

if [[ "$bumped" != "$current" ]]; then
  echo "$bumped"
  exit 0
fi

if [[ "$mode" == "patch" ]]; then
  IFS=. read -r major minor patch <<<"$current"
  echo "${major}.${minor}.$((patch + 1))"
fi
