# Production Deployment Plan

Source of truth for taking `rae-dev.com` from Vercel to the AWS stack that
already serves `dev.rae-dev.com`, and for the release pipeline that keeps it
fed afterwards.

Status legend: ⬜ todo · 🔄 in progress · ✅ done

> **Update, 2026-11:** release-please has been replaced by the shared release
> workflow in `rae004/.github`. A squash-merged PR is tagged directly; there is
> no release PR, so the references to it below (and the "release-please token"
> decision) are historical. The tag → dev → prod pipeline and the prod
> approval are unchanged. See `.github/workflows/release.yml`.

## Decisions (agreed 2026-09-27)

| Topic | Decision |
|---|---|
| Prod domain | `rae-dev.com` apex, `www.rae-dev.com` aliased to it. `raeengel.dev` was a placeholder and is gone. |
| Current site | The existing portfolio on Vercel is what we're replacing. Vercel stays up as a fallback for a short period after cutover, then is decommissioned. |
| Promotion | Manual approval gate on the GitHub `prod` Environment (required reviewer). No prod deploy happens without a human click. |
| Release candidates | Every real-change PR builds an RC and deploys it to dev. Dependabot / release-please / any bot PR never mints an RC. |
| Tag flow | A release tag deploys to **dev first** (automatically), then to prod after approval — prod only ever ships an artifact that has run on dev. |
| release-please token | Keep the default `GITHUB_TOKEN` and accept one "Approve and run" click per release PR, rather than adding a long-lived PAT. Revisit if the click gets annoying. |

## Target release flow

```
feature PR opened / pushed
  └─► CI + RC build (x.y.z-rc.<PR#>.<sha7>) → dev          auto, real changes only
        │ merge
        ▼
release-please updates "chore(main): release x.y.z" PR     accumulates features
        │ merge (one "Approve and run" click for its CI)
        ▼
tag vX.Y.Z
  ├─► tagged build → dev                                    auto
  └─► tagged build → prod                                   after approval on `prod` env
```

"Real changes only" for RCs means all of: `pull_request` event (not draft);
head branch not `dependabot/**` or `release-please--**`; actor not
`dependabot[bot]` / `github-actions[bot]`; the diff touches `frontend/**`.
Concurrency group `preview-dev` with cancel-in-progress, so a new push
supersedes an in-flight RC deploy. The workflow comments on the PR with the
RC version that is live on dev.

Security: RC deploys use `pull_request` — **never `pull_request_target`**
(see `supply_chain_hardening.md`). Same-repo PRs may use the `dev`
Environment's OIDC role; fork PRs receive no secrets and simply can't deploy.

## Current state (2026-09-27)

Already in place:

- `RaePortfolioProd` stack defined in `infrastructure/bin/infrastructure.ts`:
  `micro_3_0` LightSail, retained S3 buckets, `api.<domain>` / `media.<domain>`,
  its own contact-form Lambda + HTTP API, `github-deploy-prod` OIDC role
  scoped to GitHub Environment `prod`, Route 53 records for apex / `www` / `api`.
- Frontend `production` config → `https://api.rae-dev.com`; `pnpm build:prod`.
- WordPress CORS allowlists `https://rae-dev.com`.
- release-please → tag → `deploy-frontend.yml` (dev) works end to end.
- `wordpress/scripts/seed.sh` can seed a remote Bitnami LightSail WP over SSH
  (idempotent, upserts by slug).

Gaps:

1. `rae-dev.com` A → Vercel (`76.76.21.21`); `www` CNAME → Vercel. The prod
   stack would try to create the apex record and fail on the conflict.
2. CDK prod default domain is `raeengel.dev`.
3. Prod stack never deployed: no instance, `api.rae-dev.com` doesn't resolve,
   no prod content or media (incl. the 8 album covers).
4. Certificate: must cover apex **and** `*.rae-dev.com` (wildcard alone does
   not cover the apex). Reported as already the case — confirm in Phase 1.
5. `deploy-frontend.yml` is dev-only (hard-coded bucket, distribution, build
   script, smoke URL).
