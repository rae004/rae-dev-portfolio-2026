import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as lightsail from 'aws-cdk-lib/aws-lightsail';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigwv2int from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { Construct } from 'constructs';
import { buildRewriteFunctionCode } from './app-routes';

export interface RaePortfolioStackProps extends cdk.StackProps {
  envName: string;
  domainName: string;
  certificateArn?: string;
  // Prod only. When false, the stack skips the apex (`domainName`) and
  // `www.` records so it can be deployed while another host still owns
  // those names in Route 53 (the Vercel → AWS cutover window). Every other
  // record (api., media.) is still created. Defaults to true.
  manageApexDns?: boolean;
  // Lightsail blueprint for the WordPress instance. Defaults to the
  // Lightsail-packaged `wordpress_ls_1_0`. CHANGING THIS ON A DEPLOYED STACK
  // REPLACES THE INSTANCE (and its database) — only do it as a planned
  // migration. Dev pins the legacy Bitnami `wordpress` until then.
  wordpressBlueprintId?: string;
  // IPv4 CIDRs allowed to reach SSH (port 22) on the WordPress instance, e.g.
  // ['203.0.113.7/32']. Empty or omitted means NO port 22 rule at all: SSH is
  // closed, which fails safe when the setting is missing. Set from
  // SSH_ALLOWED_CIDRS in infrastructure/.env (see bin/infrastructure.ts).
  sshAllowedCidrs?: string[];
}

export const DEFAULT_WORDPRESS_BLUEPRINT = 'wordpress_ls_1_0';

// Request header CloudFront adds on every request to the WordPress origin.
// Apache on the instance refuses requests that lack the matching value
// (wordpress/scripts/configure-instance-remote.sh), so the origin cannot be reached
// around CloudFront. The value lives in SSM Parameter Store, never in the repo.
// Id of the prod stack in bin/infrastructure.ts. The dev stack's diff role may
// read this stack's template; a test checks the two stay in step.
export const PROD_STACK_NAME = 'RaePortfolioProd';

export const ORIGIN_VERIFY_HEADER = 'X-Origin-Verify';
export const originVerifyParameterName = (envName: string): string =>
  `/rae-portfolio/${envName}/origin-verify-secret`;

export class RaePortfolioStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: RaePortfolioStackProps) {
    super(scope, id, props);

    const {
      envName,
      domainName,
      certificateArn,
      manageApexDns = true,
      wordpressBlueprintId = DEFAULT_WORDPRESS_BLUEPRINT,
      sshAllowedCidrs = [],
    } = props;

    // S3 Bucket for hosting static website
    const websiteBucket = new s3.Bucket(this, 'WebsiteBucket', {
      bucketName: `rae-portfolio-${envName}-${cdk.Aws.ACCOUNT_ID}`,
      publicReadAccess: false, // Will be accessed through CloudFront only
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: envName === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: envName !== 'prod',
      versioned: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      lifecycleRules: [{
        id: 'DeleteOldVersions',
        noncurrentVersionExpiration: cdk.Duration.days(30),
      }],
    });

    // SSL Certificate (if provided)
    let certificate: acm.ICertificate | undefined;
    if (certificateArn) {
      certificate = acm.Certificate.fromCertificateArn(this, 'Certificate', certificateArn);
    }

