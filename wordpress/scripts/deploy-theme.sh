#!/usr/bin/env bash
#
# Install a build of the rae-portfolio theme on a WordPress instance, with
# automatic rollback if the site stops answering.
#
# Runs ON the instance (as root), normally invoked by the SSM deploy document
# from the theme deploy workflow. It can also be run by hand; see
# documentation/AWS_DEPLOYMENT_GUIDE.md -> "WordPress Theme Deploys".
#
# Layout it maintains:
#
#   wp-content/themes/<theme>            -> symlink to the live release
#   wp-content/theme-releases/<theme>/   one directory per deployed build
#
# The live theme is a symlink so a deploy (and a rollback) is one atomic
# rename. The first run converts an existing plain theme directory into a
# release named "pre-deploy-*", so nothing that was on the box is lost.
#
# Steps: verify checksum -> unpack to a new release -> lint every PHP file ->
# point the symlink at it -> reload the web server (clears opcache) -> smoke
# test the REST API -> on failure, point the symlink back and reload again.
#
# Exit codes: 0 deployed (or already live), 1 failed before the swap (live
# theme untouched), 2 failed after the swap and rolled back, 3 failed after
# the swap and the rollback could not be verified.

set -euo pipefail

TARBALL=""
SHA256=""
VERSION=""
BUILD_ID=""
WP_ROOT="/var/www/html"
THEME="rae-portfolio"
RELOAD_CMD="systemctl reload apache2"
SMOKE_URL="http://127.0.0.1/?rest_route=/wp/v2/skills&per_page=1"
OWNER=""
KEEP=3
FORCE=0

usage() {
	cat <<'EOF'
Usage: deploy-theme.sh --tarball PATH --sha256 HEX --version STRING [options]

Required:
  --tarball PATH     Theme tarball (.tar.gz) with the theme files at its root
  --sha256 HEX       Expected SHA-256 of the tarball
  --version STRING   Human-readable version being deployed (e.g. v1.10.0)

Options:
  --build-id ID      Identity of the theme source (e.g. its git tree hash). If
                     the live release has the same ID the deploy is skipped.
  --force            Deploy even if the same build ID is already live
  --wp-root DIR      WordPress root (default: /var/www/html)
  --theme NAME       Theme directory name (default: rae-portfolio)
  --reload-cmd CMD   Command that makes PHP pick up new code; "" to skip
                     (default: systemctl reload apache2)
  --smoke-url URL    URL that must return 200 with a JSON body; "" to skip
                     (default: the skills REST endpoint on 127.0.0.1)
  --owner USER:GROUP Owner for the release files (default: owner of themes/)
  --keep N           Releases to keep, including the live one (default: 3)
  -h, --help         Show this help
EOF
}

log() { printf '[deploy-theme] %s\n' "$*"; }
die() {
	printf '[deploy-theme] ERROR: %s\n' "$*" >&2
	exit 1
}

while [ $# -gt 0 ]; do
	case "$1" in
	--tarball) TARBALL="${2-}"; shift 2 ;;
	--sha256) SHA256="${2-}"; shift 2 ;;
	--version) VERSION="${2-}"; shift 2 ;;
	--build-id) BUILD_ID="${2-}"; shift 2 ;;
	--wp-root) WP_ROOT="${2-}"; shift 2 ;;
	--theme) THEME="${2-}"; shift 2 ;;
	--reload-cmd) RELOAD_CMD="${2-}"; shift 2 ;;
	--smoke-url) SMOKE_URL="${2-}"; shift 2 ;;
	--owner) OWNER="${2-}"; shift 2 ;;
	--keep) KEEP="${2-}"; shift 2 ;;
	--force) FORCE=1; shift ;;
	-h | --help) usage; exit 0 ;;
	*) usage >&2; die "unknown argument: $1" ;;
	esac
done

