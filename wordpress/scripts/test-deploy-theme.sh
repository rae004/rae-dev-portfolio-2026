#!/usr/bin/env bash
#
# Tests for deploy-theme.sh. Builds a throwaway WordPress-shaped directory,
# serves its themes folder with PHP's built-in web server, and runs real
# deploys against it. Needs bash, php, curl, tar and sha256sum; touches
# nothing outside its temp directory.
#
#   bash wordpress/scripts/test-deploy-theme.sh
#
# A build "breaks the site" here by shipping without smoke.json, which makes
# the smoke URL return 404 once that build is live.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY="$SCRIPT_DIR/deploy-theme.sh"
WORK="$(mktemp -d)"
PORT=$((20000 + RANDOM % 20000))
THEME="rae-portfolio"
SERVER_PID=""
PASSED=0
FAILED=0

cleanup() {
	[ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
	rm -rf "$WORK"
}
trap cleanup EXIT

pass() {
	PASSED=$((PASSED + 1))
	printf '  ok    %s\n' "$1"
}
fail() {
	FAILED=$((FAILED + 1))
	printf '  FAIL  %s\n' "$1"
	[ -n "${2-}" ] && printf '        %s\n' "$2"
}
check() {
	# check "description" command...
	local description="$1"
	shift
	if "$@" >/dev/null 2>&1; then pass "$description"; else fail "$description" "command failed: $*"; fi
}
check_eq() {
	# check_eq "description" expected actual
	if [ "$2" = "$3" ]; then pass "$1"; else fail "$1" "expected '$2', got '$3'"; fi
}

# ---------- fixtures ----------

WP_ROOT=""
THEMES=""
RELEASES=""
RELOADS=""

# A fresh fake WordPress root per test group, with a plain (non-symlink)
# theme directory already "installed by hand".
new_site() {
	WP_ROOT="$WORK/site-$RANDOM$RANDOM"
	THEMES="$WP_ROOT/wp-content/themes"
	RELEASES="$WP_ROOT/wp-content/theme-releases/$THEME"
	RELOADS="$WP_ROOT/reloads.log"
	mkdir -p "$THEMES/$THEME"
	printf '/* Theme Name: Hand Installed */\n' >"$THEMES/$THEME/style.css"
	printf '<?php // hand installed\n' >"$THEMES/$THEME/functions.php"
	printf '{"ok":true,"build":"hand"}\n' >"$THEMES/$THEME/smoke.json"

	[ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
	php -S "127.0.0.1:$PORT" -t "$THEMES" >/dev/null 2>&1 &
	SERVER_PID=$!
	for _ in 1 2 3 4 5 6 7 8 9 10; do
		curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
		sleep 0.3
	done
}

# make_build NAME [broken|badphp|nostyle|traversal]  -> prints the tarball path
make_build() {
	local name="$1" kind="${2-good}" src="$WORK/src-$1-$RANDOM" tarball="$WORK/$1-$RANDOM.tar.gz"
	mkdir -p "$src/includes"
	printf '/* Theme Name: Build %s */\n' "$name" >"$src/style.css"
	printf '<?php // build %s\n' "$name" >"$src/functions.php"
	printf '<?php // include for %s\n' "$name" >"$src/includes/thing.php"
	printf '{"ok":true,"build":"%s"}\n' "$name" >"$src/smoke.json"
	case "$kind" in
	broken) rm "$src/smoke.json" ;;
	badphp) printf '<?php this is not php(\n' >"$src/includes/thing.php" ;;
	nostyle) rm "$src/style.css" ;;
	esac
	if [ "$kind" = "traversal" ]; then
		mkdir -p "$src/sub"
		# -P keeps the ../ in the member names instead of stripping it.
		tar -P -czf "$tarball" -C "$src/sub" ../style.css ../functions.php ../smoke.json 2>/dev/null
	else
		tar -czf "$tarball" -C "$src" .
	fi
	printf '%s' "$tarball"
}

sha() { sha256sum "$1" | cut -d ' ' -f 1; }

# deploy TARBALL VERSION [extra args...]; sets RC and OUT
RC=0
OUT=""
deploy() {
	local tarball="$1" version="$2"
	shift 2
	OUT="$(bash "$DEPLOY" \
		--tarball "$tarball" --sha256 "$(sha "$tarball")" --version "$version" \
		--wp-root "$WP_ROOT" --theme "$THEME" \
		--reload-cmd "echo reload >> '$RELOADS'" \
		--smoke-url "http://127.0.0.1:$PORT/$THEME/smoke.json" \
		--owner "$(id -un):$(id -gn)" "$@" 2>&1)"
	RC=$?
}

live_build() { curl -s "http://127.0.0.1:$PORT/$THEME/smoke.json" | sed -n 's/.*"build":"\([^"]*\)".*/\1/p'; }
release_count() { find "$RELEASES" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' '; }
reload_count() { [ -f "$RELOADS" ] && wc -l <"$RELOADS" | tr -d ' ' || echo 0; }

# ---------- tests ----------