    // Frontend CloudFront Distribution with Origin Access Control (OAC) - AWS Best Practice
    const apiFqdn = envName === 'prod' ? `api.${domainName}` : `api-dev.${domainName}`;
    const frontendFqdn = envName === 'prod' ? domainName : `${envName}.${domainName}`;
    // Security headers on every frontend response. The Content-Security-Policy
    // is deliberately narrow (no framing, no <base> hijack, no plugins): a
    // script-src allow-list needs hashes for the inline scripts in index.html
    // plus the reCAPTCHA and YouTube hosts, and is tracked separately.
    // HSTS covers this host only: other rae-dev.com subdomains are not ours to
    // promise HTTPS for from here.
    const frontendSecurityHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'FrontendSecurityHeadersPolicy', {
      responseHeadersPolicyName: `rae-portfolio-frontend-security-${envName}`,
      comment: `Security response headers for the ${envName} frontend`,
      securityHeadersBehavior: {
        strictTransportSecurity: {
          accessControlMaxAge: cdk.Duration.days(365),
          includeSubdomains: false,
          override: true,
        },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
        contentSecurityPolicy: {
          contentSecurityPolicy: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          override: true,
        },
      },
      customHeadersBehavior: {
        customHeaders: [{
          header: 'Permissions-Policy',
          value: 'camera=(), microphone=(), geolocation=()',
          override: true,
        }],
      },
    });

    // Rewrites the URLs of real app pages to /index.html so they answer 200;
    // anything else reaches S3 as a missing object and gets the 404 below.
    // The page list lives in lib/app-routes.ts.
    const appRouteFunction = new cloudfront.Function(this, 'AppRouteFunction', {
      comment: `Rewrite app routes to /index.html (${envName})`,
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(buildRewriteFunctionCode()),
    });

    const frontendDistribution = new cloudfront.Distribution(this, 'FrontendDistribution', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(websiteBucket), // Modern OAC approach
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.CORS_S3_ORIGIN,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
        compress: true,
        responseHeadersPolicy: frontendSecurityHeadersPolicy,
        functionAssociations: [{
          function: appRouteFunction,
          eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
        }],
      },
      // Prod also answers on www.: the stack creates that CNAME, and
      // CloudFront 403s any hostname not listed here.
      domainNames: certificate
        ? envName === 'prod'
          ? [frontendFqdn, `www.${frontendFqdn}`]
          : [frontendFqdn]
        : undefined,
      certificate,
      defaultRootObject: 'index.html',
      errorResponses: [{
        httpStatus: 404,
        responseHttpStatus: 404,
        responsePagePath: '/index.html',
        ttl: cdk.Duration.seconds(60),
      }, {
        httpStatus: 403,
        responseHttpStatus: 404,
        responsePagePath: '/index.html',
        ttl: cdk.Duration.seconds(60),
      }],
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100, // US, Canada, Europe
      enabled: true,
      comment: `Frontend CloudFront distribution for ${frontendFqdn}`,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
    });

    // Note: S3BucketOrigin.withOriginAccessControl() automatically handles the bucket policy

    // WordPress LightSail Instance
    //
    // Blueprint: the Bitnami-packaged `wordpress` blueprint is deprecated
    // (no updates since 2026-05-19; can't create instances from it after
    // 2026-11-19). New instances use the Lightsail-packaged
    // `wordpress_ls_1_0`. Layout differs — see the setup script below — so
    // it detects which one it's on. Dev still pins the legacy blueprint
    // (bin/infrastructure.ts) until it's migrated; changing a running
    // instance's blueprint REPLACES the instance and its database.
    //
    // The setup script is written to disk and run with bash explicitly.
    // Lightsail wraps user-data in its own `#!/bin/sh` prelude, so a bash
    // shebang here is cosmetic and the script would otherwise run under dash
    // (which is exactly how the first prod deploy died: `set -o pipefail` is
    // illegal in dash → exit 2 at 0.6 s, silently, before any configuration).
    // DO NOT EDIT the text of this script (or the user-data built from it)
    // casually. CloudFormation REPLACES an AWS::Lightsail::Instance when its
    // UserData changes, which destroys the live WordPress server. A test
    // (`user-data guard`) pins a SHA-256 of the synthesized user-data per
    // environment so such a change cannot slip through a review.
    //
    // In particular the /health-check.php written near the end of this script
    // is the OLD, verbose version (it loads WordPress and reports the server
    // address and URLs). It is only ever written on a first boot. The lean
    // version (`{"status":"ok"}`, no WordPress load, no CORS header) is
    // installed on running instances by wordpress/scripts/configure-instance.sh
    // (step 7), which overwrites this file. A brand-new instance therefore
    // needs that script run once after it boots, like the origin lock does.
    // If the user-data really must change, plan the replacement deliberately
    // (new instance, static IP re-attach, data migration) and update the
    // pinned hashes in test/infrastructure.test.ts.
    const wordpressSetupScript = `#!/bin/bash
set -euo pipefail
# cloud-init's PATH lacks /usr/local/bin, where the Lightsail image installs wp-cli.
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
LOG_FILE=/var/log/wordpress-setup.log
exec 1> >(tee -a "$LOG_FILE") 2>&1
echo "$(date): starting WordPress setup for https://${apiFqdn}"

# ---- Detect blueprint layout ---------------------------------------------
if [ -d /opt/bitnami/wordpress ]; then
  FLAVOR=bitnami
  WP_ROOT=/opt/bitnami/wordpress
  WP_OWNER=bitnami:bitnami
  restart_web() { /opt/bitnami/ctlscript.sh restart apache; }
elif [ -f /var/www/html/wp-load.php ]; then
  FLAVOR=lightsail
  WP_ROOT=/var/www/html
  WP_OWNER=admin:www-data
  restart_web() { systemctl restart apache2; }
  # The image's default vhost 301s every plain-HTTP request to https:// on
  # a self-signed cert. CloudFront reaches this origin over plain HTTP and
  # already enforces HTTPS for visitors, and the config Lambda's health
  # probes are plain HTTP — so the instance-level redirect must go.
  # No reload here: on first boot Apache may not be up yet (reload fails,
  # and set -e would abort the whole script). restart_web at the end
  # applies it.
  sed -i -E '/^[[:space:]]*Rewrite(Engine|Cond|Rule)/ s|^|# rae-disabled (CloudFront terminates TLS): |' /etc/apache2/sites-available/000-default.conf
  echo "disabled Apache HTTP->HTTPS redirect (applied on restart below)"
  # Pretty permalinks: the image ships without mod_rewrite or AllowOverride,
  # so WordPress's .htaccess rules (and WPS Hide Login's slug) would 404 at
  # Apache. Same steps as wordpress/scripts/configure-instance.sh.
  a2enmod -q rewrite
  cat > /etc/apache2/conf-available/rae-wordpress.conf <<'CONF'
# Managed by rae-dev-portfolio (CDK setup script / configure-instance.sh).
<Directory /var/www/html>
    AllowOverride All
</Directory>
# 10 prefork workers (image default: 5) and a short keep-alive — CloudFront
# keeps origin connections open and wp-admin fans out many parallel requests.
MaxRequestWorkers 10
ServerLimit 10
KeepAliveTimeout 2
CONF
  a2enconf -q rae-wordpress
  apache2ctl -t
  # Daily Debian security updates.
  export DEBIAN_FRONTEND=noninteractive
  apt-get install -y -qq unattended-upgrades >/dev/null 2>&1 || echo "WARN: unattended-upgrades install failed"
  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
APT
  systemctl enable -q --now unattended-upgrades || true
else
  echo "ERROR: no WordPress installation found"
  exit 1
fi
if [ -f "$WP_ROOT/wp-config.php" ]; then
  WP_CONFIG="$WP_ROOT/wp-config.php"
else
  WP_CONFIG="$(dirname "$WP_ROOT")/wp-config.php"
fi
echo "layout=$FLAVOR root=$WP_ROOT config=$WP_CONFIG"
WP="wp --allow-root --path=$WP_ROOT"

# ---- Wait until WordPress is installed and answering (max 25 min) ---------
# 10 minutes was not enough: on a nano_3_0 (512 MB) the image's own first-boot
# WordPress provisioning alone can take >10 min (dev migration, 2026-10-24).
for i in $(seq 1 150); do
  if [ -f "$WP_CONFIG" ] && $WP core is-installed >/dev/null 2>&1 && curl -fs -o /dev/null http://localhost/; then
    echo "WordPress ready (check $i)"
    break
  fi
  if [ "$i" -eq 150 ]; then
    echo "ERROR: WordPress not ready after 25 minutes"
    exit 1
  fi
  sleep 10
done

# ---- Public IP for the log (IMDSv2 — v1 is disabled on Lightsail images) --
TOKEN=$(curl -s -m 5 -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60" || true)
PUBLIC_IP=$(curl -s -m 5 -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/public-ipv4 || echo unknown)
echo "public ip: $PUBLIC_IP  cloudfront: ${apiFqdn}"

# ---- wp-config.php: make WordPress CloudFront/HTTPS aware -----------------
MODE=$(stat -c %a "$WP_CONFIG")
OWNER_USER=$(stat -c %U "$WP_CONFIG")
OWNER_GROUP=$(stat -c %G "$WP_CONFIG")
cp -p "$WP_CONFIG" "$WP_CONFIG.original"

# Both blueprints ship WP_HOME/WP_SITEURL derived from HTTP_HOST. Remove them
# so the definitions inserted below are authoritative rather than a
# "constant already defined" no-op.
sed -i "/^define( *'WP_HOME'/d; /^define( *'WP_SITEURL'/d" "$WP_CONFIG"

cat > /tmp/rae-head.php <<'PHP'
<?php
// CloudFront terminates TLS; let WordPress see the original scheme and host.
if (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https') {
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['SERVER_PORT'] = 443;
    $_SERVER['REQUEST_SCHEME'] = 'https';
}
if (isset($_SERVER['HTTP_X_FORWARDED_HOST']) && $_SERVER['HTTP_X_FORWARDED_HOST'] === '${apiFqdn}') {
    $_SERVER['HTTP_HOST'] = '${apiFqdn}';
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['SERVER_PORT'] = 443;
    $_SERVER['REQUEST_SCHEME'] = 'https';
}
if (!isset($_SERVER['HTTP_HOST'])) {
    $_SERVER['HTTP_HOST'] = '${apiFqdn}';
}
PHP

cat > /tmp/rae-constants.php <<'PHP'
// Canonical public URLs (behind CloudFront). Override the database options.
define( 'WP_HOME', 'https://${apiFqdn}' );
define( 'WP_SITEURL', 'https://${apiFqdn}' );
define( 'WP_CONTENT_URL', 'https://${apiFqdn}/wp-content' );
define( 'FORCE_SSL_ADMIN', true );
// WP-CLI runs without a request; give it the same view of the world.
if ( defined( 'WP_CLI' ) ) {
    $_SERVER['HTTP_HOST'] = '${apiFqdn}';
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['SERVER_PORT'] = 443;
    $_SERVER['REQUEST_SCHEME'] = 'https';
}

PHP

# Prepend the header (dropping the original <?php line), then insert the
# constants just before WordPress's "stop editing" marker.
{ cat /tmp/rae-head.php; tail -n +2 "$WP_CONFIG"; } > /tmp/rae-wp-config-1.php
awk -v f=/tmp/rae-constants.php '/That.s all, stop editing/ { while ((getline l < f) > 0) print l } { print }' /tmp/rae-wp-config-1.php > /tmp/rae-wp-config-2.php
php -l /tmp/rae-wp-config-2.php
install -m "$MODE" -o "$OWNER_USER" -g "$OWNER_GROUP" /tmp/rae-wp-config-2.php "$WP_CONFIG"
rm -f /tmp/rae-head.php /tmp/rae-constants.php /tmp/rae-wp-config-1.php /tmp/rae-wp-config-2.php
echo "wp-config.php updated"

# ---- Database URL options -------------------------------------------------
$WP option update home "https://${apiFqdn}"
$WP option update siteurl "https://${apiFqdn}"
echo "home=$($WP option get home) siteurl=$($WP option get siteurl)"
# WordPress's standard .htaccess so pretty permalinks work (needs the Apache
# config above). Written directly: WP-CLI can't detect mod_rewrite from the
# command line, so \`wp rewrite flush --hard\` silently skips the file.
if [ ! -f "$WP_ROOT/.htaccess" ]; then
  cat > "$WP_ROOT/.htaccess" <<'HTACCESS'
# BEGIN WordPress
<IfModule mod_rewrite.c>
RewriteEngine On
RewriteBase /
RewriteRule ^index\\.php$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.php [L]
</IfModule>
# END WordPress
HTACCESS
  chown "$WP_OWNER" "$WP_ROOT/.htaccess"
  chmod 664 "$WP_ROOT/.htaccess"
fi
$WP rewrite flush --quiet || true

# ---- Health check endpoint (used by the WordPressConfig custom resource) --
cat > "$WP_ROOT/health-check.php" <<'PHP'
<?php
header("Content-Type: application/json");
header("Access-Control-Allow-Origin: *");
$health = [
    "status" => "ok",
    "timestamp" => date("c"),
    "server_ip" => $_SERVER["SERVER_ADDR"] ?? "unknown",
];
if (file_exists(__DIR__ . "/wp-load.php")) {
    $health["wordpress"] = "detected";
    define("WP_USE_THEMES", false);
    require_once(__DIR__ . "/wp-load.php");
    $expected = "https://${apiFqdn}";
    $health["wordpress_home"] = home_url();
    $health["wordpress_siteurl"] = site_url();
    $health["https_configured"] = (strpos(home_url(), "https://") === 0);
    $health["ssl_admin_enabled"] = defined("FORCE_SSL_ADMIN") && FORCE_SSL_ADMIN;
    $health["urls_correctly_configured"] = (home_url() === $expected && site_url() === $expected);
    $health["wp_home_constant"] = defined("WP_HOME") ? WP_HOME : "not defined";
    $health["wp_siteurl_constant"] = defined("WP_SITEURL") ? WP_SITEURL : "not defined";
} else {
    $health["wordpress"] = "missing";
    $health["status"] = "error";
}
http_response_code($health["status"] === "ok" ? 200 : 503);
echo json_encode($health, JSON_PRETTY_PRINT);
PHP
chown "$WP_OWNER" "$WP_ROOT/health-check.php"
chmod 644 "$WP_ROOT/health-check.php"

restart_web
echo "$(date): WordPress setup complete — https://${apiFqdn}/health-check.php"
`;

    // The instance name carries the blueprint generation. CloudFormation
    // refuses to *replace* a custom-named resource ("Rename … and update the
    // stack again"), and changing the blueprint is a replacement — so the
    // name must change with it. Legacy Bitnami keeps the bare name.
    const blueprintTag =
      wordpressBlueprintId === 'wordpress'
        ? ''
        : `-${wordpressBlueprintId.replace(/^wordpress_?/, '').replace(/_/g, '')}`; // wordpress_ls_1_0 → -ls10
    const wordpressInstanceName = `rae-portfolio-wp-${envName}${blueprintTag}`;

    const wordpressInstance = new lightsail.CfnInstance(this, 'WordPressInstance', {
      instanceName: wordpressInstanceName,
      blueprintId: wordpressBlueprintId,
      // micro_3_0 ($7/month) everywhere: the Lightsail WordPress image does
      // not reliably finish first-boot provisioning in nano_3_0's 512 MB
      // (three failed attempts during the 2026-10-24 dev migration: one
      // marginal ~13 min boot, one wedged instance, one still unprovisioned
      // at 30+ min). Prod's micro passed its health gate first try.
      bundleId: 'micro_3_0',
      availabilityZone: `${this.region}a`,
      // Declared explicitly, because Lightsail's default firewall for this
      // blueprint is not what we want:
      //   - 22: only the addresses in sshAllowedCidrs (seed.sh, import-photos.sh,
      //     configure-instance.sh and register-ssm.sh still use SSH). With none
      //     set there is no rule and SSH is closed. Lightsail's browser SSH
      //     does not work either way; theme deploys use SSM and need no port.
      //   - 80: world-open at the firewall, because CloudFront reaches the
      //     origin over plain HTTP at <static-ip>.nip.io and Lightsail firewalls
      //     cannot use AWS prefix lists. Apache refuses requests without the
      //     X-Origin-Verify secret instead (see wordpressOrigin below).
      //   - 443: deliberately absent. CloudFront never uses it, and Apache's
      //     default-ssl vhost would otherwise serve the site around CloudFront.
      networking: {
        ports: [
          ...(sshAllowedCidrs.length > 0
            ? [{ fromPort: 22, toPort: 22, protocol: 'tcp', cidrs: sshAllowedCidrs }]
            : []),
          { fromPort: 80, toPort: 80, protocol: 'tcp', cidrs: ['0.0.0.0/0'], ipv6Cidrs: ['::/0'] },
        ],
      },
      userData: [
        '#!/bin/sh',
        '# Lightsail prepends its own #!/bin/sh prelude; write the real script and run it with bash.',
        "cat > /root/rae-wp-setup.sh <<'RAE_SETUP_EOF'",
        wordpressSetupScript,
        'RAE_SETUP_EOF',
        'chmod 700 /root/rae-wp-setup.sh',
        '# MUST NOT run inline: on the Lightsail-packaged image the WordPress',
        '# installer itself is a cloud-init runcmd, which executes AFTER this',
        '# user-data script in the same run-parts pass. Running the setup',
        '# script here blocks cloud-init, so WordPress never installs and the',
        "# script's own wait loop deadlocks (dev migration, 2026-10-24).",
        '# systemd-run detaches it into its own transient unit; its wait loop',
        '# then polls until the image install finishes.',
        'systemd-run --unit=rae-wp-setup bash /root/rae-wp-setup.sh',
      ].join('\n'),
      tags: [{
        key: 'Environment',
        value: envName,
      }, {
        key: 'Project',
        value: 'RaePortfolio',
      }],
    });

    // Static IP for WordPress
    const staticIp = new lightsail.CfnStaticIp(this, 'WordPressStaticIP', {
      staticIpName: `rae-portfolio-wp-ip-${envName}`,
    });

    // Origins allowed to call WordPress from a browser. De-duplicated: for
    // prod `frontendFqdn` IS the apex, and CloudFront rejects a policy with the
    // same origin listed twice.
    const corsAllowedOrigins = [
      ...new Set([
        'http://localhost:5173',           // Local development
        `https://${frontendFqdn}`,         // Frontend domain (dev.rae-dev.com or rae-dev.com)
        `https://${domainName}`,           // Apex (prod frontend; also allowed from dev)
        ...(envName === 'prod' ? [`https://www.${domainName}`] : []),
      ]),
    ];

    // CORS Response Headers Policy for WordPress API
    const corsResponseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'WordPressCorsPolicy', {
      responseHeadersPolicyName: `rae-portfolio-cors-policy-${envName}`,
      comment: 'CORS headers policy for WordPress REST API',
      corsBehavior: {
        accessControlAllowCredentials: true,
        accessControlAllowHeaders: ['Content-Type', 'Authorization', 'X-WP-Nonce', 'X-Requested-With'],
        accessControlAllowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'HEAD'],
        accessControlAllowOrigins: corsAllowedOrigins,
        accessControlExposeHeaders: ['X-WP-Total', 'X-WP-TotalPages'],
        accessControlMaxAge: cdk.Duration.hours(24),
        originOverride: false,
      },
    });

    // WordPress CloudFront Distribution for HTTPS API access
    //
    // The origin-verify secret is read from SSM Parameter Store at deploy time
    // (a CloudFormation parameter, so the value is never in the synthesized
    // template). The parameter must exist before the first deploy:
    // wordpress/scripts/origin-secret.sh creates it. CloudFormation only
    // re-reads it on a stack update, so rotating the secret needs a deploy.
    const originVerifySecret = ssm.StringParameter.valueForStringParameter(
      this,
      originVerifyParameterName(envName)
    );
    const wordpressOrigin = new origins.HttpOrigin(`${staticIp.attrIpAddress}.nip.io`, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
      customHeaders: {
        'X-Forwarded-Host': apiFqdn, // Pass the custom domain to WordPress
        'X-Forwarded-Proto': 'https', // Tell WordPress the request came via HTTPS
        [ORIGIN_VERIFY_HEADER]: originVerifySecret, // Proves the request came through this distribution
      },
    });

    // Static assets (core CSS/JS, theme/plugin files, uploads) are cached at
    // the edge. Without this, every wp-admin page pulled ~100 asset requests
    // through CloudFront to an Apache with 5 workers — the whole admin queued
    // behind its own stylesheets. Query strings are part of the key so
    // WordPress's `?ver=` cache-busting keeps working across updates.
    const wordpressStaticCachePolicy = new cloudfront.CachePolicy(this, 'WordPressStaticCachePolicy', {
      cachePolicyName: `rae-portfolio-wp-static-${envName}`,
      comment: 'WordPress static assets: cache at the edge, keyed on query string (?ver=)',
      defaultTtl: cdk.Duration.days(1),
      maxTtl: cdk.Duration.days(365),
      minTtl: cdk.Duration.seconds(0),
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.all(),
      headerBehavior: cloudfront.CacheHeaderBehavior.none(),
      cookieBehavior: cloudfront.CacheCookieBehavior.none(),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });
    const wordpressStaticBehavior: cloudfront.BehaviorOptions = {
      origin: wordpressOrigin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachePolicy: wordpressStaticCachePolicy,
      responseHeadersPolicy: corsResponseHeadersPolicy,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
      cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
      compress: true,
    };

    // The public REST API. The frontend calls WordPress at `/?rest_route=...`,
    // and CloudFront matches a path pattern against the path only, so the
    // pattern `/` is exactly those calls. wp-admin uses `/wp-json/`, and
    // `/wp-admin/`, `/wp-login.php` and `/wp-content/` are other paths: none
    // of them match. Design: documentation/archive/api_caching_plan.md.
    //
    // Compressed (Stage A) and kept at the edge for 3 minutes (Stage B).
    // CloudFront compresses only under a cache policy with gzip/Brotli on.
    //
    // 3 minutes is the longest an edit in wp-admin stays invisible to a new
    // visitor. WordPress sends no Cache-Control on most of these responses,
    // so the default applies; the two endpoints that send `max-age=300`
    // (reCAPTCHA status, social links) are capped by the maximum. Only GET
    // and HEAD are cached: the reCAPTCHA verify POST always reaches WordPress.
    //
    // The key holds the whole query string (`rest_route` IS the request) and
    // nothing else. Leaving cookies and headers out of the policy also means
    // CloudFront does not send them to WordPress, and it strips Authorization
    // on GET/HEAD. WordPress therefore only ever answers these as an anonymous
    // visitor, which is what makes the responses safe to cache. Do NOT attach
    // an origin request policy that forwards cookies or Authorization.
    const API_CACHE_TTL = cdk.Duration.minutes(3);
    const wordpressApiCachePolicy = new cloudfront.CachePolicy(this, 'WordPressApiCachePolicy', {
      cachePolicyName: `rae-portfolio-wp-api-${envName}`,
      comment: 'WordPress REST API at /?rest_route=: anonymous, compressed, cached 3 min, keyed on query string',
      minTtl: cdk.Duration.seconds(0),
      defaultTtl: API_CACHE_TTL,
      maxTtl: API_CACHE_TTL,
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.all(),
      headerBehavior: cloudfront.CacheHeaderBehavior.none(),
      cookieBehavior: cloudfront.CacheCookieBehavior.none(),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    // CORS for the API behaviour is decided by CloudFront, not WordPress
    // (`originOverride: true`). `Origin` is not in the cache key, so one stored
    // response has to serve every allowed origin: CloudFront adds the header
    // per request, after the cache. It also means an origin that is not listed
    // gets no Access-Control-Allow-Origin, whatever WordPress would have said.
    // No credentials: nothing sent to this path is logged in.
    const apiCorsResponseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'WordPressApiCorsPolicy', {
      responseHeadersPolicyName: `rae-portfolio-api-cors-policy-${envName}`,
      comment: 'CORS for the anonymous WordPress REST API at /?rest_route= (overrides the origin)',
      corsBehavior: {
        accessControlAllowCredentials: false,
        accessControlAllowHeaders: ['Content-Type'],
        accessControlAllowMethods: ['GET', 'HEAD', 'POST', 'OPTIONS'],
        accessControlAllowOrigins: corsAllowedOrigins,
        accessControlExposeHeaders: ['X-WP-Total', 'X-WP-TotalPages'],
        accessControlMaxAge: cdk.Duration.hours(24),
        originOverride: true,
      },
    });

    const wordpressApiBehavior: cloudfront.BehaviorOptions = {
      origin: wordpressOrigin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachePolicy: wordpressApiCachePolicy,
      responseHeadersPolicy: apiCorsResponseHeadersPolicy,
      // All methods: the reCAPTCHA verify call is a POST. Only GET/HEAD are cached.
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
      compress: true,
    };

    const wordpressDistribution = new cloudfront.Distribution(this, 'WordPressDistribution', {
      defaultBehavior: {
        origin: wordpressOrigin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED, // WordPress is dynamic content
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
        responseHeadersPolicy: corsResponseHeadersPolicy, // Apply CORS headers policy
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
        compress: true,
      },
      additionalBehaviors: {
        '/': wordpressApiBehavior,
        '/wp-includes/*': wordpressStaticBehavior,
        '/wp-admin/css/*': wordpressStaticBehavior,
        '/wp-admin/js/*': wordpressStaticBehavior,
        '/wp-admin/images/*': wordpressStaticBehavior,
        '/wp-content/*': wordpressStaticBehavior,
      },
      // A "not found" is kept for 10 s only, far shorter than the API's
      // 3 minutes, so an item that has just been published is not hidden by
      // an earlier 404. 10 s is also CloudFront's default; stating it here
      // keeps it from changing unnoticed. The response itself is untouched.
      // 5xx keeps the default (also 10 s), which shields a struggling origin.
      errorResponses: [{
        httpStatus: 404,
        ttl: cdk.Duration.seconds(10),
      }],
      domainNames: certificate ? [apiFqdn] : undefined,
      certificate,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100, // US, Canada, Europe
      enabled: true,
      comment: `WordPress CloudFront distribution for ${apiFqdn}`,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
    });


    // Lambdas are bundled from their TypeScript source by esbuild at synth
    // time (aws-lambda-nodejs). They only import @aws-sdk/*, which the Node
    // 22 runtime provides and NodejsFunction leaves external by default, so
    // nothing from a lambda's node_modules ever ships — there is no
    // install-time attack surface (supply_chain_hardening.md, Phase 3).
    // Previously Code.fromAsset zipped the directory as-is and relied on
    // compiled .js happening to exist on the deploying machine; with *.js
    // gitignored that broke on any fresh checkout ("Cannot find module
    // 'index'").
    const lambdaEntry = (name: string) => path.join(__dirname, '..', 'lambda', name, 'index.ts');
    const lambdaBundling: nodejs.BundlingOptions = {
      minify: true,
      sourceMap: true,
      target: 'node22',
    };

    // Lambda function for LightSail automation
    const lightsailAutomationFunction = new nodejs.NodejsFunction(this, 'LightsailAutomationFunction', {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: lambdaEntry('lightsail-automation'),
      handler: 'handler',
      bundling: lambdaBundling,
      timeout: cdk.Duration.minutes(15),
      environment: {
        NODE_OPTIONS: '--enable-source-maps',
      },
    });

    // IAM role for LightSail operations
    lightsailAutomationFunction.addToRolePolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: [
        'lightsail:AttachStaticIp',
        'lightsail:DetachStaticIp', 
        'lightsail:GetInstance',
        'lightsail:GetStaticIp',
        'lightsail:GetInstances',
        'lightsail:GetStaticIps',
      ],
      resources: ['*'], // LightSail doesn't support resource-level permissions
    }));

    // Custom resource to attach static IP automatically
    const staticIpAttachment = new cr.Provider(this, 'StaticIpAttachmentProvider', {
      onEventHandler: lightsailAutomationFunction,
      logRetention: 14, // Keep logs for 14 days
    });

    const staticIpAttachmentResource = new cdk.CustomResource(this, 'StaticIpAttachment', {
      serviceToken: staticIpAttachment.serviceToken,
      properties: {
        InstanceName: wordpressInstance.instanceName,
        StaticIpName: staticIp.staticIpName,
        // Not read by the handler — present so a *replaced* instance (new
        // ARN, same name) changes the properties and triggers an Update,
        // re-attaching the static IP. Names alone don't change on replace.
        InstanceArn: wordpressInstance.attrInstanceArn,
        Region: this.region,
      },
    });

    // Lambda function for WordPress configuration validation
    const wordpressConfigFunction = new nodejs.NodejsFunction(this, 'WordPressConfigFunction', {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: lambdaEntry('wordpress-config'),
      handler: 'handler',
      bundling: lambdaBundling,
      // onEvent is quick now (certificate check only; the health wait lives
      // in the provider's isComplete handler below).
      timeout: cdk.Duration.minutes(5),
      environment: {
        NODE_OPTIONS: '--enable-source-maps',
      },
    });

    // IAM permissions for WordPress configuration function
    wordpressConfigFunction.addToRolePolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: [
        'lightsail:GetInstance',
        'lightsail:GetInstances',
        'lightsail:GetCertificate',
        'lightsail:GetCertificates',
        'lightsail:AttachCertificateToInstance',
        'lightsail:DetachCertificateFromInstance',
      ],
      resources: ['*'],
    }));

    // isComplete probe: one cheap health check per invocation; the provider
    // polls it until WordPress answers. A fresh nano_3_0 needs 15+ minutes
    // of first-boot provisioning, which no single Lambda invocation
    // (15-minute hard cap) can outwait — found during the dev blueprint
    // migration, 2026-10-24.
    const wordpressIsCompleteFunction = new nodejs.NodejsFunction(this, 'WordPressConfigIsComplete', {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: path.join(__dirname, '..', 'lambda', 'wordpress-config', 'is-complete.ts'),
      handler: 'handler',
      bundling: lambdaBundling,
      timeout: cdk.Duration.minutes(1),
      environment: {
        NODE_OPTIONS: '--enable-source-maps',
      },
    });
    wordpressIsCompleteFunction.addToRolePolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['lightsail:GetInstance'],
      resources: ['*'],
    }));

    // Custom resource provider for WordPress configuration
    const wordpressConfigProvider = new cr.Provider(this, 'WordPressConfigProvider', {
      onEventHandler: wordpressConfigFunction,
      isCompleteHandler: wordpressIsCompleteFunction,
      queryInterval: cdk.Duration.seconds(30),
      totalTimeout: cdk.Duration.minutes(30),
      logRetention: 14,
    });

    // WordPress configuration custom resource (depends on static IP attachment)
    const wordpressConfigResource = new cdk.CustomResource(this, 'WordPressConfiguration', {
      serviceToken: wordpressConfigProvider.serviceToken,
      properties: {
        InstanceName: wordpressInstance.instanceName,
        // Same reason as StaticIpAttachment: re-validate after a replacement.
        InstanceArn: wordpressInstance.attrInstanceArn,
        StaticIpAddress: staticIp.attrIpAddress,
        Domain: domainName,
        Environment: envName,
        CloudFrontDomain: apiFqdn,
      },
    });

    // Ensure WordPress configuration happens after static IP attachment
    wordpressConfigResource.node.addDependency(staticIpAttachmentResource);

    // Route 53 Hosted Zone (only for production)
    let hostedZone: route53.IHostedZone | undefined;
    if (certificate) {
      console.log('Setting up custom domain with certificate',  certificate.certificateArn);
      hostedZone = route53.HostedZone.fromLookup(this, 'HostedZone', {
        domainName: domainName,
      });

      // Frontend records. For prod these are the apex + www — held back
      // during cutover via `manageApexDns` (see the prop's comment); dev's
      // `dev.` record is always managed here.
      if (envName !== 'prod' || manageApexDns) {
        new route53.ARecord(this, 'FrontendAliasRecord', {
          zone: hostedZone,
          recordName: frontendFqdn,
          target: route53.RecordTarget.fromAlias(
            new targets.CloudFrontTarget(frontendDistribution)
          ),
        });

        if (envName === 'prod') {
          // CNAME for www subdomain
          new route53.CnameRecord(this, 'WwwRecord', {
            zone: hostedZone,
            recordName: `www.${frontendFqdn}`,
            domainName: frontendDistribution.distributionDomainName,
          });
        }
      }

      // A Record for API subdomain pointing to WordPress CloudFront
      new route53.ARecord(this, 'ApiAliasRecord', {
        zone: hostedZone,
        recordName: apiFqdn,
        target: route53.RecordTarget.fromAlias(
          new targets.CloudFrontTarget(wordpressDistribution)
        ),
      });
    }

    // ---------- Media library: S3 + CloudFront + IAM uploader ----------
    //
    // Offloads WordPress media uploads to S3 served through a dedicated
    // CloudFront distribution at `media-${envName}.rae-dev.com` (or
    // `media.rae-dev.com` for prod). The WP Offload Media plugin writes to
    // the bucket via the dedicated IAM user; CloudFront serves via OAC so the
    // bucket stays private.
    const mediaFqdn = envName === 'prod' ? `media.${domainName}` : `media-${envName}.${domainName}`;

    const mediaBucket = new s3.Bucket(this, 'MediaBucket', {
      bucketName: `rae-portfolio-media-${envName}-${cdk.Aws.ACCOUNT_ID}`,
      publicReadAccess: false,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: envName === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: envName !== 'prod',
    });

    const mediaDistribution = new cloudfront.Distribution(this, 'MediaDistribution', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(mediaBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.CORS_ALLOW_ALL_ORIGINS,
        compress: true,
      },
      domainNames: certificate ? [mediaFqdn] : undefined,
      certificate: certificate ?? undefined,
      comment: `Media library CDN for ${mediaFqdn}`,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    });

    if (certificate && hostedZone) {
      new route53.ARecord(this, 'MediaAliasRecord', {
        zone: hostedZone,
        recordName: mediaFqdn,
        target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(mediaDistribution)),
      });
    }

    // IAM user for the WP Offload Media plugin. Scoped to object read/write/delete
    // on this bucket only. Access key must be created out-of-band after deploy with:
    //   aws iam create-access-key --user-name rae-portfolio-media-uploader-${envName}
    const mediaUploaderUser = new iam.User(this, 'MediaUploaderUser', {
      userName: `rae-portfolio-media-uploader-${envName}`,
    });

    mediaUploaderUser.addToPolicy(new iam.PolicyStatement({
      // No s3:PutObjectAcl: the bucket has ACLs disabled (BucketOwnerEnforced),
      // so an ACL call could only ever fail. See the note below on how the
      // plugin avoids sending ACLs.
      actions: ['s3:PutObject', 's3:GetObject', 's3:DeleteObject'],
      resources: [mediaBucket.arnForObjects('*')],
    }));

    // The bucket has ACLs disabled (BucketOwnerEnforced) and public access
    // blocked. WP Offload Media decides whether to send an ACL with each
    // upload by reading those two bucket settings; without permission to
    // read them it assumes ACLs are allowed, sends `public-read`, and every
    // upload fails with AccessControlListNotSupported.
    mediaUploaderUser.addToPolicy(new iam.PolicyStatement({
      actions: [
        's3:ListBucket',
        's3:GetBucketLocation',
        's3:GetBucketPublicAccessBlock',
        's3:GetBucketOwnershipControls',
      ],
      resources: [mediaBucket.bucketArn],
    }));

    // IAM user for the theme's purge on save (RAE_Cache_Purge): it may only
    // invalidate this environment's WordPress distribution. Like the media
    // uploader, its access key is created out-of-band after deploy:
    //   aws iam create-access-key --user-name rae-portfolio-cache-purger-${envName}
    const cachePurgerUser = new iam.User(this, 'CachePurgerUser', {
      userName: `rae-portfolio-cache-purger-${envName}`,
    });
    cachePurgerUser.addToPolicy(new iam.PolicyStatement({
      actions: ['cloudfront:CreateInvalidation'],
      resources: [
        `arn:aws:cloudfront::${this.account}:distribution/${wordpressDistribution.distributionId}`,
      ],
    }));

    // GitHub Actions OIDC trust + per-environment deploy role.
    //
    // Trust is scoped to a specific GitHub Environment (`environment:<envName>`)
    // rather than a branch ref so the deployment guardrails live in one place
    // (the GitHub Environment can require reviewers, restrict secrets, etc.).
    //
    // The OIDC provider is an account-level singleton — only the dev stack
    // creates it; prod (when added) imports the existing ARN.
    const githubOidcProvider = envName === 'dev'
      ? new iam.OpenIdConnectProvider(this, 'GithubOidcProvider', {
          url: 'https://token.actions.githubusercontent.com',
          clientIds: ['sts.amazonaws.com'],
        })
      : iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(
          this,
          'GithubOidcProvider',
          `arn:aws:iam::${this.account}:oidc-provider/token.actions.githubusercontent.com`,
        );

    // Role names are account-global and this account hosts other projects:
    // `github-deploy-prod` already belongs to rae004/ai-security-digest. New
    // roles are therefore project-prefixed. Dev keeps its original unprefixed
    // name because it's live and referenced by the `dev` GitHub Environment
    // secret — renaming it replaces the role (new ARN) and would break dev
    // deploys until that secret is updated. Align it in a deliberate step.
    const githubDeployRoleName =
      envName === 'dev' ? 'github-deploy-dev' : `rae-portfolio-github-deploy-${envName}`;

    const githubDeployRole = new iam.Role(this, 'GithubDeployRole', {
      roleName: githubDeployRoleName,
      description: `Assumed by GitHub Actions to deploy the frontend SPA to ${envName}`,
      assumedBy: new iam.FederatedPrincipal(
        githubOidcProvider.openIdConnectProviderArn,
        {
          StringEquals: {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub': `repo:rae004/rae-dev-portfolio-2026:environment:${envName}`,
          },
        },
        'sts:AssumeRoleWithWebIdentity',
      ),
      maxSessionDuration: cdk.Duration.hours(1),
    });

    websiteBucket.grantReadWrite(githubDeployRole);

    githubDeployRole.addToPolicy(new iam.PolicyStatement({
      actions: ['cloudfront:CreateInvalidation'],
      resources: [
        `arn:aws:cloudfront::${this.account}:distribution/${frontendDistribution.distributionId}`,
      ],
    }));

    // Read-only role for `cdk diff` on pull requests (.github/workflows/
    // infra-diff.yml). Like the OIDC provider it exists once per account, so
    // only the dev stack creates it; it reads BOTH stacks' templates.
    //
    // A PR job runs the PR's own workflow file and code, so this role must be
    // harmless even if the PR is hostile. It therefore gets exactly
    // `cloudformation:GetTemplate`, which returns the deployed template and
    // nothing resolved. It must NOT get `DescribeStacks`: for a stack with an
    // `AWS::SSM::Parameter::Value<String>` parameter (the origin-verify
    // secret) DescribeStacks returns the resolved value, and the workflow
    // logs and summaries of this public repository are public.
    //
    // Trust is the `infra-diff` GitHub Environment, which holds no secrets.
    if (envName === 'dev') {
      const githubInfraDiffRole = new iam.Role(this, 'GithubInfraDiffRole', {
        roleName: 'rae-portfolio-github-infra-diff',
        description: 'Assumed by GitHub Actions pull request jobs to read the deployed templates for cdk diff',
        assumedBy: new iam.FederatedPrincipal(
          githubOidcProvider.openIdConnectProviderArn,
          {
            StringEquals: {
              'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
              'token.actions.githubusercontent.com:sub': 'repo:rae004/rae-dev-portfolio-2026:environment:infra-diff',
            },
          },
          'sts:AssumeRoleWithWebIdentity',
        ),
        maxSessionDuration: cdk.Duration.hours(1),
      });
      githubInfraDiffRole.addToPolicy(new iam.PolicyStatement({
        actions: ['cloudformation:GetTemplate'],
        resources: [this.stackName, PROD_STACK_NAME].map(
          name => `arn:aws:cloudformation:${this.region}:${this.account}:stack/${name}/*`,
        ),
      }));

      new cdk.CfnOutput(this, 'GithubInfraDiffRoleArn', {
        value: githubInfraDiffRole.roleArn,
        description: 'IAM role ARN for the pull request cdk diff job (GitHub Environment infra-diff, variable AWS_DIFF_ROLE_ARN)',
      });

      // Roles for `cdk deploy` from main (.github/workflows/infra-deploy.yml),
      // one per target stack. Like the role above they exist once per
      // account, so the dev stack creates both.
      //
      // Each may assume the CDK bootstrap deploy and file-publishing roles
      // (which is how `cdk deploy` works) and inspect and execute change sets
      // on its own stack. The bootstrap deploy role can deploy any stack in
      // the account, so these roles are powerful: what protects them is the
      // trust. `infra-dev` and `infra-prod` are GitHub Environments limited
      // to the main branch, so a pull request cannot use them, and
      // `infra-prod` has a required reviewer.
      const bootstrapRoleArns = ['deploy', 'file-publishing'].map(
        kind => `arn:aws:iam::${this.account}:role/cdk-hnb659fds-${kind}-role-${this.account}-${this.region}`,
      );
      const infraDeployTargets: Array<[string, string, string]> = [
        ['dev', 'Dev', this.stackName],
        ['prod', 'Prod', PROD_STACK_NAME],
      ];
      for (const [target, idPart, targetStackName] of infraDeployTargets) {
        const infraDeployRole = new iam.Role(this, `GithubInfraDeploy${idPart}Role`, {
          roleName: `rae-portfolio-github-infra-deploy-${target}`,
          description: `Assumed by GitHub Actions on main to run cdk deploy for ${targetStackName}`,
          assumedBy: new iam.FederatedPrincipal(
            githubOidcProvider.openIdConnectProviderArn,
            {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub': `repo:rae004/rae-dev-portfolio-2026:environment:infra-${target}`,
              },
            },
            'sts:AssumeRoleWithWebIdentity',
          ),
          maxSessionDuration: cdk.Duration.hours(2),
        });
        infraDeployRole.addToPolicy(new iam.PolicyStatement({
          actions: ['sts:AssumeRole'],
          resources: bootstrapRoleArns,
        }));
        infraDeployRole.addToPolicy(new iam.PolicyStatement({
          actions: [
            'cloudformation:DescribeChangeSet',
            'cloudformation:ExecuteChangeSet',
            'cloudformation:DeleteChangeSet',
            'cloudformation:DescribeStacks',
            'cloudformation:DescribeStackEvents',
          ],
          resources: [
            `arn:aws:cloudformation:${this.region}:${this.account}:stack/${targetStackName}/*`,
          ],
        }));

        new cdk.CfnOutput(this, `GithubInfraDeploy${idPart}RoleArn`, {
          value: infraDeployRole.roleArn,
          description: `IAM role ARN for cdk deploy of ${targetStackName} from CI (GitHub Environment infra-${target}, variable AWS_INFRA_DEPLOY_ROLE_ARN)`,
        });
      }
    }

    // ---------- WordPress theme deploys (SSM Run Command) ----------
    //
    // CI packages the theme, uploads the tarball here, then asks Systems
    // Manager to run one fixed document on the WordPress instance. The
    // instance pulls the tarball and installs it with the deploy script
    // (wordpress/scripts/deploy-theme.sh), which rolls back if the site stops
    // answering. No SSH key or long-lived AWS key is involved.
    //
    // Lightsail instances are not EC2, so each one is registered with Systems
    // Manager through a hybrid activation created out-of-band (the activation
    // code is a secret and must not land in a template). The activation names
    // the instance role below and tags the managed node Project/Environment;
    // see documentation/AWS_DEPLOYMENT_GUIDE.md -> "WordPress Theme Deploys".
    const themeArtifactPrefix = 'theme/';

    const themeArtifactsBucket = new s3.Bucket(this, 'ThemeArtifactsBucket', {
      bucketName: `rae-portfolio-theme-artifacts-${envName}-${cdk.Aws.ACCOUNT_ID}`,
      publicReadAccess: false,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // Builds are reproducible from git, so old tarballs are disposable.
      lifecycleRules: [{ expiration: cdk.Duration.days(30) }],
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // Role the registered instance assumes through its SSM agent. It can talk
    // to Systems Manager, read theme tarballs for this environment, and read
    // this environment's origin-verify secret (the instance configuration
    // script fetches it itself so it never travels as a command parameter).
    // Nothing else.
    const themeDeployInstanceRole = new iam.Role(this, 'WordPressSsmInstanceRole', {
      roleName: `rae-portfolio-wp-ssm-${envName}`,
      description: `Assumed by the ${envName} WordPress instance's SSM agent (hybrid activation)`,
      assumedBy: new iam.ServicePrincipal('ssm.amazonaws.com', {
        conditions: { StringEquals: { 'aws:SourceAccount': this.account } },
      }),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore'),
      ],
    });
    themeDeployInstanceRole.addToPolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'],
      resources: [themeArtifactsBucket.arnForObjects(`${themeArtifactPrefix}*`)],
    }));

    themeDeployInstanceRole.addToPolicy(new iam.PolicyStatement({
      sid: 'ReadOwnOriginVerifySecret',
      actions: ['ssm:GetParameter'],
      resources: [
        `arn:aws:ssm:${this.region}:${this.account}:parameter${originVerifyParameterName(envName)}`,
      ],
    }));

    // The deploy script is embedded in the document rather than shipped in
    // the tarball: the tarball can come from a pull request, and nothing a
    // PR controls should run as root on the instance. Changing the script
    // therefore takes a `cdk deploy`. Every parameter has a strict pattern
    // because SSM substitutes them into the shell text.
    const deployThemeScript = fs.readFileSync(
      path.join(__dirname, '..', '..', 'wordpress', 'scripts', 'deploy-theme.sh'),
      'utf8',
    );
    const scriptHeredocMarker = 'RAE_DEPLOY_THEME_SCRIPT_EOF';
    if (deployThemeScript.includes(scriptHeredocMarker) || deployThemeScript.includes('{{')) {
      throw new Error('deploy-theme.sh must not contain the heredoc marker or "{{" (SSM parameter syntax)');
    }

    const themeDeployDocument = new ssm.CfnDocument(this, 'ThemeDeployDocument', {
      name: `rae-portfolio-deploy-theme-${envName}`,
      documentType: 'Command',
      documentFormat: 'JSON',
      // Keep the name stable across script changes: publish a new default
      // version instead of replacing the document.
      updateMethod: 'NewVersion',
      targetType: '/AWS::SSM::ManagedInstance',
      content: {
        schemaVersion: '2.2',
        description: `Install a build of the rae-portfolio theme on the ${envName} WordPress instance, rolling back if the site stops answering.`,
        parameters: {
          ArtifactKey: {
            type: 'String',
            description: 'S3 key of the theme tarball in the theme artifacts bucket.',
            allowedPattern: '^theme/[A-Za-z0-9._+-]{1,120}\\.tar\\.gz$',
          },
          Sha256: {
            type: 'String',
            description: 'SHA-256 of the tarball.',
            allowedPattern: '^[0-9a-f]{64}$',
          },
          Version: {
            type: 'String',
            description: 'Version being deployed, e.g. v1.10.0 or 1.10.0-rc.42.abc1234.',
            allowedPattern: '^[A-Za-z0-9._+-]{1,80}$',
          },
          BuildId: {
            type: 'String',
            description: 'Identity of the theme source (its git tree hash). A build that is already live is skipped.',
            default: 'none',
            allowedPattern: '^[A-Za-z0-9._-]{1,80}$',
          },
          Force: {
            type: 'String',
            description: 'Deploy even if the same build is already live.',
            default: 'false',
            allowedValues: ['true', 'false'],
          },
        },
        mainSteps: [
          {
            action: 'aws:runShellScript',
            name: 'deployTheme',
            inputs: {
              timeoutSeconds: '300',
              runCommand: [
                'set -eu',
                'WORK="$(mktemp -d)"',
                'trap \'rm -rf "$WORK"\' EXIT',
                `cat > "$WORK/deploy-theme.sh" <<'${scriptHeredocMarker}'`,
                ...deployThemeScript.replace(/\n$/, '').split('\n'),
                scriptHeredocMarker,
                `aws s3 cp "s3://${themeArtifactsBucket.bucketName}/{{ ArtifactKey }}" "$WORK/theme.tar.gz" --only-show-errors --region ${this.region}`,
                'FORCE_FLAG=""',
                'if [ "{{ Force }}" = "true" ]; then FORCE_FLAG="--force"; fi',
                'bash "$WORK/deploy-theme.sh" --tarball "$WORK/theme.tar.gz" --sha256 "{{ Sha256 }}" --version "{{ Version }}" --build-id "{{ BuildId }}" $FORCE_FLAG',
              ],
            },
          },
        ],
      },
    });

    // ---------- Nightly database backup (prod only) ----------
    //
    // State Manager runs wordpress/scripts/backup-db.sh on the prod instance
    // every night. It exports the database (wp db export) and the plugin list
    // to a private bucket. wp-config.php is deliberately NOT copied: it holds
    // the credentials, and each secret in it can be recreated. The instance
    // role may only write here, so a compromised instance cannot read or
    // delete earlier backups. Restore steps: documentation/AWS_DEPLOYMENT_GUIDE.md
    // -> "Backup and restore".
    if (envName === 'prod') {
      const backupBucket = new s3.Bucket(this, 'BackupBucket', {
        bucketName: `rae-portfolio-backups-${envName}-${cdk.Aws.ACCOUNT_ID}`,
        publicReadAccess: false,
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        encryption: s3.BucketEncryption.S3_MANAGED,
        enforceSSL: true,
        versioned: true,
        // The dump holds password hashes and settings, so it does not live
        // forever: current objects expire after 30 days and replaced or
        // deleted versions go 7 days after that.
        lifecycleRules: [{
          expiration: cdk.Duration.days(30),
          noncurrentVersionExpiration: cdk.Duration.days(7),
        }],
        removalPolicy: cdk.RemovalPolicy.RETAIN,
      });

      themeDeployInstanceRole.addToPolicy(new iam.PolicyStatement({
        sid: 'WriteDatabaseBackups',
        actions: ['s3:PutObject', 's3:AbortMultipartUpload'],
        resources: [backupBucket.arnForObjects('db/*'), backupBucket.arnForObjects('plugins/*')],
      }));

      const backupScript = fs.readFileSync(
        path.join(__dirname, '..', '..', 'wordpress', 'scripts', 'backup-db.sh'),
        'utf8',
      );
      const backupHeredocMarker = 'RAE_BACKUP_DB_SCRIPT_EOF';
      if (backupScript.includes(backupHeredocMarker) || backupScript.includes('{{')) {
        throw new Error('backup-db.sh must not contain the heredoc marker or "{{" (SSM parameter syntax)');
      }

      const backupDocument = new ssm.CfnDocument(this, 'BackupDocument', {
        name: `rae-portfolio-backup-db-${envName}`,
        documentType: 'Command',
        documentFormat: 'JSON',
        updateMethod: 'NewVersion',
        targetType: '/AWS::SSM::ManagedInstance',
        content: {
          schemaVersion: '2.2',
          description: `Export the ${envName} WordPress database and plugin list to the private backup bucket.`,
          mainSteps: [
            {
              action: 'aws:runShellScript',
              name: 'backupDatabase',
              inputs: {
                timeoutSeconds: '600',
                runCommand: [
                  'set -eu',
                  'WORK="$(mktemp -d)"',
                  'trap \'rm -rf "$WORK"\' EXIT',
                  `cat > "$WORK/backup-db.sh" <<'${backupHeredocMarker}'`,
                  ...backupScript.replace(/\n$/, '').split('\n'),
                  backupHeredocMarker,
                  `bash "$WORK/backup-db.sh" --bucket "${backupBucket.bucketName}" --region ${this.region}`,
                ],
              },
            },
          ],
        },
      });

      // 07:00 UTC is the middle of the night in the US. Runs on instances
      // tagged for this environment by register-ssm.sh.
      const backupAssociation = new ssm.CfnAssociation(this, 'BackupAssociation', {
        associationName: `rae-portfolio-backup-db-${envName}`,
        name: backupDocument.ref,
        scheduleExpression: 'cron(0 7 * * ? *)',
        targets: [
          { key: 'tag:Project', values: ['RaePortfolio'] },
          { key: 'tag:Environment', values: [envName] },
        ],
      });
      backupAssociation.addDependency(backupDocument);

      new cdk.CfnOutput(this, 'BackupBucketName', {
        value: backupBucket.bucketName,
        description: 'Private bucket holding the nightly database exports',
      });
    }

    // What the GitHub deploy role may do for a theme deploy: upload tarballs,
    // run this one document on instances tagged for this environment, and
    // read the result.
    githubDeployRole.addToPolicy(new iam.PolicyStatement({
      sid: 'UploadThemeArtifacts',
      actions: ['s3:PutObject'],
      resources: [themeArtifactsBucket.arnForObjects(`${themeArtifactPrefix}*`)],
    }));
    githubDeployRole.addToPolicy(new iam.PolicyStatement({
      sid: 'RunThemeDeployDocument',
      actions: ['ssm:SendCommand'],
      resources: [
        `arn:aws:ssm:${this.region}:${this.account}:document/${themeDeployDocument.name}`,
      ],
    }));
    githubDeployRole.addToPolicy(new iam.PolicyStatement({
      sid: 'OnThisEnvironmentsInstances',
      actions: ['ssm:SendCommand'],
      resources: [`arn:aws:ssm:${this.region}:${this.account}:managed-instance/*`],
      conditions: {
        StringEquals: {
          'ssm:resourceTag/Project': 'RaePortfolio',
          'ssm:resourceTag/Environment': envName,
        },
      },
    }));
    githubDeployRole.addToPolicy(new iam.PolicyStatement({
      sid: 'ReadThemeDeployResult',
      // These read APIs do not support resource-level permissions.
      actions: ['ssm:GetCommandInvocation', 'ssm:ListCommandInvocations'],
      resources: ['*'],
    }));

    // ---------- Server settings (SSM Run Command) ----------
    //
    // Same pattern for wordpress/scripts/configure-instance-remote.sh (Apache
    // and OS settings, the origin lock, hardening). The script is embedded in
    // the document, so a change to it takes a `cdk deploy` to publish. CI
    // passes the SHA-256 of the script at the git ref it wants applied; the
    // document refuses to run if it holds a different version, so a run can
    // never silently apply an older script than the one asked for. A run on
    // an instance that already records this script's SHA does nothing.
    const configureInstanceScript = fs.readFileSync(
      path.join(__dirname, '..', '..', 'wordpress', 'scripts', 'configure-instance-remote.sh'),
      'utf8',
    );
    const configureHeredocMarker = 'RAE_CONFIGURE_INSTANCE_SCRIPT_EOF';
    if (configureInstanceScript.includes(configureHeredocMarker) || configureInstanceScript.includes('{{')) {
      throw new Error('configure-instance-remote.sh must not contain the heredoc marker or "{{" (SSM parameter syntax)');
    }
    // The document rebuilds the file from its lines plus one final newline,
    // so the file must end with exactly that for the hash below to hold.
    const configureInstanceLines = configureInstanceScript.replace(/\n$/, '').split('\n');
    if (`${configureInstanceLines.join('\n')}\n` !== configureInstanceScript) {
      throw new Error('configure-instance-remote.sh must end with exactly one newline and use LF line endings');
    }
    // SHA-256 of the exact bytes the document writes out and the workflow
    // computes with sha256sum.
    const configureInstanceSha256 = crypto
      .createHash('sha256')
      .update(configureInstanceScript, 'utf8')
      .digest('hex');
    const instanceConfigStateFile = '/var/lib/rae-portfolio/instance-config';

    const instanceConfigDocument = new ssm.CfnDocument(this, 'InstanceConfigDocument', {
      name: `rae-portfolio-configure-instance-${envName}`,
      documentType: 'Command',
      documentFormat: 'JSON',
      updateMethod: 'NewVersion',
      targetType: '/AWS::SSM::ManagedInstance',
      content: {
        schemaVersion: '2.2',
        description: `Apply the Apache and OS settings of configure-instance-remote.sh to the ${envName} WordPress instance. Does nothing if this script version is already applied.`,
        parameters: {
          ExpectedSha256: {
            type: 'String',
            description: 'SHA-256 of configure-instance-remote.sh at the git ref being applied. The run fails if this document holds a different version.',
            allowedPattern: '^[0-9a-f]{64}$',
          },
          Commit: {
            type: 'String',
            description: 'Git commit the script comes from, recorded on the instance.',
            default: '0000000',
            allowedPattern: '^[0-9a-f]{7,40}$',
          },
          Force: {
            type: 'String',
            description: 'Apply even if this script version is already recorded on the instance.',
            default: 'false',
            allowedValues: ['true', 'false'],
          },
        },
        mainSteps: [
          {
            action: 'aws:runShellScript',
            name: 'configureInstance',
            inputs: {
              timeoutSeconds: '900',
              runCommand: [
                'set -eu',
                `EMBEDDED_SHA256="${configureInstanceSha256}"`,
                `STATE_FILE="${instanceConfigStateFile}"`,
                'WORK="$(mktemp -d)"',
                'trap \'rm -rf "$WORK"\' EXIT',
                `cat > "$WORK/configure-instance-remote.sh" <<'${configureHeredocMarker}'`,
                ...configureInstanceLines,
                configureHeredocMarker,
                'if [ "{{ ExpectedSha256 }}" != "$EMBEDDED_SHA256" ]; then',
                '  echo "This document holds configure-instance-remote.sh $EMBEDDED_SHA256, but the requested ref has {{ ExpectedSha256 }}."',
                '  echo "The document is updated by cdk deploy; deploy the stack, then run this again."',
                '  exit 3',
                'fi',
                'WRITTEN_SHA256="$(sha256sum "$WORK/configure-instance-remote.sh" | cut -d " " -f 1)"',
                'if [ "$WRITTEN_SHA256" != "$EMBEDDED_SHA256" ]; then',
                '  echo "The script written on the instance has SHA-256 $WRITTEN_SHA256, not the $EMBEDDED_SHA256 this document was built with. Not running it."',
                '  exit 4',
                'fi',
                'if [ "{{ Force }}" != "true" ] && [ -f "$STATE_FILE" ] && grep -qx "sha256=$EMBEDDED_SHA256" "$STATE_FILE"; then',
                '  echo "configure-instance-remote.sh $EMBEDDED_SHA256 is already applied ($(grep -x \'commit=.*\' "$STATE_FILE" || true), $(grep -x \'applied_at=.*\' "$STATE_FILE" || true)); nothing to do."',
                '  exit 0',
                'fi',
                `RAE_ENV="${envName}" RAE_CONFIG_SHA256="$EMBEDDED_SHA256" RAE_CONFIG_COMMIT="{{ Commit }}" AWS_REGION="${this.region}" bash "$WORK/configure-instance-remote.sh"`,
              ],
            },
          },
        ],
      },
    });

    githubDeployRole.addToPolicy(new iam.PolicyStatement({
      sid: 'RunInstanceConfigDocument',
      actions: ['ssm:SendCommand'],
      resources: [
        `arn:aws:ssm:${this.region}:${this.account}:document/${instanceConfigDocument.name}`,
      ],
    }));

    // ---------- Contact form: SSM param + Lambda + HTTP API ----------

    // The reCAPTCHA secret + threshold live in WordPress admin (single source
    // of truth). Lambda delegates verification to WP's /wp/v2/recaptcha/verify
    // endpoint, so no SSM secret is needed here.
    const recipientsParam = new ssm.StringListParameter(this, 'ContactRecipients', {
      parameterName: `/rae-portfolio/${envName}/contact/recipients`,
      description: 'Comma-separated recipient emails for the contact form. Edit in SSM console to add/remove addresses.',
      stringListValue: ['rae004dev@gmail.com'],
    });

    const contactFormFunction = new nodejs.NodejsFunction(this, 'ContactFormFunction', {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: lambdaEntry('contact-form'),
      handler: 'handler',
      bundling: lambdaBundling,
      timeout: cdk.Duration.seconds(15),
      memorySize: 256,
      // Cap blast radius if reCAPTCHA is somehow bypassed: at most 5
      // concurrent invocations. Excess requests get 429 from Lambda.
      reservedConcurrentExecutions: 5,
      environment: {
        NODE_OPTIONS: '--enable-source-maps',
        FROM_ADDRESS: `no-reply@${domainName}`,
        RECIPIENTS_PARAM: recipientsParam.parameterName,
        WP_API_BASE: `https://${apiFqdn}`,
      },
    });

    recipientsParam.grantRead(contactFormFunction);

    // SES send permissions. In SES sandbox mode, IAM is checked on BOTH the
    // sender identity AND each recipient identity (Gmail address etc.), so we
    // scope to `identity/*` within this account. Out of sandbox, only the
    // sender identity matters and this can be tightened to the domain ARN.
    contactFormFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ['ses:SendEmail', 'ses:SendRawEmail'],
      resources: [`arn:aws:ses:${this.region}:${this.account}:identity/*`],
    }));

    const contactApi = new apigwv2.HttpApi(this, 'ContactHttpApi', {
      apiName: `rae-portfolio-contact-${envName}`,
      description: `Contact form API for the ${envName} portfolio`,
      corsPreflight: {
        allowOrigins: [
          `https://${frontendFqdn}`,
          'http://localhost:5173',
          'http://localhost:5174',
        ],
        allowMethods: [apigwv2.CorsHttpMethod.POST, apigwv2.CorsHttpMethod.OPTIONS],
        allowHeaders: ['Content-Type'],
        maxAge: cdk.Duration.minutes(10),
      },
      // Replace auto-default stage with one that has explicit throttling.
      createDefaultStage: false,
    });

    contactApi.addRoutes({
      path: '/contact',
      methods: [apigwv2.HttpMethod.POST],
      integration: new apigwv2int.HttpLambdaIntegration('ContactIntegration', contactFormFunction),
    });

    // Stage-level throttling. Nobody legitimately submits faster than this.
    new apigwv2.HttpStage(this, 'ContactHttpDefaultStage', {
      httpApi: contactApi,
      stageName: '$default',
      autoDeploy: true,
      throttle: {
        rateLimit: 5,
        burstLimit: 10,
      },
    });

    // Outputs
    new cdk.CfnOutput(this, 'ContactApiUrl', {
      value: `${contactApi.apiEndpoint}/contact`,
      description: 'POST endpoint for the contact form Lambda',
    });

    new cdk.CfnOutput(this, 'MediaBucketName', {
      value: mediaBucket.bucketName,
      description: 'S3 bucket for WordPress media uploads (WP Offload Media plugin target)',
    });

    new cdk.CfnOutput(this, 'MediaCloudFrontDomain', {
      value: mediaDistribution.distributionDomainName,
      description: 'CloudFront distribution domain for media (use as fallback CDN URL if custom domain not yet propagated)',
    });

    new cdk.CfnOutput(this, 'MediaUrl', {
      value: certificate ? `https://${mediaFqdn}` : `https://${mediaDistribution.distributionDomainName}`,
      description: 'Public-facing URL for media — paste as Custom CDN URL in WP Offload Media plugin',
    });

    new cdk.CfnOutput(this, 'MediaUploaderUserName', {
      value: mediaUploaderUser.userName,
      description: 'IAM user for the WP Offload Media plugin. Create an access key after deploy with: aws iam create-access-key --user-name <this value>',
    });

    new cdk.CfnOutput(this, 'ThemeArtifactsBucketName', {
      value: themeArtifactsBucket.bucketName,
      description: 'S3 bucket for theme tarballs — set as THEME_ARTIFACTS_BUCKET on the GitHub Environment',
    });

    new cdk.CfnOutput(this, 'ThemeDeployDocumentName', {
      value: themeDeployDocument.name!,
      description: 'SSM document that installs a theme build — set as THEME_DEPLOY_DOCUMENT on the GitHub Environment',
    });

    new cdk.CfnOutput(this, 'InstanceConfigDocumentName', {
      value: instanceConfigDocument.name!,
      description: 'SSM document that applies the server settings — set as INSTANCE_CONFIG_DOCUMENT on the GitHub Environment',
    });

    new cdk.CfnOutput(this, 'WordPressSsmInstanceRoleName', {
      value: themeDeployInstanceRole.roleName,
      description: 'IAM role for the instance SSM hybrid activation: aws ssm create-activation --iam-role <this value>',
    });

    new cdk.CfnOutput(this, 'WebsiteBucketName', {
      value: websiteBucket.bucketName,
      description: 'S3 bucket name for website hosting',
    });

    new cdk.CfnOutput(this, 'GithubDeployRoleArn', {
      value: githubDeployRole.roleArn,
      description: 'IAM role ARN for GitHub Actions to deploy the frontend SPA',
    });

    new cdk.CfnOutput(this, 'FrontendDistributionId', {
      value: frontendDistribution.distributionId,
      description: 'Frontend CloudFront distribution ID',
    });

    new cdk.CfnOutput(this, 'FrontendDistributionDomainName', {
      value: frontendDistribution.distributionDomainName,
      description: 'Frontend CloudFront distribution domain name',
    });

    new cdk.CfnOutput(this, 'WordPressDistributionId', {
      value: wordpressDistribution.distributionId,
      description: 'WordPress CloudFront distribution ID',
    });

    new cdk.CfnOutput(this, 'WordPressDistributionDomainName', {
      value: wordpressDistribution.distributionDomainName,
      description: 'WordPress CloudFront distribution domain name',
    });

    new cdk.CfnOutput(this, 'WordPressPublicIP', {
      value: staticIp.attrIpAddress,
      description: 'WordPress LightSail public IP address',
    });

    new cdk.CfnOutput(this, 'WordPressInstanceName', {
      value: wordpressInstance.instanceName,
      description: 'WordPress LightSail instance name',
    });

    new cdk.CfnOutput(this, 'WordPressHealthCheckURL', {
      value: `http://${staticIp.attrIpAddress}/health-check.php`,
      description: 'WordPress health check endpoint',
    });

    new cdk.CfnOutput(this, 'WordPressAdminURL', {
      value: `http://${staticIp.attrIpAddress}/wp-admin/`,
      description: 'WordPress admin dashboard',
    });

    if (certificate) {
      new cdk.CfnOutput(this, 'WebsiteURL', {
        value: `https://${frontendFqdn}`,
        description: 'Website URL',
      });

      new cdk.CfnOutput(this, 'WordPressAPIURL', {
        value: `https://${apiFqdn}`,
        description: 'WordPress API URL',
      });
    }
  }
}