[ -n "$TARBALL" ] || die "--tarball is required"
[ -n "$SHA256" ] || die "--sha256 is required"
[ -n "$VERSION" ] || die "--version is required"
[ -f "$TARBALL" ] || die "tarball not found: $TARBALL"
[[ "$SHA256" =~ ^[0-9a-fA-F]{64}$ ]] || die "--sha256 must be 64 hex characters"
[[ "$THEME" =~ ^[A-Za-z0-9_-]+$ ]] || die "--theme may only contain letters, digits, - and _"
[[ "$KEEP" =~ ^[0-9]+$ ]] && [ "$KEEP" -ge 2 ] || die "--keep must be a number, at least 2"
# The version and build ID end up in a directory name and a marker file.
[[ "$VERSION" =~ ^[A-Za-z0-9._+-]+$ ]] || die "--version may only contain letters, digits and . _ + -"
[[ -z "$BUILD_ID" || "$BUILD_ID" =~ ^[A-Za-z0-9._-]+$ ]] || die "--build-id may only contain letters, digits and . _ -"

THEMES_DIR="$WP_ROOT/wp-content/themes"
LIVE="$THEMES_DIR/$THEME"
RELEASES="$WP_ROOT/wp-content/theme-releases/$THEME"
MARKER="DEPLOYED_VERSION"

[ -d "$THEMES_DIR" ] || die "themes directory not found: $THEMES_DIR"
[ -n "$OWNER" ] || OWNER="$(stat -c '%U:%G' "$THEMES_DIR")"

mkdir -p "$RELEASES"

# One deploy at a time.
exec 9>"$RELEASES/.deploy.lock"
flock -n 9 || die "another theme deploy is already running"

# Read a key from a release's marker file. Prints nothing if absent.
marker_value() {
	local file="$1/$MARKER" key="$2"
	[ -f "$file" ] || return 0
	sed -n "s/^$key=//p" "$file" | head -n 1
}

# The directory the live symlink points at, or empty.
live_release() {
	if [ -L "$LIVE" ]; then
		readlink -f "$LIVE"
	fi
}

# Atomically point the live symlink at a release directory.
point_live_at() {
	local target="$1" tmp="$LIVE.swap.$$"
	ln -s "$target" "$tmp"
	mv -T "$tmp" "$LIVE"
}

reload_php() {
	[ -n "$RELOAD_CMD" ] || return 0
	log "reloading: $RELOAD_CMD"
	bash -c "$RELOAD_CMD"
}

# 0 if the smoke URL returns 200 with a JSON body. Retries, because the web
# server may still be reloading.
smoke_test() {
	[ -n "$SMOKE_URL" ] || return 0
	local attempt body code
	body="$(mktemp)"
	for attempt in 1 2 3 4 5; do
		code="$(curl -s -o "$body" -w '%{http_code}' --max-time 20 "$SMOKE_URL" || true)"
		if [ "$code" = "200" ] && head -c 1 "$body" | grep -q '[[{]'; then
			rm -f "$body"
			return 0
		fi
		log "smoke test attempt $attempt: HTTP ${code:-none}"
		sleep 2
	done
	rm -f "$body"
	return 1
}

# ---------- 1. Skip if this build is already live ----------

CURRENT="$(live_release)"
if [ -n "$BUILD_ID" ] && [ "$FORCE" -eq 0 ] && [ -n "$CURRENT" ]; then
	if [ "$(marker_value "$CURRENT" build_id)" = "$BUILD_ID" ]; then
		log "build $BUILD_ID is already live ($(marker_value "$CURRENT" version)); nothing to do"
		exit 0
	fi
fi

# ---------- 2. Verify and unpack ----------

log "verifying checksum"
ACTUAL="$(sha256sum "$TARBALL" | cut -d ' ' -f 1)"
[ "${ACTUAL,,}" = "${SHA256,,}" ] || die "checksum mismatch: expected $SHA256, got $ACTUAL"

# Refuse archives that could write outside the release directory.
if tar -tzf "$TARBALL" | grep -q -E '(^/|(^|/)\.\.(/|$))'; then
	die "tarball contains absolute or parent-directory paths"
fi

# Two deploys of the same version can land in the same second (a forced
# redeploy, a retry), so add a counter rather than failing on the clash.
RELEASE_BASE="$RELEASES/$VERSION-$(date -u +%Y%m%d%H%M%S)"
RELEASE="$RELEASE_BASE"
SUFFIX=1
while [ -e "$RELEASE" ] || [ -e "$RELEASE.failed" ]; do
	SUFFIX=$((SUFFIX + 1))
	RELEASE="$RELEASE_BASE-$SUFFIX"
