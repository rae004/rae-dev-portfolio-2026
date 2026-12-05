#!/usr/bin/env bash
# Post-boot configuration for a WordPress-by-Lightsail instance
# (`wordpress_ls_1_0`). Idempotent — safe to re-run.
#
# The same steps live in the CDK user-data setup script
# (infrastructure/lib/rae-portfolio-stack.ts) and run automatically on a
# fresh instance. This script exists to apply them to an instance that is
# already running (user-data only runs at first boot), and to be the
# reviewable record of what was applied by hand.
#
# Usage:
#   PROD_SSH_HOST=admin@<ip> ./configure-instance.sh prod
#   DEV_SSH_HOST=admin@<ip>  ./configure-instance.sh dev     (after dev's migration)
#
# Env vars: <ENV>_SSH_HOST (required), <ENV>_SSH_KEY (default
# ~/.ssh/LightsailDefaultKey-us-east-1.pem), AWS_REGION (default us-east-1).
#
# Registering the instance with Systems Manager (needed for automated theme
# deploys) is a separate step with its own script: register-ssm.sh.
#
# What it does:
#   1. Enables mod_rewrite and AllowOverride for /var/www/html — the image
#      ships with neither, so pretty permalinks (and WPS Hide Login's custom
#      login slug) 404 at Apache. The REST API works regardless because it
#      uses ?rest_route=, which is why this went unnoticed.
#   2. Flushes WordPress rewrite rules so .htaccess is written.
#   3. Installs unattended-upgrades for daily Debian security updates.
#   4. Makes the uploads tree group-writable by Apache (seed-created month
#      folders otherwise block uploads to posts dated in that month).
#   5. Makes Apache refuse requests that did not come through CloudFront
#      (no X-Origin-Verify secret). Skipped unless the secret exists in SSM
#      (origin-secret.sh), and rolled back automatically if the site stops
#      answering through CloudFront, e.g. because the stack has not been
#      deployed with the header yet. Requests from the instance itself and
#      /health-check.php stay open. This step is NOT in the CDK user-data
#      script: a new instance needs this script run once after it boots.
#   6. Hardens Apache: no directory listings (the image lists
#      /wp-content/uploads/ and friends to anyone), xmlrpc.php, readme.html
#      and license.txt refused, and no version or host name in error pages
#      and the Server header. Like step 5, this is NOT in the CDK user-data
#      script.
#   7. Installs the lean /health-check.php: it answers {"status":"ok"} (or 503
#      {"status":"error"} when WordPress is missing) without loading
#      WordPress, with no CORS header and no address or URL details. The CDK
#      user-data still writes the old verbose file on a first boot and must
#      NOT be edited to change that (a user-data change replaces the
#      instance), so this step is what installs the lean one. The instance-
#      setup Lambda only reads `status`.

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

