#!/usr/bin/env bash
# deploy-frontend.yml holds the dist/ digest helper twice (build job and deploy
# job; the deploy job has no checkout to share a script). Fail if they differ.
set -euo pipefail
f="${1:-.github/workflows/deploy-frontend.yml}"
blocks=$(awk '/# BEGIN tree-digest/{n++} /# BEGIN tree-digest/,/# END tree-digest/{print n": "$0}' "$f")
a=$(grep '^1: ' <<<"$blocks" | sed 's/^1: *//')
b=$(grep '^2: ' <<<"$blocks" | sed 's/^2: *//')
if [ "$(grep -c '# BEGIN tree-digest' "$f")" != 2 ] || [ -z "$a" ]; then
  echo "Expected exactly two tree-digest blocks in $f" >&2; exit 1
fi
if [ "$a" != "$b" ]; then
  echo "The two tree-digest blocks in $f differ:" >&2
  diff <(echo "$a") <(echo "$b") >&2 || true
  exit 1
fi
echo "tree-digest blocks match"