echo "First deploy over a hand-installed theme"
new_site
deploy "$(make_build one)" v1 --build-id tree-one
check_eq "exits 0" 0 "$RC"
check "live theme is now a symlink" test -L "$THEMES/$THEME"
check_eq "serves the new build" one "$(live_build)"
check "hand-installed theme kept as a pre-deploy release" bash -c "ls -d '$RELEASES'/pre-deploy-* && grep -q 'Hand Installed' '$RELEASES'/pre-deploy-*/style.css"
check "marker records the version" grep -q '^version=v1$' "$THEMES/$THEME/DEPLOYED_VERSION"
check "marker records the build id" grep -q '^build_id=tree-one$' "$THEMES/$THEME/DEPLOYED_VERSION"
check_eq "reloaded the web server once" 1 "$(reload_count)"
check "nested files were unpacked" test -f "$THEMES/$THEME/includes/thing.php"

echo "Second deploy"
deploy "$(make_build two)" v2 --build-id tree-two
check_eq "exits 0" 0 "$RC"
check_eq "serves the newer build" two "$(live_build)"
check "no stray swap symlink left behind" bash -c "! ls '$THEMES' | grep -q swap"

echo "Same build again"
BEFORE="$(release_count)"
deploy "$(make_build two-again)" v2 --build-id tree-two
check_eq "exits 0" 0 "$RC"
check "reports nothing to do" grep -q 'already live' <<<"$OUT"
check_eq "creates no new release" "$BEFORE" "$(release_count)"
check_eq "still serves the same build" two "$(live_build)"

echo "Same build with --force"
deploy "$(make_build two-forced)" v2 --build-id tree-two --force
check_eq "exits 0" 0 "$RC"
check_eq "deploys it anyway" two-forced "$(live_build)"

echo "PHP syntax error"
new_site
deploy "$(make_build good)" v1
RELOADS_BEFORE="$(reload_count)"
BEFORE="$(release_count)"
deploy "$(make_build bad badphp)" v2
check_eq "exits 1 (failed before the swap)" 1 "$RC"
check_eq "live theme untouched" good "$(live_build)"
check_eq "half-built release removed" "$BEFORE" "$(release_count)"
check_eq "web server not reloaded" "$RELOADS_BEFORE" "$(reload_count)"
check "says why" grep -q -i 'syntax' <<<"$OUT"

echo "Build that lints clean but breaks the site"
new_site
deploy "$(make_build good)" v1
deploy "$(make_build bad broken)" v2
check_eq "exits 2 (rolled back)" 2 "$RC"
check_eq "previous build is serving again" good "$(live_build)"
check "failed release kept aside for inspection" bash -c "ls -d '$RELEASES'/v2-*.failed"
check "reports the rollback" grep -q 'rolled back' <<<"$OUT"
deploy "$(make_build fixed)" v3
check_eq "a later good build still deploys" 0 "$RC"
check_eq "and serves" fixed "$(live_build)"

echo "Broken build as the very first automated deploy"
new_site
deploy "$(make_build bad broken)" v1
check_eq "exits 2 (rolled back)" 2 "$RC"
check_eq "hand-installed theme is serving again" hand "$(live_build)"

echo "Rejected inputs"
new_site
deploy "$(make_build good)" v1
GOOD="$(make_build other)"
OUT="$(bash "$DEPLOY" --tarball "$GOOD" --sha256 "$(printf '0%.0s' {1..64})" --version v2 --wp-root "$WP_ROOT" --reload-cmd "" --smoke-url "" 2>&1)"
check_eq "checksum mismatch exits 1" 1 "$?"
check "checksum mismatch is reported" grep -q 'checksum mismatch' <<<"$OUT"
check_eq "checksum mismatch leaves the live theme alone" good "$(live_build)"
deploy "$(make_build x nostyle)" v2
check_eq "tarball without style.css exits 1" 1 "$RC"
deploy "$(make_build x traversal)" v2
check_eq "tarball with ../ paths exits 1" 1 "$RC"
deploy "$GOOD" 'v2; rm -rf /'
check_eq "version with shell characters exits 1" 1 "$RC"
bash "$DEPLOY" --tarball /nonexistent.tar.gz --sha256 "$(printf '0%.0s' {1..64})" --version v2 --wp-root "$WP_ROOT" >/dev/null 2>&1
check_eq "missing tarball exits 1" 1 "$?"
bash "$DEPLOY" --version v2 >/dev/null 2>&1
check_eq "missing required arguments exits 1" 1 "$?"
check_eq "live theme survived all of the above" good "$(live_build)"

echo "Pruning"
new_site
for n in 1 2 3 4 5; do
	deploy "$(make_build "b$n")" "v$n"
	sleep 1
done
check_eq "keeps three releases by default" 3 "$(release_count)"
check_eq "newest is live" b5 "$(live_build)"
check "previous release is among those kept" bash -c "ls -d '$RELEASES'/v4-*"
check "oldest releases are gone" bash -c "! ls -d '$RELEASES'/v1-* 2>/dev/null"

echo "Concurrent deploys"
new_site
deploy "$(make_build good)" v1
(
	exec 9>"$RELEASES/.deploy.lock"
	flock 9
	sleep 3
) &
LOCK_PID=$!
sleep 0.5
deploy "$(make_build second)" v2
check_eq "second deploy refuses to run" 1 "$RC"
check "and says another deploy is running" grep -q 'already running' <<<"$OUT"
wait "$LOCK_PID"

echo
echo "$PASSED passed, $FAILED failed"
[ "$FAILED" -eq 0 ]