echo "→ Configuring $TARGET WordPress instance at $host..."
{
	printf 'ORIGIN_VERIFY_SECRET=%s\n' "$origin_secret"
	cat <<'REMOTE'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

WP_ROOT=/var/www/html
if [ ! -f "$WP_ROOT/wp-load.php" ]; then
  echo "ERROR: $WP_ROOT is not a WordPress install (is this the Lightsail image?)" >&2
  exit 1
fi

# 1. Pretty permalinks: mod_rewrite + AllowOverride for the document root.
a2enmod -q rewrite
cat > /etc/apache2/conf-available/rae-wordpress.conf <<'CONF'
# Managed by rae-dev-portfolio (wordpress/scripts/configure-instance.sh and
# the CDK setup script). Lets WordPress's .htaccess rewrite rules apply.
<Directory /var/www/html>
    AllowOverride All
</Directory>

# The image's memory-based tuning caps prefork at 5 workers on a 1 GB box.
# CloudFront holds keep-alive connections to this origin, and wp-admin fans
# out dozens of parallel requests, so 5 workers queue badly. 10 workers at
# ~50 MB each still fits; a short keep-alive frees workers sooner.
# (conf-enabled loads after mods-enabled, so these win over mpm_prefork.conf.)
MaxRequestWorkers 10
ServerLimit 10
KeepAliveTimeout 2
CONF
a2enconf -q rae-wordpress
apache2ctl -t
# restart, not reload: ServerLimit/MaxRequestWorkers are only read at startup.
systemctl restart apache2
echo "apache: mod_rewrite + AllowOverride + worker tuning applied"

# 2. WordPress's standard .htaccess. Written here rather than via
#    `wp rewrite flush --hard`: WP-CLI can't see Apache's loaded modules
#    from the command line, so WordPress silently skips writing the file.
if [ ! -f "$WP_ROOT/.htaccess" ]; then
  cat > "$WP_ROOT/.htaccess" <<'HTACCESS'
# BEGIN WordPress
<IfModule mod_rewrite.c>
RewriteEngine On
RewriteBase /
RewriteRule ^index\.php$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.php [L]
</IfModule>
# END WordPress
HTACCESS
  chown admin:www-data "$WP_ROOT/.htaccess"
  chmod 664 "$WP_ROOT/.htaccess"
  echo "wordpress: .htaccess written"
else
  echo "wordpress: .htaccess already present"
fi
sudo -u admin wp --path="$WP_ROOT" rewrite flush --quiet
echo "wordpress: rewrite rules flushed"

# 3. Daily Debian security updates.
if ! dpkg -s unattended-upgrades >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq unattended-upgrades >/dev/null
fi
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
APT
systemctl enable -q --now unattended-upgrades
echo "unattended-upgrades: enabled"

# 4. Uploads tree writable by Apache. WordPress files uploads under the
#    attached post's year/month, so a folder created by wp-cli as `admin`
#    (seeding) with the default umask is 755 and Apache (www-data) can't
#    write into it. Normalise: group www-data, dirs 2775 (setgid so new
#    subfolders inherit the group), files 664.
UPLOADS="$WP_ROOT/wp-content/uploads"
chown -R admin:www-data "$UPLOADS"
find "$UPLOADS" -type d -exec chmod 2775 {} +
find "$UPLOADS" -type f -exec chmod 664 {} +
echo "uploads: ownership and permissions normalised"

# Verify a pretty URL reaches WordPress (anything but an Apache 404).
code=$(curl -s -o /dev/null -w '%{http_code}' http://localhost/wp-login.php)
echo "http://localhost/wp-login.php -> $code"

# 5. Refuse requests that did not come through CloudFront.
#    An <If> block that only ever ADDS a denial: a <Location> with its own
#    Require would replace the stock rules that hide .htaccess and friends.
if [ -n "$ORIGIN_VERIFY_SECRET" ]; then
  CONF=/etc/apache2/conf-available/rae-origin-verify.conf
  had_conf=0
  if [ -f "$CONF" ]; then cp -p "$CONF" "$CONF.previous"; had_conf=1; fi
  ( umask 077
    cat > "$CONF" <<CONF
# Managed by rae-dev-portfolio (wordpress/scripts/configure-instance.sh).
# CloudFront adds X-Origin-Verify to every request it sends here. Anything
# else is refused, except requests from this machine (theme deploy smoke
# test, WP-CLI) and the health check the instance-setup Lambda calls.
<If "%{HTTP:X-Origin-Verify} != '$ORIGIN_VERIFY_SECRET' && ! -R '127.0.0.0/8' && ! -R '::1' && %{REQUEST_URI} != '/health-check.php'">
    Require all denied
</If>
CONF
  )
  chown root:root "$CONF"
  chmod 600 "$CONF"

  origin_verify_undo() {
    if [ "$had_conf" = 1 ]; then
      mv "$CONF.previous" "$CONF"
    else
      a2disconf -q rae-origin-verify || true
      rm -f "$CONF"
    fi
    systemctl restart apache2
  }

  a2enconf -q rae-origin-verify
  if ! apache2ctl -t; then
    origin_verify_undo
    echo "ERROR: origin-verify rule failed Apache's config test; rolled back." >&2
    exit 1
  fi
  systemctl restart apache2

  # The site must still answer through CloudFront (a dynamic, uncached URL)
  # and from this machine. If not, CloudFront is not sending this secret yet.
  site="$(sudo -u admin wp --path="$WP_ROOT" eval 'echo home_url();')"
  probe='/?rest_route=/wp/v2/skills&per_page=1'
  via_cdn=000
  for _ in 1 2 3; do
    via_cdn=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "${site}${probe}&origin_verify_check=$(date +%s%N)" || true)
    [ "$via_cdn" = 200 ] && break
    sleep 3
  done
  via_local=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "http://127.0.0.1${probe}" || true)
  if [ "$via_cdn" != 200 ] || [ "$via_local" != 200 ]; then
    origin_verify_undo
    echo "ERROR: with the origin-verify rule on, $site answered $via_cdn through CloudFront and $via_local locally." >&2
    echo "       Rolled back. Has the stack been deployed since origin-secret.sh ran?" >&2
    exit 1
  fi
  rm -f "$CONF.previous"
  echo "origin-verify: enforced ($site -> $via_cdn through CloudFront, $via_local locally)"
