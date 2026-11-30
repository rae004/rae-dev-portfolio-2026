#!/usr/bin/env bash
# Import real photo collections from a folder on this machine.
#
# Usage:
#   ./import-photos.sh local <folder> [dry-run]
#   DEV_SSH_HOST=admin@<ip>  ./import-photos.sh dev  <folder> [dry-run]
#   PROD_SSH_HOST=admin@<ip> ./import-photos.sh prod <folder> [dry-run]
#
# <folder> holds collections.json plus the image files it names. See
# import-photo-collections.php for the file format and for what a re-run
# does (nothing is uploaded twice).
#
# Only the files collections.json names are sent. They are unpacked into a
# temporary folder on the WordPress host, imported with wp-cli, and the
# temporary folder is removed again.
#
# `dry-run` sends the files and reports what would happen without changing
# WordPress. Importing to prod asks for confirmation first.
#
# Env vars for remote modes (same as seed.sh):
#   <ENV>_SSH_HOST  required  e.g. "admin@5.6.7.8" or a ~/.ssh/config alias
#   <ENV>_SSH_KEY   optional  default: ~/.ssh/LightsailDefaultKey-us-east-1.pem
#   <ENV>_WP_PATH   optional  default: /var/www/html
#   <ENV>_WP_USER   optional  default: admin (wp-cli runs as this user)
#
# Needs python3 locally, to read collections.json.

set -euo pipefail

usage() {
	echo "Usage: $0 [local|dev|prod] <folder> [dry-run]" >&2
	exit 1
}

TARGET="${1:-}"
FOLDER="${2:-}"
MODE="${3:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMPORT_FILE="$SCRIPT_DIR/import-photo-collections.php"

case "$TARGET" in
	local | dev | prod) ;;
	*) usage ;;
esac
[[ -n "$FOLDER" ]] || usage
[[ -z "$MODE" || "$MODE" == "dry-run" ]] || usage

if [[ ! -f "$FOLDER/collections.json" ]]; then
	echo "Error: no collections.json in '$FOLDER'" >&2
	exit 1
fi
FOLDER="$(cd "$FOLDER" && pwd)"

# The files to send: collections.json and every photo and cover it names.
# Paths that are absolute or climb out of the folder are refused here, and
# again by the importer on the host.
FILE_LIST="$(mktemp)"
trap 'rm -f "$FILE_LIST"' EXIT
python3 - "$FOLDER" >"$FILE_LIST" <<'PY'
import json
import os
import sys

folder = sys.argv[1]
with open(os.path.join(folder, "collections.json"), encoding="utf8") as handle:
    data = json.load(handle)

paths = []
for collection in data.get("collections", []):
    paths.extend(collection.get("photos", []))
    if collection.get("cover"):
        paths.append(collection["cover"])

seen = set()
for path in paths:
    if not isinstance(path, str) or os.path.isabs(path) or ".." in path.split("/") or "\n" in path:
        sys.exit(f"Error: unusable path in collections.json: {path!r}")
    if not os.path.isfile(os.path.join(folder, path)):
        sys.exit(f"Error: file not found: {path}")
    if path not in seen:
        seen.add(path)
        print(path)
print("collections.json")
PY

PHOTO_COUNT=$(($(wc -l <"$FILE_LIST") - 1))
echo "→ $PHOTO_COUNT photos named in collections.json"

if [[ "$TARGET" == "prod" && "$MODE" != "dry-run" ]]; then
	read -r -p "Import these into PRODUCTION WordPress? Type 'prod' to continue: " answer
	if [[ "$answer" != "prod" ]]; then
		echo "Cancelled." >&2
		exit 1
	fi
fi

import_local() {
	if ! docker ps --format '{{.Names}}' | grep -q '^rae-portfolio-wp$'; then
		echo "Error: container 'rae-portfolio-wp' not running. Start it with 'docker-compose up -d'." >&2
		exit 1
	fi
	local staging
	staging="$(docker exec rae-portfolio-wp mktemp -d /tmp/photo-import.XXXXXX)"
	echo "→ Copying photos into the local WordPress container..."
	tar -C "$FOLDER" -cf - -T "$FILE_LIST" | docker exec -i rae-portfolio-wp tar -C "$staging" -xf -
	echo "→ Importing..."
	local status=0
	# shellcheck disable=SC2086 # MODE is empty or the single word dry-run.
	docker exec -i rae-portfolio-wp wp eval-file - "dir=$staging" $MODE --allow-root <"$IMPORT_FILE" || status=$?
	docker exec rae-portfolio-wp rm -rf "$staging"
	return "$status"
}