done
mkdir "$RELEASE"

# From here until the swap, a failure removes the half-built release and
# leaves the live theme alone.
cleanup_release() {
	rm -rf "$RELEASE"
}
trap cleanup_release ERR

log "unpacking to $RELEASE"
tar -xzf "$TARBALL" -C "$RELEASE" --no-same-owner --no-same-permissions

[ -f "$RELEASE/style.css" ] || { cleanup_release; die "tarball has no style.css at its root; is it a theme?"; }
[ -f "$RELEASE/functions.php" ] || { cleanup_release; die "tarball has no functions.php at its root"; }

# ---------- 3. Lint ----------

log "linting PHP"
LINT_FAILED=0
while IFS= read -r -d '' file; do
	if ! output="$(php -l "$file" 2>&1)"; then
		printf '%s\n' "$output" >&2
		LINT_FAILED=1
	fi
done < <(find "$RELEASE" -name '*.php' -print0)
if [ "$LINT_FAILED" -ne 0 ]; then
	cleanup_release
	die "PHP syntax errors found; live theme left untouched"
fi

# ---------- 4. Stamp and fix ownership ----------

{
	printf 'version=%s\n' "$VERSION"
	printf 'build_id=%s\n' "$BUILD_ID"
	printf 'sha256=%s\n' "${SHA256,,}"
	printf 'deployed_at=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} >"$RELEASE/$MARKER"

chown -R "$OWNER" "$RELEASE"
find "$RELEASE" -type d -exec chmod 755 {} +
find "$RELEASE" -type f -exec chmod 644 {} +

# ---------- 5. Swap ----------

trap - ERR

if [ -e "$LIVE" ] && [ ! -L "$LIVE" ]; then
	# First automated deploy: the theme is a plain directory. Keep it as a
	# release so it can be rolled back to. There is a brief moment between
	# the two renames where the theme path does not exist; it only happens
	# on this one-time conversion.
	PRE="$RELEASES/pre-deploy-$(date -u +%Y%m%d%H%M%S)"
	log "converting existing theme directory to a release: $PRE"
	ln -s "$RELEASE" "$LIVE.swap.$$"
	mv "$LIVE" "$PRE"
	mv -T "$LIVE.swap.$$" "$LIVE"
	PREVIOUS="$PRE"
else
	PREVIOUS="$CURRENT"
	point_live_at "$RELEASE"
fi
log "live theme now points at $RELEASE"

# ---------- 6. Reload, smoke test, roll back on failure ----------

rollback() {
	local reason="$1"
	log "FAILED: $reason"
	if [ -z "$PREVIOUS" ] || [ ! -d "$PREVIOUS" ]; then
		log "no previous release to roll back to; the broken release is still live"
		exit 3
	fi
	log "rolling back to $PREVIOUS"
	point_live_at "$PREVIOUS"
	reload_php || log "reload after rollback failed"
	# Keep the failed release's files out of the way but available to inspect.
	mv "$RELEASE" "$RELEASE.failed" 2>/dev/null || true
	if smoke_test; then
		log "rolled back; the site is answering on the previous release"
		exit 2
	fi
	log "rolled back, but the smoke test still fails; the site needs attention"
	exit 3
}

reload_php || rollback "reload command failed"

if command -v wp >/dev/null 2>&1; then
	wp cache flush --allow-root --path="$WP_ROOT" >/dev/null 2>&1 || log "wp cache flush failed (continuing)"
fi

log "smoke testing $SMOKE_URL"
smoke_test || rollback "smoke test did not return 200 with a JSON body"

log "deployed $VERSION${BUILD_ID:+ (build $BUILD_ID)}"

# ---------- 7. Prune old releases ----------

# Newest first; always keep the live release and the one before it.
mapfile -t ALL < <(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn | cut -d ' ' -f 2-)
KEPT=0
for dir in "${ALL[@]}"; do
	if [ "$dir" = "$RELEASE" ] || [ "$dir" = "$PREVIOUS" ] || [ "$KEPT" -lt "$KEEP" ]; then
		KEPT=$((KEPT + 1))
		continue
	fi
	log "pruning old release $(basename "$dir")"
	rm -rf "$dir"
done

exit 0
