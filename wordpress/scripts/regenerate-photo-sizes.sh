#!/usr/bin/env bash
# Create the image sizes the Photos pages use, for photos that were uploaded
# before those sizes existed. New uploads get them automatically.
#
# Usage:
#   ./regenerate-photo-sizes.sh local [dry-run]
#   DEV_SSH_HOST=admin@<ip>  ./regenerate-photo-sizes.sh dev  [dry-run]
#   PROD_SSH_HOST=admin@<ip> ./regenerate-photo-sizes.sh prod [dry-run]
#
# Safe to re-run: only missing files are created, nothing is replaced or
# removed. `dry-run` reports how many photos would be touched and changes
# nothing. Running against prod asks for confirmation first.
#
# The Photos pages work without this: a photo that lacks a size is simply
# served the next larger one.
#
# Env vars for remote modes (same as seed.sh):
#   <ENV>_SSH_HOST  required  e.g. "admin@5.6.7.8" or a ~/.ssh/config alias
#   <ENV>_SSH_KEY   optional  default: ~/.ssh/LightsailDefaultKey-us-east-1.pem
#   <ENV>_WP_PATH   optional  default: /var/www/html
#   <ENV>_WP_USER   optional  default: admin (wp-cli runs as this user)

set -euo pipefail

usage() {
	echo "Usage: $0 [local|dev|prod] [dry-run]" >&2
	exit 1
}

TARGET="${1:-}"
MODE="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PHP_FILE="$SCRIPT_DIR/regenerate-photo-sizes.php"

case "$TARGET" in
	local | dev | prod) ;;
	*) usage ;;
esac
[[ -z "$MODE" || "$MODE" == "dry-run" ]] || usage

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
		echo "Error: SSH key not found at $key" >&2
		exit 1
	fi

	# umask 002: new files must stay group-writable for Apache (see seed.sh).
	echo "→ Creating missing photo sizes on $TARGET WordPress at $host${MODE:+ ($MODE)}..."
	ssh -i "$key" "$host" \
		"sudo -u $wp_user bash -c 'umask 002 && wp --path=$wp_path eval-file - $MODE'" <"$PHP_FILE"
}

case "$TARGET" in
	local)
		if ! docker ps --format '{{.Names}}' | grep -q '^rae-portfolio-wp$'; then
			echo "Error: container 'rae-portfolio-wp' not running. Start it with 'docker-compose up -d'." >&2
			exit 1
		fi
		echo "→ Creating missing photo sizes on local Docker WordPress${MODE:+ ($MODE)}..."
		# shellcheck disable=SC2086
		docker exec -i rae-portfolio-wp wp eval-file - $MODE --allow-root <"$PHP_FILE"
		;;
	dev)
		run_remote DEV
		;;
	prod)
		if [[ "$MODE" != "dry-run" ]]; then
			read -r -p "Create missing photo sizes on PRODUCTION? Type 'yes' to continue: " answer
			[[ "$answer" == "yes" ]] || {
				echo "Cancelled."
				exit 1
			}
		fi
		run_remote PROD
		;;
esac
