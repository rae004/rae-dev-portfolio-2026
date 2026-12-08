#!/usr/bin/env bash
# Break-glass SSH wrapper for the instance configuration. Idempotent: safe to
# re-run.
#
# The configuration itself is wordpress/scripts/configure-instance-remote.sh
# (its header lists the steps). Normally it is applied from CI through SSM Run
# Command (.github/workflows/configure-instance.yml, see
# documentation/AWS_DEPLOYMENT_GUIDE.md -> "Server settings through SSM").
# Use this wrapper when SSM is unavailable or for an instance that is not
# registered with it: it sends that same file over SSH to `sudo bash -s`,
# together with the origin-verify secret (read from SSM here, sent on stdin so
# it never appears in a command line), the file's SHA-256 and the current git
# commit. Afterwards it checks the instance from outside: the health check
# straight to its address, and a 403 for anything else when the origin lock
# is on.
#
# Usage:
#   PROD_SSH_HOST=admin@<ip> ./configure-instance.sh prod
#   DEV_SSH_HOST=admin@<ip>  ./configure-instance.sh dev
#
# Env vars: <ENV>_SSH_HOST (required), <ENV>_SSH_KEY (default
# ~/.ssh/LightsailDefaultKey-us-east-1.pem), AWS_REGION (default us-east-1).

set -euo pipefail

TARGET="${1:-}"
case "$TARGET" in
	prod|dev) ;;
	*) echo "Usage: $0 [prod|dev]" >&2; exit 1 ;;
esac

prefix="$(printf '%s' "$TARGET" | tr '[:lower:]' '[:upper:]')"
host_var="${prefix}_SSH_HOST"
key_var="${prefix}_SSH_KEY"
host="${!host_var:-}"
key="${!key_var:-$HOME/.ssh/LightsailDefaultKey-us-east-1.pem}"

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
remote_script="$script_dir/configure-instance-remote.sh"
if [[ ! -f "$remote_script" ]]; then
	echo "Error: $remote_script not found; it must sit next to this script." >&2
	exit 1
fi

if [[ -z "$host" ]]; then
	echo "Error: $host_var is not set. Example: $host_var=admin@<lightsail-ip> $0 $TARGET" >&2
	exit 1
fi
if [[ ! -f "$key" ]]; then
	echo "Error: SSH key not found at $key" >&2
	exit 1
fi

# The origin-verify secret, if this environment has one. Read here (the
# instance has no access to it) and sent on stdin with the script, so it never
# appears in a command line.
region="${AWS_REGION:-us-east-1}"
secret_name="/rae-portfolio/${TARGET}/origin-verify-secret"
origin_secret=""
if lookup="$(aws ssm get-parameter --region "$region" --name "$secret_name" --query 'Parameter.Value' --output text 2>&1)"; then
	origin_secret="$lookup"
elif [[ "$lookup" == *ParameterNotFound* ]]; then
	echo "→ $secret_name does not exist: the origin-verify rule will be left as it is."
else
	echo "Error: could not read $secret_name: $lookup" >&2
	exit 1
fi
unset lookup
if [[ -n "$origin_secret" && ! "$origin_secret" =~ ^[0-9a-f]{32,}$ ]]; then
	echo "Error: $secret_name is not a hex string; refusing to write it into Apache config." >&2
	exit 1
fi

script_sha="$(sha256sum "$remote_script" | cut -d ' ' -f 1)"
commit="$(git -C "$script_dir" rev-parse HEAD 2>/dev/null || true)"
[[ "$commit" =~ ^[0-9a-f]{7,40}$ ]] || commit=unknown

echo "→ Configuring $TARGET WordPress instance at $host..."
{
	printf 'ORIGIN_VERIFY_SECRET=%s\n' "$origin_secret"
	printf 'RAE_CONFIG_SHA256=%s\n' "$script_sha"
	printf 'RAE_CONFIG_COMMIT=%s\n' "$commit"
	cat "$remote_script"
} | ssh -i "$key" "$host" 'sudo bash -s'

# Seen from outside: the health check must answer straight from the instance
# (the setup Lambda probes it there) and say nothing but its status.
ip="${host#*@}"
health_response="$(curl -s --max-time 20 -D - -w '\n%{http_code}' "http://${ip}/health-check.php" || true)"
health="${health_response##*$'\n'}"
echo "→ Direct to the instance: /health-check.php -> $health (want 200)"
if [[ "$health" != "200" ]]; then
	echo "Error: the health check does not answer 200 directly." >&2
	exit 1
fi
if [[ "$health_response" == *server_ip* || "$health_response" == *wordpress_home* ]]; then
	echo "Error: the health check still returns server or WordPress details." >&2
	exit 1
fi
if grep -qi '^access-control-allow-origin:' <<<"$health_response"; then
	echo "Error: the health check still sends a CORS header." >&2
	exit 1
fi

# The origin lock, when there is one: a request straight to the instance for
# anything else must be refused.
if [[ -n "$origin_secret" ]]; then
	direct="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "http://${ip}/?rest_route=/" || true)"
	echo "→ Direct to the instance: / -> $direct (want 403)"
	if [[ "$direct" != "403" ]]; then
		echo "Error: the instance still answers direct requests." >&2
		exit 1
	fi
fi
unset origin_secret

echo "✓ Done."
