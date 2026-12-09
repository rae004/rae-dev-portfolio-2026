#!/usr/bin/env bash
#
# Export the WordPress database and the plugin list to a private S3 bucket.
#
# Runs ON the instance (as root), nightly, from the SSM backup document. It
# can also be run by hand; see documentation/AWS_DEPLOYMENT_GUIDE.md ->
# "Backup and restore".
#
# What it writes (UTC timestamp, one pair per run):
#
#   s3://<bucket>/db/<stamp>.sql.gz      wp db export, gzipped
#   s3://<bucket>/plugins/<stamp>.txt    wp plugin list (name, status, version)
#
# wp-config.php is never read or copied: it holds the credentials, and every
# secret in it can be recreated on a rebuilt instance. wp-cli reads the
# database login from it itself, so no secret passes through this script.
#
# The dump is written to a private temp directory first and checked for the
# "Dump completed" trailer mysqldump writes last, so a cut-off dump is never
# uploaded as if it were good.
#
# Exit codes: 0 uploaded, 1 failed (nothing uploaded, or only the dump).

set -euo pipefail
umask 077

BUCKET=""
REGION=""
WP_ROOT="/var/www/html"

usage() {
  echo "Usage: $0 --bucket NAME --region REGION [--wp-root DIR]" >&2
  exit 1
}

while [ $# -gt 0 ]; do
  case "$1" in
    --bucket) BUCKET="${2:-}"; shift 2 ;;
    --region) REGION="${2:-}"; shift 2 ;;
    --wp-root) WP_ROOT="${2:-}"; shift 2 ;;
    *) usage ;;
  esac
done

[ -n "$BUCKET" ] && [ -n "$REGION" ] || usage

# cloud-init's PATH leaves out /usr/local/bin, where wp-cli lives. Appended,
# so anything already earlier on PATH still wins.
export PATH="$PATH:/usr/local/sbin:/usr/local/bin"

command -v wp >/dev/null || { echo "backup-db: wp-cli not found" >&2; exit 1; }
command -v aws >/dev/null || { echo "backup-db: aws cli not found" >&2; exit 1; }

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

wp --allow-root --path="$WP_ROOT" db export "$WORK/db.sql" --quiet
if ! grep -q "Dump completed" <<<"$(tail -n 5 "$WORK/db.sql")"; then
  echo "backup-db: the dump does not end with the 'Dump completed' trailer" >&2
  exit 1
fi
gzip -9 "$WORK/db.sql"

wp --allow-root --path="$WP_ROOT" plugin list --fields=name,status,version --format=csv >"$WORK/plugins.txt"

aws s3 cp "$WORK/db.sql.gz" "s3://$BUCKET/db/$STAMP.sql.gz" --only-show-errors --region "$REGION"
aws s3 cp "$WORK/plugins.txt" "s3://$BUCKET/plugins/$STAMP.txt" --only-show-errors --region "$REGION"

echo "backup-db: uploaded s3://$BUCKET/db/$STAMP.sql.gz ($(wc -c <"$WORK/db.sql.gz" | tr -d ' ') bytes)"
