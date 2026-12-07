# AWS WordPress CMS Deployment Guide
**Complete CloudFront + ACM SSL Certificate + Route 53 Setup**

## Table of Contents
1. [Overview](#overview)
2. [Prerequisites](#prerequisites)
3. [Architecture](#architecture)
4. [Deployment Steps](#deployment-steps)
5. [Post-Deployment Configuration](#post-deployment-configuration)
6. [Troubleshooting](#troubleshooting)
7. [Manual Steps Documentation](#manual-steps-documentation)
8. [Maintenance](#maintenance)

---

## Overview

This guide documents the complete deployment process for a WordPress CMS with:
- **LightSail WordPress Instance** (HTTP backend)
- **CloudFront Distribution** (HTTPS termination)
- **ACM SSL Certificate** (Wildcard certificate)
- **Route 53 DNS** (Custom domain routing)
- **Static IP Attachment** (Automated via Lambda)

**Key Achievement**: Eliminates mixed content warnings by serving all WordPress assets over HTTPS while maintaining cost-effective LightSail hosting.

---

## Prerequisites

### AWS Account Setup
```bash
# Log in with AWS SSO. Commands below use the default profile.
aws sso login

# Required permissions:
# - CloudFormation (full)
# - LightSail (full)
# - CloudFront (full)
# - Route 53 (full)
# - ACM (read)
# - Lambda (create/execute)
# - IAM (limited role creation)
```

### Domain & Certificate Requirements
- **Domain**: Registered and managed in Route 53
- **ACM Certificate**: Wildcard certificate (e.g., `*.rae-dev.com`) in `us-east-1`
- **Certificate ARN**: Store in environment variables

### Local Development Environment
```bash
# Node.js (v18.16.0+ or v22+) and PNPM (via Corepack)
# AWS CDK v2 is a dev dependency of infrastructure/, so no global install
(cd infrastructure && pnpm install)

# Verify CDK installation
(cd infrastructure && pnpm cdk --version)
```

---

## Architecture

### Infrastructure Components

```
┌─────────────────┐    HTTPS     ┌──────────────────┐    HTTP     ┌─────────────────┐
│   User Browser  │ ────────────→ │   CloudFront     │ ──────────→ │   LightSail     │
│                 │              │   Distribution   │             │   WordPress     │
└─────────────────┘              └──────────────────┘             └─────────────────┘
                                          │                                │
                                          │                                │
                                   ┌──────▼──────┐                ┌───────▼────────┐
                                   │     ACM     │                │  Static IP     │
                                   │ Certificate │                │  44.216.72.226 │
                                   └─────────────┘                └────────────────┘
                                          │                                │
                                   ┌──────▼──────┐                ┌───────▼────────┐
                                   │   Route 53  │                │    Lambda      │
                                   │     DNS     │                │  Automation    │
                                   └─────────────┘                └────────────────┘
```

### URL Mapping
- **Frontend**: `https://dev.rae-dev.com` → S3 + CloudFront
- **WordPress API**: `https://api-dev.rae-dev.com` → CloudFront → LightSail HTTP
- **Direct access by IP**: refused with 403 since 2026-12-02; only `/health-check.php` answers. See [Instance firewall and origin lock](#instance-firewall-and-origin-lock).

---

## Deployment Steps

### 1. Environment Configuration

Create `infrastructure/.env`:
```bash
# Infrastructure environment variables
DEV_CERTIFICATE_ARN=arn:aws:acm:us-east-1:233416806179:certificate/da62c8c8-1aa9-4e36-8995-735e93c827f6
DEV_DOMAIN=rae-dev.com
CDK_DEFAULT_ACCOUNT=233416806179
CDK_DEFAULT_REGION=us-east-1
```

### 2. Build and Deploy Infrastructure

```bash
# Navigate to infrastructure directory
cd infrastructure

# Install dependencies (PNPM, not npm)
pnpm install

# Build the CDK project
pnpm build

# Deploy to AWS (development environment)
pnpm cdk deploy RaePortfolioDev
```

### 3. Monitor Deployment Progress

**Expected Deployment Time**: 15-20 minutes

**Key Resources Created**:
- LightSail WordPress instance
- Static IP allocation and attachment
- CloudFront distributions (2x)
- Route 53 DNS records
- Lambda functions for automation

### 4. Verify Infrastructure

```bash
# Check LightSail instance status
aws lightsail get-instances --region us-east-1 --query 'instances[?contains(name, `rae-portfolio-wp-dev`)].[name,state.name,publicIpAddress]' --output table

# Check CloudFront distributions
aws cloudfront list-distributions --query 'DistributionList.Items[?contains(Comment, `WordPress`)].[Id,DomainName,Comment]' --output table

# Test health endpoint
curl -s "https://api-dev.rae-dev.com/health-check.php" | jq .
```

---

## Post-Deployment Configuration

### WordPress Database URL Updates

**Critical**: The automated user data script should handle this, but manual verification is required.

```bash
# SSH into LightSail instance
ssh -i /path/to/your-key.pem bitnami@44.216.72.226

# Check current WordPress URLs
sudo -u root wp option get home --allow-root --path=/opt/bitnami/wordpress
sudo -u root wp option get siteurl --allow-root --path=/opt/bitnami/wordpress

# Update if needed (should be automated)
sudo -u root wp option update home 'https://api-dev.rae-dev.com' --allow-root --path=/opt/bitnami/wordpress
sudo -u root wp option update siteurl 'https://api-dev.rae-dev.com' --allow-root --path=/opt/bitnami/wordpress

# Search and replace URLs in database content
sudo -u root wp search-replace 'http://api-dev.rae-dev.com' 'https://api-dev.rae-dev.com' --allow-root --path=/opt/bitnami/wordpress
sudo -u root wp search-replace 'http://44.216.72.226' 'https://api-dev.rae-dev.com' --allow-root --path=/opt/bitnami/wordpress
```

### WordPress Admin Access

```bash
# Default credentials (change immediately after first login)
Username: user
Password: bitnami

# Access URLs
WordPress Admin: https://api-dev.rae-dev.com/wp-admin/
Health Check: https://api-dev.rae-dev.com/health-check.php
Direct IP: refused (403) since 2026-12-02; see "Instance firewall and origin lock"
```

---

## Manual Steps Documentation

### If Automated wp-config.php Setup Fails

**Problem**: User data script may fail to configure wp-config.php properly for CloudFront HTTPS.

**Solution**: Edit wp-config.php on the instance

Edit the instance's own `wp-config.php` in place; never replace the whole
file, because it holds that server's database credentials and auth keys. (A
ready-made replacement file used to live in this repo. It was removed: it
carried credentials from the retired Bitnami instance and would break a
current instance.)

```bash
ssh -i ~/.ssh/LightsailDefaultKey-us-east-1.pem admin@<instance-ip>
sudo cp /var/www/wp-config.php /var/www/wp-config.php.bak-$(date +%Y%m%d)
sudo nano /var/www/wp-config.php      # add the block below, near the top
sudo systemctl restart apache2
```

### Key wp-config.php Requirements

The wp-config.php file must include:

```php
// CloudFront HTTPS detection - MUST be at the top
if (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https') {
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['SERVER_PORT'] = 443;
    $_SERVER['REQUEST_SCHEME'] = 'https';
}

// Force correct host for CloudFront
if (isset($_SERVER['HTTP_X_FORWARDED_HOST']) && $_SERVER['HTTP_X_FORWARDED_HOST'] === 'api-dev.rae-dev.com') {
    $_SERVER['HTTP_HOST'] = 'api-dev.rae-dev.com';
    $_SERVER['REQUEST_SCHEME'] = 'https';
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['SERVER_PORT'] = 443;
}

// Ensure HTTP_HOST is always set
if (!isset($_SERVER['HTTP_HOST'])) {
    $_SERVER['HTTP_HOST'] = 'api-dev.rae-dev.com';
}

// FORCE HTTPS URLs - Override database options
define( 'WP_HOME', 'https://api-dev.rae-dev.com' );
define( 'WP_SITEURL', 'https://api-dev.rae-dev.com' );
define( 'FORCE_SSL_ADMIN', true );
define( 'WP_CONTENT_URL', 'https://api-dev.rae-dev.com/wp-content' );
```

---

## Troubleshooting

### Mixed Content Warnings

**Symptoms**: 
- Browser console shows "Mixed Content" errors
- CSS/JS files loading over HTTP instead of HTTPS
- WordPress admin appears broken or unstyled

**Diagnosis**:
```bash
# Check health endpoint
curl -s "https://api-dev.rae-dev.com/health-check.php" | jq .

# Should show only {"status":"ok"}. It says nothing about the URLs: check
# those from the instance with
#   sudo -u admin wp --path=/var/www/html option get home
#   sudo -u admin wp --path=/var/www/html option get siteurl
```

**Solution**: Deploy corrected wp-config.php file (see Manual Steps above)

### WordPress Site Not Loading

**Symptoms**: 
- 500 Internal Server Error
- WordPress admin inaccessible
- Health check returns error

**Diagnosis**:
```bash
# Check Apache error log
ssh -i /path/to/your-key.pem bitnami@44.216.72.226
sudo tail -20 /opt/bitnami/apache/logs/error_log

# Check WordPress setup log
sudo tail -20 /var/log/wordpress-setup.log
```

**Common Issues**:
1. **PHP Syntax Error in wp-config.php**: Restore from backup and redeploy
2. **Database Connection Failed**: Check if MySQL service is running
3. **File Permissions**: Ensure bitnami user owns WordPress files

### CloudFront Distribution Issues

**Symptoms**:
- DNS resolution fails
- CloudFront returns "no distribution" errors
- SSL certificate warnings

**Diagnosis**:
```bash
# Check CloudFront distribution status
aws cloudfront get-distribution --id E30OWCNPNLLE11 --query 'Distribution.Status'

# Check Route 53 DNS
dig api-dev.rae-dev.com
nslookup api-dev.rae-dev.com
```

### Static IP Attachment Issues

**Symptoms**:
- WordPress accessible via old IP but not static IP
- CloudFront distribution shows origin errors

**Diagnosis**:
```bash
# Check static IP attachment
aws lightsail get-static-ip --static-ip-name rae-portfolio-wp-ip-dev --region us-east-1

# Check instance details
aws lightsail get-instance --instance-name rae-portfolio-wp-dev --region us-east-1
```

**Solution**: Manually attach static IP if Lambda automation failed:
```bash
aws lightsail attach-static-ip --static-ip-name rae-portfolio-wp-ip-dev --instance-name rae-portfolio-wp-dev --region us-east-1
```

---

## Maintenance

### Frontend Deploys

The SPA auto-deploys to S3 + CloudFront whenever a release tag is cut on
`main`. The flow is:

1. Merge a conventional-commit PR (squash) into `main`. The PR title is the
   commit message.
2. `release.yml` calls the shared release workflow in `rae004/.github`, which
   tags that commit `vX.Y.Z` when its type calls for a release (`feat` →
   minor, `fix`/`perf` → patch, anything else → none). There is no release PR.
3. `deploy-frontend-dev` calls `deploy-frontend.yml`, which runs two jobs:
   - **Build** (no GitHub Environment, no AWS credentials, no `id-token`):
     installs dependencies, builds with the script chosen from the environment
     name (`dev` runs `build:dev`, `prod` runs `build:prod`; the
     `BUILD_TARGET` Environment variable is no longer read), checks the output,
     and uploads one short-lived artifact holding `dist/` and `build-info.txt`
     (version, git SHA, and a SHA-256 digest over every file in `dist/`).
   - **Deploy** (under the `dev` GitHub Environment): runs no project code (no
     checkout, no install). It downloads the artifact, recomputes the digest
     and stops on a mismatch, assumes the `github-deploy-dev` IAM role via
     OIDC, syncs `dist/` to `rae-portfolio-dev-233416806179`, invalidates
     CloudFront, and runs a `curl` smoke test against `https://dev.rae-dev.com`.
     Before the sync it refuses to continue unless `index.html` and a
     non-empty `assets/` exist, because `--delete` would otherwise empty the
     bucket.
   For `prod`, the build runs straight away and only the deploy job waits for
   the reviewer's approval.

The sync sets how long each file may be cached:

| Files | `Cache-Control` | Why |
|---|---|---|
| `/assets/*` | `public, max-age=31536000, immutable` | Vite puts a content hash in each name, so a changed file is a new name |
| Everything else (`index.html`, `robots.txt`, ...) | `public, max-age=0, s-maxage=86400, must-revalidate` | Browsers re-check on every visit, so a release shows at once. CloudFront keeps a copy until the deploy's invalidation |

New assets are uploaded before `index.html`, and old ones are removed after it,
so the live page never points at a missing file.

No long-lived AWS keys are stored in GitHub. The role's trust policy is scoped
to `repo:rae004/rae-dev-portfolio-2026:environment:dev`, so only workflow jobs
that explicitly target the `dev` environment can assume it.

### WordPress Theme Deploys

The custom theme at `wordpress/wp-content/themes/rae-portfolio/` deploys from
GitHub Actions through AWS Systems Manager (SSM) Run Command. There is no SSH
key or long-lived AWS key in GitHub.

| Trigger | What deploys | Where |
|---|---|---|
| A pull request that touches the theme | The PR's theme, as a release candidate | dev |
| A release tag on `main` | The tagged theme | dev, then prod |
| **Deploy Theme** → *Run workflow* | Any ref you choose | dev or prod |

Only the theme directory is replaced. Plugins, WordPress core and database
content are still managed by hand.

**How a deploy works**

1. `deploy-theme.yml` assumes the environment's OIDC deploy role, packages the
   theme with `git archive`, and uploads the tarball to the environment's
   theme artifacts bucket.
2. It sends one fixed SSM document (`rae-portfolio-deploy-theme-<env>`) to the
   instance tagged `Project=RaePortfolio`, `Environment=<env>`.
3. On the instance, the document downloads the tarball and runs
   `deploy-theme.sh`, which verifies the checksum, unpacks to a new release
   directory, runs `php -l` over every PHP file, points the live theme
   symlink at the new release, reloads Apache (which clears opcache) and
   smoke tests the REST API.
4. If the smoke test fails, the script points the symlink back at the
   previous release, reloads Apache again, and the workflow fails. The site
   is briefly broken (about 15 seconds on dev) between the swap and the
   rollback.

The deploy script is embedded in the SSM document by CDK, not shipped in the
tarball, so nothing a pull request controls runs as root on the instance.
**Changing `wordpress/scripts/deploy-theme.sh` therefore needs a `cdk deploy`
of each stack to take effect.**

On the instance:

```
/var/www/html/wp-content/themes/rae-portfolio          -> symlink to the live release
/var/www/html/wp-content/theme-releases/rae-portfolio/ one directory per build (last 3 kept)
```

A theme that has not changed since the build on the instance is skipped: the
build is identified by the theme directory's git tree hash, not by the
version string.

**See what is deployed**

```bash
ssh admin@<instance-ip> 'cat /var/www/html/wp-content/themes/rae-portfolio/DEPLOYED_VERSION'
```

It lists the version, the build ID (git tree hash of the theme directory), the
tarball checksum and when it was deployed.

**Read a failed deploy**

The job log and the run summary carry the deploy script's own output. Lines
start with `[deploy-theme]`; a failed run says whether it stopped before the
swap (live theme untouched) or rolled back afterwards. The failed build is
kept on the instance next to the releases as `<version>-<time>.failed`.

**Redeploy or roll back by hand**

Run the **Deploy Theme** workflow from the Actions tab, choosing the
environment and the ref to deploy. To roll back, give it the previous release
tag. Tick *force* to redeploy a build that is already live.

**Setting up an environment**

Needed once per environment, and again if an instance is rebuilt.

1. Deploy the environment's stack. It creates the theme artifacts bucket, the
   SSM document, the instance role `rae-portfolio-wp-ssm-<env>` and the deploy
   role's permissions.
2. Register the instance with SSM (Lightsail instances are not EC2, so this
   uses a hybrid activation; the script creates a single-use one and deletes
   it afterwards):

   ```bash
   PROD_SSH_HOST=admin@<instance-ip> wordpress/scripts/register-ssm.sh prod
   ```

   Add `--force` to re-register an instance that is already registered.
3. Set two variables on the GitHub Environment from the stack outputs:
   `THEME_ARTIFACTS_BUCKET` (`ThemeArtifactsBucketName`) and
   `THEME_DEPLOY_DOCUMENT` (`ThemeDeployDocumentName`). Without them the
   workflow skips that environment with a notice.
4. For prod only, set the repository variable `THEME_DEPLOY_PROD` to `true`.
   Until then `release.yml` leaves the prod theme deploy out, so a release
   does not ask for an approval it cannot use.

Dev was set up on 2026-11-29. **Prod has not been set up yet**: steps 1 to 4
are outstanding there, and until they are done prod's theme is still deployed
by hand (below).

Things worth knowing about the instances:

- PHP runs as an Apache module (`php_module`). There is no php-fpm; new code
  is picked up with `systemctl reload apache2`.
- The SSM agent caches its role credentials in `/root/.aws/credentials` and
  keeps using them until they expire. If a managed node is moved to a
  different IAM role, clear that file and restart `amazon-ssm-agent`
  (`register-ssm.sh --force` does both), and do not delete the old role first.
- Every `aws ssm` call needs `--region us-east-1`; the default SSO profile has
  no region.

**Manual deploy (break-glass)**

For an environment that is not set up for SSM, or if SSM is unavailable. Both
instances run the Lightsail WordPress image: SSH user `admin`, WordPress at
`/var/www/html`.

```bash
# from the repo root
THEME=wordpress/wp-content/themes/rae-portfolio
git archive --format=tar "HEAD:$THEME" | gzip -n > /tmp/theme.tar.gz
scp -i ~/.ssh/LightsailDefaultKey-us-east-1.pem \
  /tmp/theme.tar.gz wordpress/scripts/deploy-theme.sh admin@<instance-ip>:/tmp/

ssh -i ~/.ssh/LightsailDefaultKey-us-east-1.pem admin@<instance-ip> \
  'sudo bash /tmp/deploy-theme.sh \
     --tarball /tmp/theme.tar.gz \
     --sha256 "$(sha256sum /tmp/theme.tar.gz | cut -d " " -f 1)" \
     --version manual-$(date +%Y%m%d)'
```

This runs the same script as the automated path, with the same lint, smoke
test and rollback. Do not `rsync --delete` into the theme directory: once an
instance has had one scripted deploy the theme path is a symlink.

### Server settings through SSM

The Apache and OS settings of the WordPress instances (permalinks and worker
tuning, unattended upgrades, uploads permissions, the origin lock, Apache
hardening, the lean health check) are applied from GitHub Actions through SSM
Run Command, the same way as the theme. No SSH key is involved.

**What runs where**

| Piece | Where | Role |
|---|---|---|
| `wordpress/scripts/configure-instance-remote.sh` | Runs on the instance, as root | The configuration itself. Its header lists the steps. |
| SSM document `rae-portfolio-configure-instance-<env>` | AWS (CDK) | Embeds that script, so nothing a pull request controls runs as root. Skips a script version already applied. |
| `.github/workflows/configure-instance.yml` | GitHub Actions | Sends the document with the script's SHA-256 and the commit, waits, prints the log, fails unless the run succeeded. |
| `wordpress/scripts/configure-instance.sh` | A developer machine | Break-glass wrapper that sends the same script over SSH. |

The instance reads the origin-verify secret itself
(`/rae-portfolio/<env>/origin-verify-secret`, through `ssm:GetParameter` on
the instance role, for that one parameter only), so the secret is never a
command parameter, a workflow value or a log line.

**Changing the script**

1. Merge the change. Nothing happens on the instances yet: the script is
   embedded in the document, so the live document still holds the old version.
2. `cdk deploy` the dev stack and then the prod stack. That publishes a new
   version of the document (the document name stays the same).
3. The release job applies it: `configure-instance.yml` runs on dev, then on
   prod after the `prod` Environment's reviewer approves. Or run **Configure
   Instance** by hand from the Actions tab.

Until step 2 is done, a run fails with "The document is updated by cdk deploy;
deploy the stack, then run this again". That is the document refusing to apply
a script older than the one the job asked for. Deploy the stack and re-run the
job.

An instance that already records this script's SHA-256 does nothing ("already
applied"), so the release job is cheap when the script did not change. Tick
*force* on a manual run to apply it again anyway.

There is no pull-request trigger: a PR cannot change what the document runs,
so a PR run would only test the script that is already live.

**Setting up an environment**

1. Deploy the environment's stack (creates the document and the IAM
   permissions).
2. The instance must be registered with SSM
   (`wordpress/scripts/register-ssm.sh <env>`, see WordPress Theme Deploys).
   An instance registered before this feature needs `register-ssm.sh --force`
   only if its role was changed; the role `rae-portfolio-wp-ssm-<env>` gets
   the new permission through the stack, with no re-registration.
3. Set the GitHub Environment variable `INSTANCE_CONFIG_DOCUMENT` to the stack
   output `InstanceConfigDocumentName`. Without it the workflow skips the
   environment with a notice.

**See what an instance runs**

```bash
ssh admin@<instance-ip> 'sudo cat /var/lib/rae-portfolio/instance-config'
```

Three lines: `sha256=` (of `configure-instance-remote.sh`), `commit=` and
`applied_at=` (UTC). It is written only after every step passed. Compare the
SHA with `sha256sum wordpress/scripts/configure-instance-remote.sh` at any
commit. The workflow summary shows the same values for each run.

**What the CI path does not check**

The script checks everything it can from the instance: Apache config tests,
the origin lock through CloudFront and locally (with automatic rollback), the
hardening answers and the health check. It does not make the checks from
outside that the SSH wrapper makes (a request straight to the instance's
address: health check 200, `/` 403). After a first rollout, or a change to the
firewall or the origin lock, run those by hand
(`curl -i http://<instance-ip>/health-check.php`).

A CloudFront invalidation, when a change needs one (for example cached
directory listings after the hardening rules), stays a manual step.

**Break-glass over SSH**

When SSM is unavailable, or for an instance that is not registered:

```bash
DEV_SSH_HOST=admin@<ip> wordpress/scripts/configure-instance.sh dev
```

It sends the same script (with the secret read locally and the commit
recorded) and then makes the checks from outside.

### Instance firewall and origin lock

Each WordPress instance should only be reachable through CloudFront, plus SSH
from known addresses. In place on dev and prod since 2026-12-02 (issue #260,
PR #311). Three things enforce that:

| Port | Rule | Where it is set |
|------|------|-----------------|
| 22 | Open only to the addresses in `SSH_ALLOWED_CIDRS` (`infrastructure/.env`, comma-separated IPv4 addresses or CIDRs). Unset means **SSH is closed** on the next deploy. | CDK (`networking.ports`) |
| 80 | Open at the firewall, because CloudFront reaches the origin over HTTP and Lightsail firewalls cannot use AWS prefix lists. Apache refuses any request without the `X-Origin-Verify` secret that CloudFront adds. | CDK (origin header) + `configure-instance-remote.sh` (Apache rule) |
| 443 | Closed. CloudFront never uses it; Apache's self-signed default vhost would otherwise serve the site around CloudFront. | CDK |

Still allowed without the secret: requests from the instance itself (the theme
deploy smoke test, WP-CLI) and `/health-check.php` (the instance-setup Lambda
calls it by IP).

`/health-check.php` is a minimal probe: it does not load WordPress, sends no
CORS header and answers only `{"status":"ok"}` (or 503 `{"status":"error"}`
when WordPress is missing), with `Cache-Control: no-store`. The CDK user-data
still writes the older, verbose version on a first boot and **must not be
edited** to change that: a user-data change makes CloudFormation replace the
instance (a test pins its hash). `configure-instance-remote.sh` installs the
lean file, so a new instance needs the configuration applied once (see
Server settings through SSM).

**First rollout for an environment** (dev first, then prod):

```bash
# 1. Create the secret in SSM Parameter Store (value is never printed)
wordpress/scripts/origin-secret.sh dev

# 2. Deploy: CloudFront starts sending the header, the firewall rules change
cd infrastructure && pnpm cdk diff RaePortfolioDev    # the instance must show an update, never a replacement
pnpm cdk deploy RaePortfolioDev

# 3. Make Apache enforce it. Rolls itself back if the site stops answering
#    through CloudFront. Run the "Configure Instance" workflow for the
#    environment (see Server settings through SSM), or over SSH:
DEV_SSH_HOST=admin@<ip> wordpress/scripts/configure-instance.sh dev
```

The SSH wrapper ends by requesting the instance directly (the workflow does
not; check it by hand): `/health-check.php` must
return 200 with no `server_ip`, `wordpress_home` or CORS header, and (when the
origin lock is on) `/` must return 403.

**If your IP address changes:** update `SSH_ALLOWED_CIDRS` and deploy. You do
not need SSH to do that. Lightsail's browser-based SSH does not work with this
firewall.

**Rotating the secret:** `origin-secret.sh <env> --rotate`, then steps 2 and 3
back to back. Between them the site is down, because CloudFront sends the new
value while Apache expects the old one. To avoid that, disable the rule first
(`sudo a2disconf rae-origin-verify && sudo systemctl restart apache2`).

**Turning the rule off in an emergency:** on the instance,
`sudo a2disconf rae-origin-verify && sudo systemctl restart apache2`.

**A new instance** does not get the Apache rule from user-data; apply the
configuration once after it boots (the Configure Instance workflow, or
`configure-instance.sh`).

**Where each piece lives**

| Piece | Location |
|-------|----------|
| Firewall rules and the CloudFront header | `infrastructure/lib/rae-portfolio-stack.ts` (`networking`, `wordpressOrigin`) |
| Allowed SSH addresses | `SSH_ALLOWED_CIDRS` in `infrastructure/.env` (not committed) |
| The secret | SSM Parameter Store, `/rae-portfolio/<env>/origin-verify-secret` |
| The Apache rule on the instance | `/etc/apache2/conf-available/rae-origin-verify.conf` (root-only) |
| Scripts | `wordpress/scripts/origin-secret.sh`, `wordpress/scripts/configure-instance-remote.sh` (step 5) |

**Symptoms this causes, and what they mean**

- `curl http://<instance-ip>/...` returns **403**: expected. Use the
  CloudFront hostname, or run the request on the instance against `127.0.0.1`.
- **SSH times out**: your address is not in `SSH_ALLOWED_CIDRS` (it changed,
  or the variable was missing at the last deploy). Update it and deploy.
- **Every page returns 403 through CloudFront**: CloudFront and Apache hold
  different secrets, usually a rotation done halfway. Finish the rotation
  (deploy, then apply the configuration) or turn the rule off as above.
- **`cdk deploy` fails on a missing SSM parameter**: run `origin-secret.sh <env>` first.

### Apache hardening

`configure-instance-remote.sh` (step 6) writes
`/etc/apache2/conf-available/zz-rae-hardening.conf` on the instance:

| Rule | Why |
|------|-----|
| `Options -Indexes` for `/var/www/html` | The image lists any folder without an index file, which exposed every upload (unpublished ones included) and the installed plugins. |
| `xmlrpc.php`, `readme.html`, `license.txt` refused (403) | XML-RPC is unused and is the usual route for password guessing around the hidden login page; the other two give away the WordPress version. |
| `ServerTokens Prod`, `ServerSignature Off` | Error pages and the `Server` header no longer show the Apache version or the origin host name. |

The script checks the result from the instance and stops with an error if a
listing or `xmlrpc.php` still answers. Like the origin lock, this is not in
user-data: **a new instance needs the configuration applied once**. The file
name starts with `zz-` so it loads after Debian's `security.conf`.

`/wp-content/*` is cached by CloudFront, so after the first run on an
environment invalidate `/wp-content/uploads/*` on the WordPress distribution
to drop any cached listing pages.

To turn it off: `sudo a2disconf zz-rae-hardening && sudo systemctl restart apache2`.

### Frontend security headers

CloudFront adds these to every frontend response (policy
`rae-portfolio-frontend-security-<env>`, defined in
`infrastructure/lib/rae-portfolio-stack.ts`):

| Header | Value |
|--------|-------|
| `Strict-Transport-Security` | `max-age=31536000` (this host only, no `includeSubDomains`) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` (YouTube embeds need an origin) |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |

The Content-Security-Policy does not restrict scripts yet. A `script-src`
allow-list needs hashes for the inline scripts in `frontend/index.html` and
the reCAPTCHA and YouTube hosts; add it only with a full click-through of the
site, turntable and contact form included.

Check with `curl -sI https://dev.rae-dev.com/`. Changing the policy needs a
`cdk deploy`.

### App routes and the 404 status

The site is a single-page app, so S3 has no object at `/resume`. Two pieces make real pages answer 200 and everything else 404:

- A CloudFront Function (viewer request, `cloudfront-js-2.0`) on the **frontend** distribution's default behaviour rewrites the URL of a known page to `/index.html`. Matching is case-insensitive, ignores one trailing slash, and a parameter segment (`/resume/133`) is one segment that contains no dot, so `/resume/133/extra` and `/resume/x.js` do not match. Anything unmatched, including real files such as `/assets/...` and `/robots.txt`, is passed through unchanged.
- The distribution's 403 and 404 error responses (S3 answers 403 for a missing object) return `/index.html` with status **404**, kept for 60 seconds. The router then shows the "Page not found" page.

The page list is one array, `APP_ROUTE_PATTERNS` in `infrastructure/lib/app-routes.ts`; the function code is generated from it. `infrastructure/test/app-routes.test.ts` reads `frontend/src/routes` and fails if a page is missing from the list (or the list has a page the app no longer has).

**Adding a page:** add its path to `APP_ROUTE_PATTERNS` (`*` for a route parameter), then `cdk deploy` dev and prod. Until the deploy, a direct visit or refresh of the new page returns 404 (the app still renders it, because the 404 body is the app shell). An item id that does not exist (`/media/999999`) still returns 200; the page itself adds `noindex`.

Verify after a deploy (status codes only):

```bash
for p in / /resume /resume/133 /photos /nope /resume/133/extra /assets/missing.js; do
  printf '%s ' "$p"; curl -s -o /dev/null -w '%{http_code}\n' "https://dev.rae-dev.com$p"
done
# expected: 200 200 200 200 404 404 404
```

### REST API behaviour (compression and a 3-minute cache)

The frontend calls WordPress at `/?rest_route=...`. CloudFront matches path patterns against the path only, so those calls are the behaviour for path `/` on the WordPress distribution. wp-admin, `/wp-json/`, `/wp-login.php` and `/wp-content/` do not match it.

| Setting | Value | Why |
|---|---|---|
| Cache policy | `rae-portfolio-wp-api-<env>`, TTLs 0 / 180 / 180 s | Switches gzip and Brotli on. GET and HEAD responses are kept at the edge for 3 minutes |
| Error caching | 404 for 10 s (distribution setting) | A newly published item is not hidden by an earlier "not found" |
| Cache key | whole query string, no headers, no cookies | `rest_route` is the request |
| Origin request policy | none | No cookie reaches WordPress; `Authorization` is removed on GET and HEAD |
| CORS policy | `rae-portfolio-api-cors-policy-<env>`, overrides the origin | CloudFront, not WordPress, decides which origins are allowed |

Things to know:

- CloudFront compresses a response only if it has `Content-Length` and is at least 1,000 bytes. The theme sends the header (`RAE_REST_Content_Length`). If responses stop being compressed, check that header first:
  ```bash
  curl -s -o /dev/null -D - -H 'Accept-Encoding: br' 'https://api.rae-dev.com/?rest_route=/wp/v2/resume' | grep -i 'content-encoding'
  ```
- A browser origin missing from the CORS list gets no `Access-Control-Allow-Origin`. The list is `corsAllowedOrigins` in `infrastructure/lib/rae-portfolio-stack.ts`; it includes `http://localhost:5173` and no other local port.
- WordPress's own front end at `/?p=...` goes through this behaviour too, so a logged-in editor's post preview there shows the anonymous view. The site is headless and does not use it.
- **An edit in wp-admin shows for a new visitor in about 20 seconds once purge on save is set up** (next section); without it, within 3 minutes. Either way, a browser that already loaded the data keeps it for up to 5 more minutes (the frontend's own freshness window). wp-admin itself is never cached.
- To clear the cache by hand (purge on save not set up, or a change made outside a normal save, such as a WP-CLI script that writes meta fields), invalidate the WordPress distribution (its id is the `WordPressDistributionId` stack output):
  ```bash
  aws cloudfront create-invalidation --distribution-id <WordPressDistributionId> --paths '/*'
  ```
  `/*` is needed: the API's responses differ only in their query string, and the wildcard is what covers them all. It also clears the cached `/wp-content/` and `/wp-includes/` files, which simply load again.
- To check whether a response came from the cache, look at `x-cache` (`Hit from cloudfront` / `Miss from cloudfront`) and `age`:
  ```bash
  curl -s -o /dev/null -D - 'https://api.rae-dev.com/?rest_route=/wp/v2/resume' | grep -i -E '^(x-cache|age):'
  ```
- Only anonymous GET and HEAD responses are cached. The reCAPTCHA verify POST always reaches WordPress.
- Design, results and history: `documentation/api_caching_plan.md`.
- Rollback: revert the behaviour or the TTLs in CDK, deploy, then run the invalidation above. A response already cached keeps the lifetime it was cached with.

### Purge on save (edits show in seconds)

When published content is saved in WordPress, the theme (`RAE_Cache_Purge`, `includes/theme/class-rae-cache-purge.php`) asks CloudFront to invalidate `/*` on that environment's WordPress distribution, once per request, with AWS's PHP library (`aws/aws-sdk-php`, installed by Composer and shipped in the theme tarball). Design: issue #408.

- **What counts:** publishing, updating, unpublishing, trashing or deleting a resume item, skill, software project, media project, photo collection or blog post, and saving the Social Links or reCAPTCHA settings. Drafts, autosaves and revisions do not.
- **Who is allowed:** the IAM user `rae-portfolio-cache-purger-<env>` (stack output `CachePurgerUserName`). It may only create invalidations on that environment's WordPress distribution.
- **If it is not set up, or the call fails:** nothing breaks; the edit shows when the 3-minute cache time runs out. A failed call is one line in the PHP error log starting `RAE cache purge failed:`.

Setup, once per environment, after the stack has been deployed (and again on a new instance for step 2):

1. Create the key. The secret is shown once:
   ```bash
   aws iam create-access-key --user-name rae-portfolio-cache-purger-<env>
   ```
2. Add three lines to `wp-config.php` on the instance (the file that holds `AS3CF_SETTINGS`), above the "stop editing" line:
   ```php
   define( 'RAE_CACHE_PURGE_KEY_ID', '<AccessKeyId>' );
   define( 'RAE_CACHE_PURGE_SECRET', '<SecretAccessKey>' );
   define( 'RAE_CACHE_PURGE_DISTRIBUTION_ID', '<WordPressDistributionId stack output>' );
   ```
3. Check: edit a skill in wp-admin, then request the API with the `x-cache` check above. It should be a miss within about 20 seconds and show the edit.

To replace the key: create a second one, update `wp-config.php`, then delete the old one with `aws iam delete-access-key`.

### Infrastructure diff on pull requests

`.github/workflows/infra-diff.yml` shows what a pull request would change in AWS. For a PR that touches `infrastructure/**`, `wordpress/scripts/deploy-theme.sh` or `wordpress/scripts/configure-instance-remote.sh` (both are embedded in the stack), it runs `cdk diff` for `RaePortfolioDev` and `RaePortfolioProd` and writes the result to the **job summary** of the run (no PR comment, which would need write access). Drafts, Dependabot and fork PRs are skipped. It deploys nothing. Part 1 of issue #341.

**Security properties**

- The repository is public, so logs and summaries are public. A PR runs its own copy of the workflow and its own code, so the AWS role it can use is read-only: `rae-portfolio-github-infra-diff` may call `cloudformation:GetTemplate` on the two stacks and nothing else. It deliberately has no `DescribeStacks`, which would return the resolved origin-verify secret (an SSM-backed stack parameter).
- Two jobs. `fetch-templates` holds the role (GitHub Environment `infra-diff`) and runs no PR code. `diff` installs dependencies and runs the PR's CDK code, with no AWS credentials, no Environment and no `id-token` permission; `cdk diff --template` compares with the downloaded file and makes no AWS call.
- `SSH_ALLOWED_CIDRS` (a home address) is a repository secret. Every address is masked in the logs. The deployed templates contain it too and artifacts of a public repository can be downloaded by anyone, so `fetch-templates` swaps the addresses for tokens before uploading, and refuses to upload a template that still holds an address the secret does not list. A last check refuses to write a summary that contains an address.
- Remaining exposure: a branch in this repository (write access) runs its code in a job that has `SSH_ALLOWED_CIDRS`, so it could leak it by writing code to do so. Fork PRs get no secrets and no token.

**One-time setup** (after `cdk deploy` of the dev stack, which creates the role and the output `GithubInfraDiffRoleArn`):

1. Create the GitHub Environment `infra-diff`: no secrets, no protection rules, no branch restriction.
2. On that Environment set the variable `AWS_DIFF_ROLE_ARN` to the stack output `GithubInfraDiffRoleArn`.
3. Set these **repository** variables: `CDK_DEFAULT_ACCOUNT`, `CDK_DEFAULT_REGION`, `DEV_DOMAIN`, `PROD_DOMAIN`, `DEV_CERTIFICATE_ARN`, `PROD_CERTIFICATE_ARN`, and `PROD_MANAGE_APEX_DNS` only if it is `false` in your local `infrastructure/.env`.
4. Set the **repository secret** `SSH_ALLOWED_CIDRS`. Use the same values as the local `infrastructure/.env`.

Until `AWS_DIFF_ROLE_ARN` is set the jobs print a notice and nothing else runs. A missing value later fails the job with a message naming it: without `SSH_ALLOWED_CIDRS` the diff would propose closing SSH, and without a domain or certificate it would propose destroying DNS records and CloudFront aliases.

**Reading the summary.** Each stack has a verdict ("no differences" or "N resources change") and the full `cdk diff` in a collapsed block. If any line removes or replaces a resource (`[-]` resource lines, "requires replacement", "may be replaced", "destroy"), a warning on top lists them: this change deletes or replaces resources. CI will refuse to deploy it; it must be reviewed and run by hand. A failed run means `cdk diff` itself failed (for example a synthesis error); the error is in the log.

**Limits.** It compares templates. It cannot show drift made by hand in AWS, and without a change set it cannot predict every replacement, so a "no replacement" summary is not a promise. Lambda asset hashes depend on the build output directory, so run it from `infrastructure/` as the workflow does. To run the same comparison by hand, use `cdk diff <Stack> --template <file> --method template` with a template from `aws cloudformation get-template --template-stage Original`.

### Infrastructure deploys from main

The whole release, from pull request to prod, is described on one page: [`release_flow.md`](release_flow.md).

Infrastructure is deployed by the **release**, as its first step. The flow:

1. A `fix:` / `feat:` / `perf:` PR is merged and a release is cut (`release.yml`).
2. `infra-plan` compares what the tag would deploy with what is deployed, for both stacks (read-only).
3. **Dev:** if the dev stack differs, `cdk deploy` runs first, automatically. Then server settings, theme and frontend as before.
4. **Prod:** if the prod stack differs, `cdk deploy` waits for the reviewer of the `infra-prod` Environment and runs first. Then the usual `prod` approval for server settings, theme and frontend. A release that does not change prod infrastructure asks for the one usual approval.
5. If a stack does not differ, its infrastructure job is skipped.

A pull request that changes the deployed infrastructure must therefore have a releasing title. The `cdk diff` job on the PR fails otherwise.

`.github/workflows/infra-deploy.yml` runs the same two deploys by hand (Actions → Infrastructure deploy → Run workflow, on main), for a changed SSH address or a deploy without a release.

- Each stack: install and synthesize without AWS credentials, take the role, let CDK prepare a change set, read it, execute it. The job summary lists every change.
- **A change set that removes a resource, replaces one, or may replace one is never executed.** The job fails, the change set is deleted and the summary names the resources. Run that deploy by hand (below). Two exceptions that never block: the `CDKMetadata` bookkeeping resource, and a *possible* replacement of an `AWS::Lambda::Permission` (stateless, reported whenever its function changes).
- An up-to-date stack is a no-op ("No changes").
- A run refuses to deploy if main has newer infrastructure than its own commit, so approving an old run cannot put old infrastructure back. Approve the newest run.
- Configuration is the same repository variables and `SSH_ALLOWED_CIDRS` secret the diff workflow uses. A missing value fails the job; it never deploys with a default.

**Security properties**

- The roles `rae-portfolio-github-infra-deploy-dev` and `-prod` may assume the CDK bootstrap deploy and file-publishing roles and manage change sets on their own stack. The bootstrap deploy role can change anything in the account, so the protection is who can obtain the roles: they trust only the GitHub Environments `infra-dev` and `infra-prod`, which must be limited to the `main` branch. A pull request that copies the workflow is then refused by GitHub before it gets a token.
- The workflow has no `pull_request` trigger (a test enforces it).
- Only resource names, types and actions are read from a change set. The full answer contains the resolved origin-verify secret and is never requested in a form that is printed.

**One-time setup** (after `cdk deploy` of the dev stack, which creates both roles and the outputs `GithubInfraDeployDevRoleArn` and `GithubInfraDeployProdRoleArn`). Do the protection steps before setting the variables:

1. Create the Environments `infra-dev` and `infra-prod`. On both: Deployment branches → Selected branches → `main` only.
2. On `infra-prod` add yourself as required reviewer.
3. On each Environment set the variable `AWS_INFRA_DEPLOY_ROLE_ARN` to the matching stack output.

Until the variable is set the job prints a notice and deploys nothing.

**Changed home address.** Update the `SSH_ALLOWED_CIDRS` repository secret (and the local `.env`), then start the workflow by hand.

**Running a blocked deploy by hand.** From `infrastructure/`, with the local `.env` checked:

```bash
pnpm cdk deploy RaePortfolioDev --no-execute --change-set-name manual-1 --require-approval never
aws cloudformation describe-change-set --region us-east-1 --stack-name RaePortfolioDev --change-set-name manual-1 \
  --query 'Changes[].ResourceChange.[Action,LogicalResourceId,ResourceType,Replacement]' --output table
# after reviewing every Remove / Replacement line:
aws cloudformation execute-change-set --region us-east-1 --stack-name RaePortfolioDev --change-set-name manual-1
aws cloudformation wait stack-update-complete --region us-east-1 --stack-name RaePortfolioDev
```

**Limits.** The plan compares templates, like the pull request diff: a change made by hand in AWS is not seen. If the plan job fails, nothing in the release is deployed; fix the cause and re-run the failed job.

### Media offload (WP Offload Media → S3 → CloudFront)

Uploads are copied to `rae-portfolio-media-<env>-<account>` and served from
`media-<env>.rae-dev.com` (prod: `media.rae-dev.com`), a CloudFront
distribution with Origin Access Control over the private bucket. The
`rewrite-uploads-to-cdn.php` mu-plugin rewrites the plugin's raw S3 URLs to
that host (custom domains are a Pro feature). Local files are kept
(`remove-local-file: false`) so hardcoded `/wp-content/uploads/...` URLs on
the API host — the turntable album covers in `songs.ts` — keep working.

The bucket has ACLs disabled (`BucketOwnerEnforced`) and public access
blocked. The plugin must therefore upload **without** ACLs: it works that
out by calling `GetBucketPublicAccessBlock` / `GetBucketOwnershipControls`
(the uploader IAM policy grants both), and the setting is also pinned
explicitly (`use-bucket-acls: false`) so it can't regress. For the same
reason the uploader's policy has no `s3:PutObjectAcl`: object access is
`PutObject`, `GetObject` and `DeleteObject`, plus `ListBucket`,
`GetBucketLocation`, `GetBucketPublicAccessBlock` and
`GetBucketOwnershipControls` on the bucket. The symptom when
this is wrong is every upload silently staying local, with
`AccessControlListNotSupported` in the plugin's error.

**Configuring an environment**

1. Create an access key for the uploader user (one per environment; never
   paste it anywhere but the box):
   `aws iam create-access-key --user-name rae-portfolio-media-uploader-<env>`
2. In `wp-config.php` (prod: `/var/www/wp-config.php`), above the
   "stop editing" line, define `RAE_MEDIA_S3_BUCKET`, `RAE_MEDIA_CDN_HOST`
   and `AS3CF_SETTINGS` (serialized array: `provider: aws`, the key pair,
   `bucket`, `region: us-east-1`, `copy-to-s3`, `serve-from-s3`,
   `remove-local-file: false`, `use-bucket-acls: false`,
   `object-prefix: wp-content/uploads/`, `use-yearmonth-folders`,
   `object-versioning`). Dev and prod both use this constant (dev since
   2026-12-02, #262). The local Docker WordPress still keeps the same
   values in the `tantan_wordpress_s3` option, pointed at the dev bucket.
3. Copy `wordpress/wp-content/mu-plugins/rewrite-uploads-to-cdn.php` to
   `wp-content/mu-plugins/` and restart Apache/php-fpm.
4. Verify: `wp media import` a small image and check `wp_get_attachment_url`
   returns the `media…rae-dev.com` host; delete the probe.
5. Backfill existing attachments with the plugin's "Offload now" tool in
   Media → Offload Media, or via `wp eval` with the plugin's
   `Upload_Handler` (see the 2026-10-03 session notes in
   `documentation/follow_ups.md`).

### Regular Tasks

1. **WordPress Updates**: Monthly security updates
2. **SSL Certificate Renewal**: ACM handles automatically
3. **Static IP Monitoring**: Ensure attachment persists
4. **Health Check Monitoring**: Set up CloudWatch alerts

### Backup Strategy

```bash
# Database backup
ssh -i /path/to/your-key.pem bitnami@44.216.72.226
sudo mysqldump -u root -p bitnami_wordpress > wordpress_backup_$(date +%Y%m%d).sql

# WordPress files backup  
sudo tar -czf wordpress_files_$(date +%Y%m%d).tar.gz /opt/bitnami/wordpress/
```

### Cost Optimization

- **LightSail Instance**: $3.50/month (nano) vs $5/month (micro)
- **CloudFront**: $0.085/GB (first 10TB)
- **Route 53**: $0.50/month per hosted zone
- **Lambda**: Minimal cost for automation functions

### Security Best Practices

1. **Change Default Credentials**: Immediately after deployment
2. **WordPress Security Plugins**: Install security hardening plugins
3. **SSH Key Management**: Rotate SSH keys regularly
4. **WordPress Updates**: Enable automatic security updates
5. **Access Control**: Limit wp-admin access via CloudFront behaviors

---

## Success Validation

### Complete Success Checklist

✅ **Infrastructure Deployed**: CDK stack deployment completed without errors  
✅ **WordPress Accessible**: `https://api-dev.rae-dev.com/wp-admin/` loads without errors  
✅ **HTTPS Enforced**: All assets (CSS, JS, images) load over HTTPS  
✅ **No Mixed Content**: Browser console shows no mixed content warnings  
✅ **Health Check Passes**: `https://api-dev.rae-dev.com/health-check.php` returns `{"status":"ok"}`  
✅ **DNS Resolution**: `api-dev.rae-dev.com` resolves to CloudFront distribution  
✅ **SSL Certificate**: Valid ACM certificate attached with A+ rating  
✅ **Static IP Attached**: WordPress instance has consistent IP address  

### Performance Validation

```bash
# Test page load time
curl -w "@curl-format.txt" -o /dev/null -s "https://api-dev.rae-dev.com/wp-admin/"

# Test global CDN performance
curl -I "https://api-dev.rae-dev.com/wp-admin/" | grep "x-cache"
```

### Final Architecture Verification

```bash
# Verify complete end-to-end flow
echo "1. Testing DNS resolution..."
dig +short api-dev.rae-dev.com

echo "2. Testing HTTPS certificate..."
echo | openssl s_client -connect api-dev.rae-dev.com:443 -servername api-dev.rae-dev.com 2>/dev/null | openssl x509 -noout -subject

echo "3. Testing WordPress response..."
curl -I "https://api-dev.rae-dev.com/" | head -3

echo "4. Testing health endpoint..."
curl -s "https://api-dev.rae-dev.com/health-check.php" | jq '.status'
```

---

## Conclusion

This deployment creates a production-ready WordPress CMS with enterprise-grade HTTPS security while maintaining cost-effective hosting. The CloudFront + ACM + LightSail architecture provides:

- **Security**: Full HTTPS encryption with ACM certificates
- **Performance**: Global CDN with HTTP/2 and compression
- **Cost Efficiency**: LightSail pricing vs EC2
- **Reliability**: AWS managed services with 99.9% uptime
- **Scalability**: CloudFront handles traffic spikes automatically

The automated deployment eliminates manual configuration errors and ensures consistent, repeatable infrastructure deployment.