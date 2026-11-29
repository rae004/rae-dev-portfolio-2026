#!/usr/bin/env bash
#
# Register a WordPress Lightsail instance with AWS Systems Manager so the
# theme deploy workflow can reach it. Run from a workstation with AWS admin
# credentials and SSH access to the instance. Safe to re-run.
#
# Lightsail instances are not EC2, so they join Systems Manager through a
# "hybrid activation": a one-time code that the SSM agent on the box trades
# for a managed-node identity (mi-...) tied to an IAM role. This script
# creates a single-use activation that expires within the hour, hands the
# code to the instance over SSH stdin (it is never printed or written to
# disk here), and deletes the activation afterwards.
#
# Usage:
#   DEV_SSH_HOST=admin@<ip>  ./register-ssm.sh dev
#   PROD_SSH_HOST=admin@<ip> ./register-ssm.sh prod
#   DEV_SSH_HOST=admin@<ip>  ./register-ssm.sh dev --force   # re-register
#
# Env vars: <ENV>_SSH_HOST (required), <ENV>_SSH_KEY (default
# ~/.ssh/LightsailDefaultKey-us-east-1.pem), AWS_REGION (default us-east-1).
#
# Prerequisite: the environment's stack is deployed, so the instance role
# rae-portfolio-wp-ssm-<env> exists (infrastructure/lib/rae-portfolio-stack.ts).
#
# The managed node is tagged Project=RaePortfolio and Environment=<env>. The
# GitHub deploy role may only send commands to nodes carrying those tags, so
# the tags are what make an instance deployable.
#
# --force re-registers an instance that is already registered (for example
# after its role changed) and removes the environment's other managed nodes,
# which would otherwise receive deploy commands they can never run.

set -euo pipefail

TARGET="${1:-}"
FORCE=0
[ "${2:-}" = "--force" ] && FORCE=1
case "$TARGET" in
prod | dev) ;;
*)
	echo "Usage: $0 [prod|dev] [--force]" >&2
	exit 1
	;;
esac

REGION="${AWS_REGION:-us-east-1}"
ROLE="rae-portfolio-wp-ssm-$TARGET"
prefix="$(printf '%s' "$TARGET" | tr '[:lower:]' '[:upper:]')"
host_var="${prefix}_SSH_HOST"
key_var="${prefix}_SSH_KEY"
host="${!host_var:-}"
key="${!key_var:-$HOME/.ssh/LightsailDefaultKey-us-east-1.pem}"

if [[ -z "$host" ]]; then
	echo "Error: $host_var is not set. Example: $host_var=admin@<lightsail-ip> $0 $TARGET" >&2
	exit 1
fi
if [[ ! -f "$key" ]]; then
	echo "Error: SSH key not found at $key" >&2
	exit 1
fi

run_ssh() { ssh -i "$key" -o ConnectTimeout=20 "$host" "$@"; }

# Managed nodes currently tagged for this environment, one ID per line.
tagged_nodes() {
	aws ssm describe-instance-information --region "$REGION" \
		--filters "Key=tag:Project,Values=RaePortfolio" "Key=tag:Environment,Values=$TARGET" \
		--query 'InstanceInformationList[].InstanceId' --output text | tr '\t' '\n' | sed '/^$/d'
}

aws iam get-role --role-name "$ROLE" --query 'Role.RoleName' --output text >/dev/null 2>&1 || {
	echo "Error: IAM role $ROLE not found. Deploy the $TARGET stack first." >&2
	exit 1
}

# The agent records its managed-node ID here once registered.
existing="$(run_ssh 'sudo sh -c "command -v amazon-ssm-agent >/dev/null 2>&1 && test -s /var/lib/amazon/ssm/registration && grep -o \"mi-[0-9a-f]*\" /var/lib/amazon/ssm/registration | head -n 1" || true')"
if [[ -n "$existing" && "$FORCE" -eq 0 ]]; then
	status="$(aws ssm describe-instance-information --region "$REGION" \
		--filters "Key=InstanceIds,Values=$existing" \
		--query 'InstanceInformationList[0].[PingStatus,IamRole]' --output text 2>/dev/null || true)"
	echo "→ $TARGET instance is already registered as $existing ($status). Use --force to re-register."
	exit 0
fi

previous_nodes="$(tagged_nodes)"