else
  echo "origin-verify: no secret for this environment, rule left as it is"
fi

# 6. Apache hardening. The file name starts with zz- so it loads after
#    Debian's security.conf, which sets ServerTokens and ServerSignature.
HARDEN=/etc/apache2/conf-available/zz-rae-hardening.conf
cat > "$HARDEN" <<'CONF'
# Managed by rae-dev-portfolio (wordpress/scripts/configure-instance.sh).

# No directory listings: the image's apache2.conf sets "Options Indexes" on
# the document root itself, which lists any folder without an index file and
# exposes every upload and the installed plugins. The section must name the
# same directory to win: a rule on /var/www/ is overridden by that one.
<Directory /var/www/html>
    Options -Indexes
</Directory>

# XML-RPC is unused here (the frontend and the importer use the REST API) and
# is the usual route for password guessing around a hidden login page.
# readme.html and license.txt give away the WordPress version.
<FilesMatch "^(xmlrpc\.php|readme\.html|license\.txt)$">
    Require all denied
</FilesMatch>

# Error pages and the Server header say nothing about versions or the host.
ServerTokens Prod
ServerSignature Off
CONF
a2enconf -q zz-rae-hardening
if ! apache2ctl -t; then
  a2disconf -q zz-rae-hardening || true
  rm -f "$HARDEN"
  echo "ERROR: the hardening rules failed Apache's config test; removed." >&2
  exit 1
fi
systemctl restart apache2

# Checked from this machine, which the origin-verify rule lets through.
mkdir -p "$WP_ROOT/wp-content/uploads"
listing=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 http://127.0.0.1/wp-content/uploads/ || true)
xmlrpc=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 http://127.0.0.1/xmlrpc.php || true)
rest=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 'http://127.0.0.1/?rest_route=/wp/v2/skills&per_page=1' || true)
echo "hardening: /wp-content/uploads/ -> $listing (want 403), /xmlrpc.php -> $xmlrpc (want 403), REST -> $rest (want 200)"
if [ "$listing" != 403 ] || [ "$xmlrpc" != 403 ] || [ "$rest" != 200 ]; then
  echo "ERROR: the hardening rules are on but did not give the expected answers." >&2
  exit 1
fi

# 7. Lean health check, written atomically (temp file in the same folder, then
#    rename) with the owner and mode the CDK user-data gives the old file. No
#    WordPress load, no CORS header, no server address or URL details.
HEALTH="$WP_ROOT/health-check.php"
HEALTH_TMP="$(mktemp "$WP_ROOT/.health-check.XXXXXX")"
cat > "$HEALTH_TMP" <<'PHP'
<?php
header('Content-Type: application/json');
header('Cache-Control: no-store');
if (is_file(__DIR__ . '/wp-load.php')) {
    http_response_code(200);
    echo '{"status":"ok"}';
} else {
    http_response_code(503);
    echo '{"status":"error"}';
}
PHP
php -l "$HEALTH_TMP" >/dev/null
chown admin:www-data "$HEALTH_TMP"
chmod 644 "$HEALTH_TMP"
mv -f "$HEALTH_TMP" "$HEALTH"
health_body=$(curl -s --max-time 20 -w '\n%{http_code}' http://127.0.0.1/health-check.php || true)
health_code="${health_body##*$'\n'}"
health_body="${health_body%$'\n'*}"
echo "health check: http://127.0.0.1/health-check.php -> $health_code $health_body"
if [ "$health_code" != 200 ] || [ "$health_body" != '{"status":"ok"}' ]; then
  echo "ERROR: the lean health check did not answer 200 {\"status\":\"ok\"}." >&2
  exit 1
fi
REMOTE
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
