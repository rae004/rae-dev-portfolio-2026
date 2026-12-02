#!/usr/bin/env bash
# Creates the origin-verify secret for an environment in SSM Parameter Store.
#
# CloudFront sends this value to the WordPress origin in the X-Origin-Verify
# request header (infrastructure/lib/rae-portfolio-stack.ts), and Apache on the
# instance refuses requests without it (configure-instance.sh), so the origin
# cannot be reached around CloudFront.
#
# The parameter must exist before `cdk deploy`. Order for a first rollout:
#   1. ./origin-secret.sh <env>                 (this script)
#   2. cdk deploy RaePortfolio<Env>             (CloudFront starts sending it)
#   3. <ENV>_SSH_HOST=... ./configure-instance.sh <env>   (Apache enforces it)
#
# Usage:
#   ./origin-secret.sh [prod|dev]            create the secret if it is missing
#   ./origin-secret.sh [prod|dev] --rotate   replace it with a new value
#
# After --rotate, run steps 2 and 3 again. Between them the site is DOWN for
# everyone (CloudFront sends the new value, Apache still expects the old one),
# so run them back to back, or disable the Apache rule first:
#   sudo a2disconf rae-origin-verify && sudo systemctl restart apache2
#
# The value is never printed. It is a plain String parameter, not a
# SecureString: CloudFormation cannot put a SecureString into a CloudFront
# origin header, and the value is readable in the distribution config anyway.
#
# Env vars: AWS_REGION (default us-east-1).

set -euo pipefail

TARGET="${1:-}"
ROTATE="${2:-}"
case "$TARGET" in
	prod|dev) ;;
	*) echo "Usage: $0 [prod|dev] [--rotate]" >&2; exit 1 ;;
esac
if [[ -n "$ROTATE" && "$ROTATE" != "--rotate" ]]; then
	echo "Usage: $0 [prod|dev] [--rotate]" >&2
	exit 1
fi

REGION="${AWS_REGION:-us-east-1}"
NAME="/rae-portfolio/${TARGET}/origin-verify-secret"

if aws ssm get-parameter --region "$REGION" --name "$NAME" --query 'Parameter.Name' --output text >/dev/null 2>&1; then
	if [[ "$ROTATE" != "--rotate" ]]; then
		echo "✓ $NAME already exists; left unchanged (use --rotate to replace it)."
		exit 0
	fi
	overwrite=(--overwrite)
else
	overwrite=()
fi

# 64 hex characters: safe inside an Apache expression and an HTTP header.
secret="$(openssl rand -hex 32)"
aws ssm put-parameter \
	--region "$REGION" \
	--name "$NAME" \
	--type String \
	--description "Shared secret CloudFront sends to the ${TARGET} WordPress origin (X-Origin-Verify)" \
	--value "$secret" \
	"${overwrite[@]}" >/dev/null
unset secret

echo "✓ $NAME written. Next: cdk deploy, then configure-instance.sh $TARGET."
