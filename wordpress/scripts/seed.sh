#!/usr/bin/env bash
# Wrapper for the seed scripts.
# Usage:
#   ./seed.sh local                                 — seed local Docker WP
#   DEV_SSH_HOST=admin@<ip>    ./seed.sh dev        — seed remote dev WP over SSH
#   PROD_SSH_HOST=admin@<ip>   ./seed.sh prod       — seed remote prod WP over SSH
#
# An optional second argument picks what to seed:
#   ./seed.sh local                      portfolio content (the default):
#                                        seed-portfolio-content.php
#   ./seed.sh prod portfolio skills      ...the skills only (names, categories
#                                        and Information URLs); resume items,
#                                        projects and media credits untouched
#   ./seed.sh local photos               sample photo collections with
#                                        generated placeholder photos:
#                                        seed-photo-collections.php
#   ./seed.sh dev photos large=80        ...with 80 photos in the large one
#   ./seed.sh dev photos reset           remove the samples again
# The photos dataset is placeholders for building and testing the Photos
# pages, so it is refused for prod.
#
# Env vars for remote modes (read at runtime, not committed):
#   <ENV>_SSH_HOST  required  e.g. "admin@5.6.7.8" or a ~/.ssh/config alias
#   <ENV>_SSH_KEY   optional  default: ~/.ssh/LightsailDefaultKey-us-east-1.pem
#   <ENV>_WP_PATH   optional  default depends on the blueprint (see below)
#   <ENV>_WP_USER   optional  OS user that owns WordPress; wp-cli runs as it
#
# Blueprint defaults (both environments on Lightsail `wordpress_ls_1_0`
# since the dev migration on 2026-10-24):
#   path /var/www/html, owner `admin`, wp-cli via `sudo -u admin wp`.
#
# Idempotent — re-running upserts by slug, no duplicates.
# See documentation/portfolio_content_plan.md for content source.

set -euo pipefail

TARGET="${1:-local}"
DATASET="${2:-portfolio}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Extra words after the dataset are passed to the seed script. Only the ones
# a seeder understands are allowed, since they end up in a remote command
# line.
SEED_ARGS=()
if [[ $# -gt 2 ]]; then
	for arg in "${@:3}"; do
		if [[ ! "$arg" =~ ^(reset|large=[0-9]+|skills)$ ]]; then
			echo "Error: unknown seed option '$arg' (expected: skills, reset, large=<number>)" >&2
			exit 1
		fi
		SEED_ARGS+=("$arg")
	done
fi

case "$DATASET" in
	portfolio)
		SEED_FILE="$SCRIPT_DIR/seed-portfolio-content.php"
		if [[ ${#SEED_ARGS[@]} -gt 0 && "${SEED_ARGS[*]}" != "skills" ]]; then
			echo "Error: the portfolio dataset takes one option: skills" >&2
			exit 1
		fi
		;;
	photos)
		SEED_FILE="$SCRIPT_DIR/seed-photo-collections.php"
		if [[ " ${SEED_ARGS[*]:-} " == *" skills "* ]]; then
			echo "Error: 'skills' is an option of the portfolio dataset" >&2
			exit 1
		fi
		if [[ "$TARGET" == "prod" ]]; then
			echo "Error: the photos dataset is placeholder content and is not seeded to prod." >&2
			exit 1
		fi
		;;
	*)
		echo "Usage: $0 [local|dev|prod] [portfolio|photos] [skills] [reset] [large=<number>]" >&2
		exit 1
		;;
esac

if [[ ! -f "$SEED_FILE" ]]; then
	echo "Error: $SEED_FILE not found" >&2
	exit 1
fi

# seed_remote <ENV_PREFIX> <default-wp-path> <default-wp-user|"">
# An empty wp-user means "use the image's own `sudo wp` wrapper" (Bitnami).
seed_remote() {
	local prefix="$1" default_path="$2" default_user="$3"
	# tr, not ${prefix,,}: macOS ships bash 3.2, which lacks case expansion.
	local env_label
	env_label="$(printf '%s' "$prefix" | tr '[:upper:]' '[:lower:]')"
	local host_var="${prefix}_SSH_HOST" key_var="${prefix}_SSH_KEY"
	local path_var="${prefix}_WP_PATH" user_var="${prefix}_WP_USER"
	local host="${!host_var:-}"
	local key="${!key_var:-$HOME/.ssh/LightsailDefaultKey-us-east-1.pem}"
	local wp_path="${!path_var:-$default_path}"
	local wp_user="${!user_var:-$default_user}"

	if [[ -z "$host" ]]; then
		cat >&2 <<-EOF
			Error: $host_var is not set. Example:
			  $host_var=<user>@<lightsail-ip> $0 $env_label
			Optional overrides: $key_var, $path_var, $user_var
		EOF
		exit 1
	fi
	if [[ ! -f "$key" ]]; then
		echo "Error: SSH key not found at $key" >&2
		exit 1
	fi

	# umask 002: any uploads/<year>/<month> folder the seed creates must be
	# group-writable, or Apache (www-data) can't write later uploads into it
	# ("The uploaded file could not be moved to wp-content/uploads/2026/09").
	local wp_cmd
	if [[ -n "$wp_user" ]]; then
		wp_cmd="sudo -u $wp_user bash -c 'umask 002 && wp --path=$wp_path eval-file - ${SEED_ARGS[*]}'"
	else
		wp_cmd="sudo bash -c 'umask 002 && wp --path=$wp_path eval-file - ${SEED_ARGS[*]}'"
	fi

	# The reverse of the problem above: when Apache receives the first upload
	# of a month it creates that month's folder as www-data:www-data, which
	# the WordPress owner cannot write to from wp-cli ("The uploaded file
	# could not be moved to wp-content/uploads/2026/11"). Hand such folders
	# back to the owner, group-writable for Apache, as configure-instance.sh
	# does for the whole tree.
	if [[ -n "$wp_user" ]]; then
		ssh -i "$key" "$host" "sudo find '$wp_path/wp-content/uploads' -type d ! -user '$wp_user' -exec chown '$wp_user':www-data {} + -exec chmod 2775 {} +"
	fi

	echo "→ Seeding $env_label WordPress at $host ($wp_path) with the $DATASET dataset..."
	ssh -i "$key" "$host" "$wp_cmd" < "$SEED_FILE"
}

case "$TARGET" in
	local)
		echo "→ Seeding local Docker WordPress (rae-portfolio-wp)..."
		if ! docker ps --format '{{.Names}}' | grep -q '^rae-portfolio-wp$'; then
			echo "Error: container 'rae-portfolio-wp' not running. Start it with 'docker-compose up -d'." >&2
			exit 1
		fi
		docker exec -i rae-portfolio-wp wp eval-file - "${SEED_ARGS[@]}" --allow-root < "$SEED_FILE"
		;;

	dev)
		seed_remote DEV /var/www/html admin
		;;

	prod)
		seed_remote PROD /var/www/html admin
		;;

	*)
		echo "Usage: $0 [local|dev|prod] [portfolio|photos] [skills] [reset] [large=<number>]" >&2
		exit 1
		;;
esac

echo "✓ Done."