# import_remote <ENV_PREFIX>
# shellcheck disable=SC2029 # the remote commands are built here on purpose.
import_remote() {
	local prefix="$1"
	local env_label
	env_label="$(printf '%s' "$prefix" | tr '[:upper:]' '[:lower:]')"
	local host_var="${prefix}_SSH_HOST" key_var="${prefix}_SSH_KEY"
	local path_var="${prefix}_WP_PATH" user_var="${prefix}_WP_USER"
	local host="${!host_var:-}"
	local key="${!key_var:-$HOME/.ssh/LightsailDefaultKey-us-east-1.pem}"
	local wp_path="${!path_var:-/var/www/html}"
	local wp_user="${!user_var:-admin}"

	if [[ -z "$host" ]]; then
		echo "Error: $host_var is not set. Example: $host_var=admin@<lightsail-ip> $0 $env_label <folder>" >&2
		exit 1
	fi
	if [[ ! -f "$key" ]]; then
		echo "Error: SSH key not found at $key" >&2
		exit 1
	fi

	# Open one SSH connection and send every later command through it. The
	# instances' SSH port is open to the internet and sshd sometimes drops a
	# new connection before login ("Connection closed by ... port 22"), so
	# the connection is tried a few times, and only once.
	local control_dir
	control_dir="$(mktemp -d)"
	local ssh_opts=(-i "$key" -o ControlPath="$control_dir/ssh" -o ControlMaster=auto -o ControlPersist=120)
	# shellcheck disable=SC2064 # expand now: these are locals.
	trap "ssh -o ControlPath='$control_dir/ssh' -O exit '$host' 2>/dev/null; rm -rf '$control_dir' '$FILE_LIST'" EXIT
	local attempt
	for attempt in 1 2 3 4; do
		if ssh "${ssh_opts[@]}" "$host" true; then
			break
		fi
		if [[ "$attempt" == 4 ]]; then
			echo "Error: could not connect to $host after 4 attempts. Nothing was changed." >&2
			exit 1
		fi
		echo "  connection attempt $attempt failed; retrying..." >&2
		sleep 3
	done

	# Apache creates each month's upload folder as www-data, which wp-cli
	# (running as the WordPress owner) cannot write to. Hand such folders
	# back to the owner, as seed.sh does.
	ssh "${ssh_opts[@]}" "$host" "sudo find '$wp_path/wp-content/uploads' -type d ! -user '$wp_user' -exec chown '$wp_user':www-data {} + -exec chmod 2775 {} +"

	local staging
	staging="$(ssh "${ssh_opts[@]}" "$host" "sudo -u $wp_user mktemp -d /tmp/photo-import.XXXXXX")"
	if [[ ! "$staging" =~ ^/tmp/photo-import\.[A-Za-z0-9]+$ ]]; then
		echo "Error: unexpected staging folder from the host: '$staging'" >&2
		exit 1
	fi

	echo "→ Copying photos to $env_label ($host)..."
	tar -C "$FOLDER" -czf - -T "$FILE_LIST" | ssh "${ssh_opts[@]}" "$host" "sudo -u $wp_user tar -C '$staging' -xzf -"

	echo "→ Importing into $env_label WordPress ($wp_path)..."
	local status=0
	# umask 002: upload folders the import creates must stay group-writable
	# for Apache.
	ssh "${ssh_opts[@]}" "$host" "sudo -u $wp_user bash -c 'umask 002 && wp --path=$wp_path eval-file - dir=$staging $MODE'" <"$IMPORT_FILE" || status=$?
	ssh "${ssh_opts[@]}" "$host" "sudo -u $wp_user rm -rf '$staging'"
	return "$status"
}

case "$TARGET" in
	local) import_local ;;
	dev) import_remote DEV ;;
	prod) import_remote PROD ;;
esac

echo "✓ Done."