6. Cover-art URLs in `songs.ts` hard-coded to `api-dev.rae-dev.com`.
7. `production.contactApiUrl` is empty pending the prod stack output.
8. reCAPTCHA v3 key must list `rae-dev.com` in its allowed domains.

## Phase 0 — code & pipeline prep (branch `feature/production-deployment`)

- ✅ `PROD_DOMAIN` default → `rae-dev.com` (README / DEPLOYMENT.md updated).
- ✅ Stack prop `manageApexDns` (env `PROD_MANAGE_APEX_DNS`, default on): when
  off, the prod stack creates `api` / `media` records but **not** apex or
  `www`, so it can be deployed while Vercel still owns those names. Prod
  stack now covered by CDK assertion tests.
- ✅ Cover-art base URL derived from the environment's `wpApiBase` (local dev
  keeps pointing at dev's media library, which is where the files live).
- ✅ `deploy-frontend.yml` parameterized by environment: reusable workflow
  takes `environment` (`dev` | `prod`) and reads bucket / distribution /
  site URL from that Environment's variables. Since the build/deploy split
  (#341) it has a credential-free `build` job and a `deploy` job that runs no
  project code; the build script comes from the environment name (dev ->
  `build:dev`, prod -> `build:prod`), so `BUILD_TARGET` is no longer read.
  Prod now builds before approval; only the deploy job waits.
- ✅ `release-please.yml`: on tag → deploy to `dev`, then `prod` (the
  Environment's required-reviewer rule is the gate).
- ✅ New `preview.yml`: RC build + deploy to dev on qualifying PRs, with the
  version stamp and sticky PR comment described above.
- ✅ RC version stamping: `APP_VERSION_SUFFIX` build env → `__APP_VERSION__`
  = `<package version>-rc.<PR#>.<sha7>` (shows in the footer badge).
- ✅ `supply_chain_hardening.md` §2.7: preview workflow trigger rules and the
  Environment-scoped OIDC roles.

**⚠️ Ordering note:** `deploy-frontend.yml` now reads its targets from
Environment variables. Until the `dev` Environment has `S3_BUCKET`,
`CLOUDFRONT_DISTRIBUTION_ID`, `SITE_URL`, `BUILD_TARGET` set (Phase 1), the
next tag would fail to deploy to dev. Set them **before** merging this
branch.

## Phase 1 — stand up prod (needs `aws sso login --profile rae_dev`)

- ✅ ACM cert `da62c8c8-…` SANs: `rae-dev.com`, `*.rae-dev.com` (same cert as
  dev). `infrastructure/.env` created locally (gitignored). CDK bootstrap
  upgraded v25 → v32 so change-set validation errors are readable.
- ✅ `cdk deploy RaePortfolioProd` with `PROD_DOMAIN=rae-dev.com` and
  `PROD_MANAGE_APEX_DNS=false` — succeeded on the 6th attempt after the
  prod-only fixes listed under "Open items / risks".
- ✅ Stack outputs (2026-09-27):

  | Output | Value |
  |---|---|
  | `GithubDeployRoleArn` | `arn:aws:iam::233416806179:role/rae-portfolio-github-deploy-prod` |
  | `WebsiteBucketName` | `rae-portfolio-prod-233416806179` |
  | `FrontendDistributionId` | `E3T2EFYDWBXP0` |
  | `FrontendDistributionDomainName` | `d5d2mv203pdq9.cloudfront.net` |
  | `ContactApiUrl` | `https://9h15swpj41.execute-api.us-east-1.amazonaws.com/contact` |
  | `WordPressPublicIP` | `100.52.156.202` |
  | `WordPressInstanceName` | `rae-portfolio-wp-prod` |
  | `WordPressDistributionId` | `EGRZJN8Q3MIWO` |
  | `MediaBucketName` | `rae-portfolio-media-prod-233416806179` |
  | `MediaUploaderUserName` | `rae-portfolio-media-uploader-prod` |

- ✅ GitHub Environment `prod` (required reviewer set): secret
  `AWS_DEPLOY_ROLE_ARN` = `GithubDeployRoleArn` above; variables
  `S3_BUCKET=rae-portfolio-prod-233416806179`,
  `CLOUDFRONT_DISTRIBUTION_ID=E3T2EFYDWBXP0`, `SITE_URL=https://rae-dev.com`,
  `BUILD_TARGET=prod`. **Note for Phase 3:** `SITE_URL` drives the smoke
  test and still points at Vercel until cutover — set it temporarily to
  `https://d5d2mv203pdq9.cloudfront.net` for the first prod frontend deploy,
  then back to `https://rae-dev.com` at Phase 4.
- ✅ GitHub Environment `dev`: variables set.
- ✅ `production.contactApiUrl` ← `ContactApiUrl` output.

### Phase 1b — Bitnami blueprint deprecation (found 2026-09-27)

Bitnami-packaged Lightsail blueprints stopped receiving updates on
2026-05-19 and can't be used to create instances after **2026-11-19**
(existing instances keep running; snapshots of them can still be restored).
The CDK pinned `blueprintId: 'wordpress'` (Bitnami), so any future prod
instance replacement would have failed after that date — and its user-data
setup script was Bitnami-shaped throughout.

Also discovered: that script never ran on the prod instance. Lightsail wraps
user-data in a `#!/bin/sh` prelude, so it executed under dash and died on
`set -o pipefail` (exit 2, 0.6 s in). Prod's `wp-config.php` was untouched.

- ✅ Probed a throwaway `wordpress_ls_1_0` instance (deleted after) to learn
  the layout: Debian 12, user `admin`, WordPress at `/var/www/html` with
  `wp-config.php` at `/var/www/` (`admin:www-data`, 0440), systemd
  `apache2` + `mariadb`, wp-cli 2.12 at `/usr/local/bin/wp`, credentials in
  `~/application_credentials`, **IMDSv2 only**, **port 22 restricted to
  Lightsail ranges by default**.
- ✅ Stack: `wordpressBlueprintId` prop (default `wordpress_ls_1_0`; dev
  explicitly pinned to `wordpress`). Explicit firewall (22/80/443; narrowed on 2026-12-02, see "Instance firewall and origin lock" in the deployment guide). Setup
  script rewritten: written to disk and run with `bash`; detects both
  layouts; waits on `wp core is-installed` instead of a blind sleep; IMDSv2;
  removes the image's HTTP_HOST-derived `WP_HOME`/`WP_SITEURL` before
  defining the canonical HTTPS ones; `php -l` validates the result.
- ✅ `seed.sh prod` target (`PROD_SSH_HOST=admin@<ip>`, `sudo -u admin wp`).
- ✅ Redeploy prod → instance replaced (`rae-portfolio-wp-prod-ls10`), static
  IP moved, old Bitnami instance deleted. Verified via CloudFront:
  `health-check.php` → `urls_correctly_configured: true`, REST 200,
  `/wp-admin/` → 302 to the https login.

  Replacing the instance surfaced four more prod-only defects, all fixed in
  code (the first replacement needed the setup script re-run by hand):
  - CloudFormation can't replace a custom-named resource → the instance
    name now carries the blueprint generation (`-ls10`).
  - The static-IP Lambda refused an IP "already attached" (to the old
    instance) → it now moves it.
  - The setup script died twice on the new image: `wp` missing from
    cloud-init's PATH, then `systemctl reload apache2` before Apache was up.
    Both fixed; the image's HTTP→HTTPS vhost redirect is disabled (CloudFront
    terminates TLS and reaches the origin over HTTP).
  - **Custom resources could never fail a deploy**: the handlers sent their
    own CloudFormation response and swallowed errors, so the CDK Provider
    framework's SUCCESS overwrote their FAILED. Both handlers now follow the
    framework contract (return / throw). A failed health check now fails the
    stack, as it should.
- ⬜ Fresh-boot verification: throwaway instance launched with the exact
  synthesized user-data must reach a healthy `health-check.php` unattended.
  Still open after the dev migration — attempt 4 needed one manual unblock —
  but the deadlock fix below should make the next replacement pass clean.
- ✅ **Dev migration (done 2026-10-24,** prompted by the critical PHP CVEs
  2026-109618/19 — the Bitnami image was stuck on vulnerable PHP 8.2.28
  with no update channel): snapshot
  (`rae-portfolio-wp-dev-pre-ls10-migration-20261024`), pin dropped,
  instance + DB replaced (`rae-portfolio-wp-dev-ls10`, now PHP 8.2.35 with
  unattended-upgrades). Dev content replaced with a **prod clone** rather
  than reseeding: `wp db export | wp db import`, URL search-replace
  (api/media/apex → dev equivalents, bucket prod → dev), uploads + theme +
  plugins tar-piped from prod, prod media bucket synced into the dev bucket
  at identical keys. `seed.sh` dev defaults and
  TROUBLESHOOTING_QUICK_REFERENCE.md updated to the new layout.

  Took four deploy attempts; what they taught, all fixed in code:
  - **The image installs WordPress via a cloud-init `runcmd`, which runs
    AFTER user-data scripts in the same run-parts pass.** Running the setup
    script inline therefore deadlocks cloud-init and WordPress never
    installs — this is also why prod's first boot never worked unattended.
    The script is now launched detached (`systemd-run --unit=rae-wp-setup`).
  - The health gate was a single Lambda invocation (≤15 min hard cap),
    too short for this image's first boot. It's now the Provider
    framework's `isComplete` pattern: a one-shot probe Lambda polled every
    30 s with a 30-min budget.
  - `nano_3_0` (512 MB) cannot reliably finish the image's first-boot
    provisioning (one marginal boot, one wedged instance, one 30+ min).
    Dev now runs `micro_3_0` like prod ($5 → $7/month).
  - The setup script's own wait loop went 10 → 25 min.

## Phase 2 — populate prod WordPress

- ⬜ First-run WordPress setup on the prod instance: default admin is
  `user`, password in `~/application_credentials` (SSH as `admin`). Create
  the real admin, drop/rotate `user`; permalinks as required by the API's
  `?rest_route=` convention; deploy + activate the `rae-portfolio` theme
  (see AWS_DEPLOYMENT_GUIDE "WordPress Theme Deploys"; done by rsync at the time, now automated)
  and the `rewrite-uploads-to-cdn.php` mu-plugin.
- ✅ Theme `rae-portfolio` + `rewrite-uploads-to-cdn` mu-plugin deployed and
  active; the image's bundled plugins (Jetpack etc.) removed; WP Offload
  Media + WPS Hide Login installed to match dev.
- ✅ Settings copied dev → prod: `rae_recaptcha_settings` (machine to
  machine), `whl_page`, site name, permalink structure.
  ⬜ Still to confirm: `rae-dev.com` is listed on the reCAPTCHA key's
  domains (Google admin console). WP Offload Media is installed but — as on
  dev — not configured with credentials; media is served from the
  instance. Social links: none on dev either.
- ✅ Content: `seed.sh prod` → 10 resume, 119 skills, 12 software
  projects, 24 media projects (matches dev).
- ✅ Media: 8 covers (+ thumbnails) copied to the same
  `/wp-content/uploads/2026/09/` path and registered.
- ✅ Health: every REST endpoint returns the same counts as dev; cover URL
  200 `image/webp`; `Access-Control-Allow-Origin: https://rae-dev.com`.
- ⬜ Admin login (you): `ssh -i ~/.ssh/lightsail-rae-dev.pem admin@100.52.156.202 cat application_credentials`
  → log in at `https://api.rae-dev.com/<whl_page>` as `user`, create your
  own admin, change/remove `user`.

## Phase 3 — verify prod without touching public DNS

- ⬜ Deploy the current release tag to prod via the parameterized workflow
  (manual dispatch → approval).
- ⬜ Test against the CloudFront domain (`FrontendDistributionDomainName`)
  and/or a hosts-file override for `rae-dev.com`: turntable end to end
  (covers, labels, playback), contact form + reCAPTCHA, resume / projects /
  media pages, theme switching, 404 routing.

## Phase 4 — cutover

Pre-cutover:

- ✅ `www.<domain>` added to the prod frontend distribution's alternate
  domain names (the stack creates the `www` CNAME; CloudFront 403s
  hostnames it doesn't list). Verified with `--resolve` pinned to
  CloudFront: both `rae-dev.com` and `www.rae-dev.com` serve the site.
- ✅ `unattended-upgrades` installed and enabled on the prod instance
  (Debian security origin; daily). PHP stays on Debian 12's packaged 8.2,
  which Debian patches past PHP's own Dec-2026 upstream date. **Not** added
  to the CDK user-data script yet: changing `UserData` on
  `AWS::Lightsail::Instance` forces a replacement, which would wipe the
  seeded content. Add it to the script with the dev migration, when a
  replacement is planned.
- ✅ `rae-dev.com` confirmed on the reCAPTCHA key's allowed domains.

Cutover — **done 2026-09-27 ~21:00 UTC**:

- ✅ Vercel apex A (`76.76.21.21`) and `www` CNAME deleted from Route 53
  (backup of the records kept locally for rollback).
- ✅ Prod redeployed with `PROD_MANAGE_APEX_DNS=true` → `FrontendAliasRecord`
  + `WwwRecord` created. Public resolvers answer CloudFront within minutes.
- ✅ `prod` Environment `SITE_URL` restored to `https://rae-dev.com`.
- ✅ Verified externally: `https://rae-dev.com` and `https://www.rae-dev.com`
  → 200 from CloudFront/S3, `http://` → 301 to https, ACM cert
  `CN=rae-dev.com` valid to 2027-01-25.
- ⬜ Keep the Vercel project alive but unlinked for ~1 week; then delete it.

Original step list:

- ⬜ Delete the manual apex A and `www` CNAME records in Route 53.
- ⬜ Redeploy prod with `PROD_MANAGE_APEX_DNS=true` → Route 53 ALIAS records
  to CloudFront.
- ⬜ Verify from outside (fresh DNS, mobile network), watch CloudFront /
  Lambda logs for the first hour.
- ⬜ Keep the Vercel project alive but unlinked for ~1 week; then delete it.

## Phase 5 — steady state

- Release: merge feature PR → merge release PR (one CI approval click) → tag
  auto-deploys to dev → approve `prod` → same artifact ships.
- Hotfix: `workflow_dispatch` the deploy workflow with a tag/SHA and the
  target environment; prod still requires the approval.
- Dependabot: never touches dev or prod on its own. CI only.

## Open items / risks

- **Prod-only bugs found on first deploy (all fixed in code)**: duplicate
  CORS origin when `frontendFqdn` equals the apex; `github-deploy-prod` role
  name already taken by another project; lambdas zipped from source without
  compiled JS (now esbuild-bundled `NodejsFunction`s). Dev never hit these
  because its names differ and it was deployed from a machine that had the
  compiled lambda output lying around.
- **Deploy role naming**: the account also hosts `rae004/ai-security-digest`,
  which owns the bare `github-deploy-prod` role. This project's prod role is
  therefore `rae-portfolio-github-deploy-prod`. Dev still uses the legacy
  `github-deploy-dev`; renaming it to `rae-portfolio-github-deploy-dev` is a
  deliberate follow-up (deploy dev stack → update the `dev` Environment's
  `AWS_DEPLOY_ROLE_ARN` → verify a dev deploy) so it can't break releases.

- **DNS conflict at cutover** is the one step that can't be rehearsed; the
  `manageApexDns` flag keeps everything else deployable ahead of time.
- **Media path parity**: prod must serve covers at the same
  `/wp-content/uploads/2026/09/` path or `songs.ts` needs per-file URLs from
  the media API (the eventual state anyway).
- **Shared preview environment**: RC deploys are last-push-wins on dev. Fine
  for a solo repo; per-PR previews (`pr-<n>.dev.rae-dev.com`) are a later
  option if ever needed.