echo "→ Creating a single-use activation for $ROLE..."
activation="$(aws ssm create-activation --region "$REGION" \
	--iam-role "$ROLE" \
	--registration-limit 1 \
	--default-instance-name "rae-portfolio-wp-$TARGET" \
	--description "rae-portfolio $TARGET WordPress instance (register-ssm.sh)" \
	--expiration-date "$(date -u -d '+55 minutes' +%Y-%m-%dT%H:%M:%SZ)" \
	--tags "Key=Project,Value=RaePortfolio" "Key=Environment,Value=$TARGET" \
	--output json)"
activation_id="$(printf '%s' "$activation" | sed -n 's/.*"ActivationId": *"\([^"]*\)".*/\1/p')"
activation_code="$(printf '%s' "$activation" | sed -n 's/.*"ActivationCode": *"\([^"]*\)".*/\1/p')"
unset activation
[[ -n "$activation_id" && -n "$activation_code" ]] || {
	echo "Error: could not read the activation from the AWS CLI output." >&2
	exit 1
}

delete_activation() {
	aws ssm delete-activation --region "$REGION" --activation-id "$activation_id" >/dev/null 2>&1 || true
}
trap delete_activation EXIT

echo "→ Installing and registering the SSM agent on $host..."
# The code travels on stdin so it never appears in a process list or log.
# shellcheck disable=SC2016  # the script below is expanded on the instance
remote_output="$(printf '%s\n%s\n%s\n%s\n' "$activation_id" "$activation_code" "$REGION" "$FORCE" |
	run_ssh 'sudo bash -c '"'"'
set -euo pipefail
read -r ACTIVATION_ID
read -r ACTIVATION_CODE
read -r REGION
read -r FORCE
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

if ! command -v amazon-ssm-agent >/dev/null 2>&1; then
  arch="$(dpkg --print-architecture)"
  deb="$(mktemp --suffix=.deb)"
  curl -fsS -o "$deb" "https://s3.${REGION}.amazonaws.com/amazon-ssm-${REGION}/latest/debian_${arch}/amazon-ssm-agent.deb"
  dpkg -i "$deb" >/dev/null
  rm -f "$deb"
fi

systemctl stop amazon-ssm-agent 2>/dev/null || true

if [ "$FORCE" = "1" ]; then
  # Drop the old identity, and the role credentials the agent cached for
  # root: it keeps using them until they expire, even after the node has
  # been moved to a different role.
  echo yes | amazon-ssm-agent -register -clear >/dev/null 2>&1 || true
  rm -f /root/.aws/credentials
fi

amazon-ssm-agent -register -code "$ACTIVATION_CODE" -id "$ACTIVATION_ID" -region "$REGION" >/tmp/ssm-register.log 2>&1 || {
  grep -i "error" /tmp/ssm-register.log | sed "s/$ACTIVATION_CODE/<code>/g" >&2
  rm -f /tmp/ssm-register.log
  exit 1
}
rm -f /tmp/ssm-register.log
systemctl enable --now amazon-ssm-agent >/dev/null 2>&1
sleep 3
systemctl is-active --quiet amazon-ssm-agent || { echo "ERROR: amazon-ssm-agent is not running" >&2; exit 1; }
grep -o "mi-[0-9a-f]*" /var/lib/amazon/ssm/registration | head -n 1
'"'"'')"

node="$(printf '%s\n' "$remote_output" | grep -o 'mi-[0-9a-f]*' | tail -n 1 || true)"
[[ -n "$node" ]] || {
	echo "Error: registration did not report a managed node ID." >&2
	exit 1
}

echo "→ Waiting for $node to come online..."
ping=""
for _ in $(seq 1 30); do
	ping="$(aws ssm describe-instance-information --region "$REGION" \
		--filters "Key=InstanceIds,Values=$node" \
		--query 'InstanceInformationList[0].PingStatus' --output text 2>/dev/null || true)"
	[[ "$ping" == "Online" ]] && break
	sleep 4
done
[[ "$ping" == "Online" ]] || {
	echo "Error: $node did not come online (status: ${ping:-unknown})." >&2
	exit 1
}

if [[ "$FORCE" -eq 1 ]]; then
	# Stale nodes still carry the environment tags, so a deploy targeted by
	# tag would also be sent to them and never complete.
	while IFS= read -r old; do
		[[ -z "$old" || "$old" == "$node" ]] && continue
		echo "→ Deregistering previous managed node $old"
		aws ssm deregister-managed-instance --region "$REGION" --instance-id "$old" || true
	done <<<"$previous_nodes"
fi

echo "✓ $TARGET instance registered as $node (role $ROLE, tags Project=RaePortfolio Environment=$TARGET)"
echo "  Nodes tagged for $TARGET: $(tagged_nodes | tr '\n' ' ')"
