#!/usr/bin/env bash
#
# Tests for backup-db.sh. Puts stub `wp` and `aws` commands first on PATH, so
# nothing real is called and nothing outside the temp directory is touched.
#
#   bash wordpress/scripts/test-backup-db.sh

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP="$SCRIPT_DIR/backup-db.sh"
WORK="$(mktemp -d)"
PASSED=0
FAILED=0

trap 'rm -rf "$WORK"' EXIT

pass() {
	PASSED=$((PASSED + 1))
	printf '  ok    %s\n' "$1"
}
fail() {
	FAILED=$((FAILED + 1))
	printf '  FAIL  %s\n' "$1"
	[ -n "${2-}" ] && printf '        %s\n' "$2"
}
check_eq() {
	if [ "$2" = "$3" ]; then pass "$1"; else fail "$1" "expected '$2', got '$3'"; fi
}

mkdir -p "$WORK/bin"
UPLOADS="$WORK/uploads.log"

# Stub wp: "db export <file>" writes a dump, "plugin list" prints CSV.
# STUB_DUMP=complete|truncated and STUB_WP_FAIL=1 steer it.
cat >"$WORK/bin/wp" <<'STUB'
#!/usr/bin/env bash
for arg in "$@"; do
	case "$arg" in --allow-root | --path=* | --quiet | --fields=* | --format=*) ;; *) args+=("$arg") ;; esac
done
[ "${STUB_WP_FAIL:-0}" = "1" ] && exit 1
if [ "${args[0]}" = "db" ] && [ "${args[1]}" = "export" ]; then
	echo "CREATE TABLE t (id int);" >"${args[2]}"
	[ "${STUB_DUMP:-complete}" = "complete" ] && echo "-- Dump completed on 2026-12-09" >>"${args[2]}"
	exit 0
fi
if [ "${args[0]}" = "plugin" ] && [ "${args[1]}" = "list" ]; then
	printf 'name,status,version\nakismet,active,5.3\n'
	exit 0
fi
exit 2
STUB

# Stub aws: records the destination of every "s3 cp" and the region used.
cat >"$WORK/bin/aws" <<'STUB'
#!/usr/bin/env bash
if [ "$1" = "s3" ] && [ "$2" = "cp" ]; then
	echo "$4 region=$*" >>"$STUB_UPLOADS"
	[ -s "$3" ] || exit 1
	exit 0
fi
exit 2
STUB
chmod +x "$WORK/bin/wp" "$WORK/bin/aws"

run_backup() {
	: >"$UPLOADS"
	PATH="$WORK/bin:$PATH" STUB_UPLOADS="$UPLOADS" bash "$BACKUP" "$@" >"$WORK/out.log" 2>&1
}

echo "backup-db.sh"

# 1. A good run uploads the dump and the plugin list under the expected keys.
STUB_DUMP=complete run_backup --bucket test-bucket --region us-east-1
check_eq "good run exits 0" "0" "$?"
check_eq "uploads two objects" "2" "$(wc -l <"$UPLOADS" | tr -d ' ')"
if grep -Eq '^s3://test-bucket/db/[0-9]{8}T[0-9]{6}Z\.sql\.gz ' "$UPLOADS"; then pass "dump goes to db/<stamp>.sql.gz"; else fail "dump goes to db/<stamp>.sql.gz" "$(cat "$UPLOADS")"; fi
if grep -Eq '^s3://test-bucket/plugins/[0-9]{8}T[0-9]{6}Z\.txt ' "$UPLOADS"; then pass "plugin list goes to plugins/<stamp>.txt"; else fail "plugin list goes to plugins/<stamp>.txt" "$(cat "$UPLOADS")"; fi
if grep -q -- '--region us-east-1' "$UPLOADS"; then pass "region is passed to aws"; else fail "region is passed to aws"; fi

# 2. A dump without the trailer is never uploaded.
STUB_DUMP=truncated run_backup --bucket test-bucket --region us-east-1
check_eq "truncated dump exits 1" "1" "$?"
check_eq "truncated dump uploads nothing" "0" "$(wc -l <"$UPLOADS" | tr -d ' ')"

# 3. A failing wp uploads nothing.
if STUB_WP_FAIL=1 run_backup --bucket test-bucket --region us-east-1; then fail_code=0; else fail_code=1; fi
check_eq "wp failure exits non-zero" "1" "$fail_code"
check_eq "wp failure uploads nothing" "0" "$(wc -l <"$UPLOADS" | tr -d ' ')"

# 4. Missing arguments are refused.
run_backup --region us-east-1
check_eq "missing --bucket exits 1" "1" "$?"
run_backup --bucket test-bucket
check_eq "missing --region exits 1" "1" "$?"

# 5. wp-config.php is never named.
CODE_ONLY="$(grep -v '^[[:space:]]*#' "$BACKUP")"
if grep -q 'wp-config' <<<"$CODE_ONLY"; then fail "script never touches wp-config.php" "found a reference"; else pass "script never touches wp-config.php"; fi

printf '\n%d passed, %d failed\n' "$PASSED" "$FAILED"
[ "$FAILED" -eq 0 ]
