#!/usr/bin/env bash
# Re-create the resized files of every image in the media library as WebP at
# quality 75, the way new uploads are made. Images uploaded before the WebP
# change (#353) keep their old files until this is run.
#
# Covers every JPEG, PNG, AVIF and WebP image. GIF is skipped.
#
# Usage:
#   ./reencode-photo-sizes.sh local [dry-run] [only=<id,id>]
#   DEV_SSH_HOST=admin@<ip>  ./reencode-photo-sizes.sh dev  [dry-run] [only=<id,id>]
#   PROD_SSH_HOST=admin@<ip> ./reencode-photo-sizes.sh prod [dry-run] [only=<id,id>]
#
# `only=698` (attachment IDs) limits the run to those images: try one first.
#
# Safe to re-run: an image done once is marked and skipped. Originals are never
# changed or removed, and the old resized files are left in place, so URLs
# already cached by browsers or CloudFront keep working. `dry-run` reports how
# many images would be touched and changes nothing. Running against prod asks
# for confirmation first.
#
# Env vars for remote modes (same as regenerate-photo-sizes.sh):
#   <ENV>_SSH_HOST  required  e.g. "admin@5.6.7.8" or a ~/.ssh/config alias
#   <ENV>_SSH_KEY   optional  default: ~/.ssh/LightsailDefaultKey-us-east-1.pem
#   <ENV>_WP_PATH   optional  default: /var/www/html
#   <ENV>_WP_USER   optional  default: admin (wp-cli runs as this user)

set -euo pipefail

usage() {
	echo "Usage: $0 [local|dev|prod] [dry-run] [only=<id,id>]" >&2
	exit 1
}

TARGET="${1:-}"
MODE=""
ONLY=""
for arg in "${@:2}"; do
	if [[ "$arg" == "dry-run" ]]; then
		MODE="dry-run"
	elif [[ "$arg" =~ ^only=[0-9]+(,[0-9]+)*$ ]]; then
		ONLY="$arg"
	else
		usage
	fi
done
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PHP_FILE="$SCRIPT_DIR/reencode-photo-sizes.php"

case "$TARGET" in
	local | dev | prod) ;;
	*) usage ;;
esac

run_remote() {
	local prefix="$1"
	local host_var="${prefix}_SSH_HOST" key_var="${prefix}_SSH_KEY"
	local path_var="${prefix}_WP_PATH" user_var="${prefix}_WP_USER"
	local host="${!host_var:-}"
	local key="${!key_var:-$HOME/.ssh/LightsailDefaultKey-us-east-1.pem}"
	local wp_path="${!path_var:-/var/www/html}"
	local wp_user="${!user_var:-admin}"

	if [[ -z "$host" ]]; then
		echo "Error: $host_var is not set. Example: $host_var=admin@<lightsail-ip> $0 $TARGET" >&2
		exit 1
	fi
	if [[ ! -f "$key" ]]; then
		echo "Error: SSH key not found at $key (set ${key_var})" >&2
		exit 1
	fi

	# umask 002: new files must stay group-writable for Apache (see seed.sh).
	echo "→ Re-encoding photo sizes as WebP on $TARGET WordPress at $host${MODE:+ ($MODE)}..."
	ssh -i "$key" "$host" \
		"sudo -u $wp_user bash -c 'umask 002 && wp --path=$wp_path eval-file - $MODE $ONLY'" <"$PHP_FILE"
}

case "$TARGET" in
	local)
		if ! docker ps --format '{{.Names}}' | grep -q '^rae-portfolio-wp$'; then
			echo "Error: container 'rae-portfolio-wp' not running. Start it with 'docker-compose up -d'." >&2
			exit 1
		fi
		echo "→ Re-encoding photo sizes as WebP on local Docker WordPress${MODE:+ ($MODE)}..."
		# shellcheck disable=SC2086
		docker exec -i rae-portfolio-wp wp eval-file - $MODE $ONLY --allow-root <"$PHP_FILE"
		;;
	dev)
		run_remote DEV
		;;
	prod)
		if [[ "$MODE" != "dry-run" ]]; then
			read -r -p "Re-encode photo sizes as WebP on PRODUCTION? Type 'yes' to continue: " answer
			[[ "$answer" == "yes" ]] || {
				echo "Cancelled."
				exit 1
			}
		fi
		run_remote PROD
		;;
esac
