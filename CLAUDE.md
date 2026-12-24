# Claude Memory - Rae Dev Portfolio 2026

## Project Overview
Modern portfolio website for Robert Engel showcasing career journey from music industry to cloud engineering. Headless WordPress backend with React frontend, deployed on AWS infrastructure.

## Current Status: ✅ ALL FEATURES COMPLETE + 🛡️ reCAPTCHA v3 PROTECTION + 🎨 DYNAMIC THEMING + 🚀 PRODUCTION READY
- **Frontend**: React + TypeScript + Vite + TanStack Router + DaisyUI ✅
- **Backend**: WordPress CMS with custom post types + REST API ✅  
- **Infrastructure**: AWS CDK + CloudFront + ACM SSL + LightSail ✅
- **Integration**: Full end-to-end data flow working ✅
- **Custom Features**: Skills system, employment dates, dynamic content ✅
- **Resume Detail Pages**: Complete with skill relationships ✅
- **🛡️ Security**: Google reCAPTCHA v3 protection (v3-only, no v2 challenge) ✅ 
- **🎨 Social Links**: Configurable social media integration ✅
- **🌟 Dynamic Theming**: reCAPTCHA badges adapt to DaisyUI theme changes in real-time ✅
- **🧹 Code Quality**: Modern ES6+ standards with comprehensive TypeScript integration ✅

## Architecture
- **Frontend**: `https://dev.rae-dev.com` → CloudFront → S3
- **WordPress**: `https://api-dev.rae-dev.com` → CloudFront → LightSail HTTP  
- **SSL**: ACM wildcard certificate (`*.rae-dev.com`)
- **DNS**: Route 53 ALIAS records
- **Development**: Docker Compose (WordPress + MySQL + phpMyAdmin)

## Technology Stack
- **React**: 19.1.1 + TypeScript + Vite 7.1.7
- **Routing**: TanStack Router 1.132.41 with route generation
- **Styling**: Tailwind CSS 3.4.18 + DaisyUI 4.12.24 (CRITICAL: v4.x only, v5.x broken)
- **State**: TanStack Query 5.90.2 + React Query Devtools
- **WordPress**: 7.1.x (dev and prod were 7.1.5 on 2026-12-11; minor and security releases install themselves, so read the real version with `wp core version`) + MySQL 8.0 + WP-CLI 2.8.1
- **Infrastructure**: AWS CDK v2 + CloudFront + ACM + Route 53 + LightSail
- **Package Manager**: PNPM v8.6.0+

## Directory Structure
```
├── frontend/             # React TypeScript application ✅
│   ├── src/
│   │   ├── lib/queryClient.ts          # TanStack Query config
│   │   ├── services/
│   │   │   └── wordpress.ts            # WordPress API service
│   │   ├── hooks/
│   │   │   ├── useWordPress.ts         # React Query hooks
│   │   │   └── useReCaptchaForm.ts     # reCAPTCHA form hooks ✅
│   │   ├── types/wordpress.ts          # WordPress API types
│   │   ├── components/                 # SkillPill, SkillsGroup, etc.
│   │   │   ├── SocialLinks.tsx         # Social media links ✅
│   │   │   └── ReCaptchaGate.tsx       # reCAPTCHA page protection ✅
│   │   ├── pages/                      # Route components
│   │   │   ├── ContactPage.tsx         # Enhanced with reCAPTCHA ✅
│   │   │   └── BlockedPage.tsx         # Shown when reCAPTCHA score is below threshold ✅
│   │   ├── utils/recaptcha.ts          # reCAPTCHA v3 utilities (script load, theme detect, badge cleanup) ✅
│   │   ├── styles/recaptcha.css        # reCAPTCHA DaisyUI theming (still imported from main.tsx) ✅
│   │   └── config/environment.ts       # Enhanced with reCAPTCHA config ✅
├── wordpress/            # WordPress CMS ✅
│   ├── wp-content/themes/rae-portfolio/
│   │   ├── functions.php                       # Bootstraps theme loader (modular)
│   │   ├── includes/                           # Modular theme components (all classes prefixed `class-rae-*`)
│   │   │   ├── class-rae-theme-loader.php      # Auto-loads all components
│   │   │   ├── admin/
│   │   │   │   ├── class-rae-social-links-options.php # Social links admin ✅
│   │   │   │   ├── class-rae-recaptcha-options.php    # reCAPTCHA admin ✅
│   │   │   │   ├── class-rae-meta-boxes.php           # Loads admin meta boxes
│   │   │   │   └── meta-boxes/                        # Per-post-type meta boxes
│   │   │   ├── api/
│   │   │   │   ├── class-rae-api-base.php             # Shared REST controller base
│   │   │   │   ├── class-rae-resume-api.php
│   │   │   │   ├── class-rae-skills-api.php
│   │   │   │   ├── class-rae-software-projects-api.php
│   │   │   │   ├── class-rae-media-projects-api.php
│   │   │   │   ├── class-rae-social-links-api.php     # Social links REST API ✅
│   │   │   │   └── class-rae-recaptcha-api.php        # reCAPTCHA REST API ✅
│   │   │   ├── post-types/                            # Resume / Skills / Software / Media post type registrations
│   │   │   ├── theme/                                 # class-rae-theme-setup.php, class-rae-cors-handler.php
│   │   │   └── utilities/                             # Date formatter, meta utilities, related-skill provider
│   │   ├── composer.json / composer.lock              # PHPCS dev dependencies
│   │   ├── ruleset.xml                                # WP Coding Standards ruleset
│   │   └── style.css, index.php
│   └── wp-config.php
├── infrastructure/       # AWS CDK code ✅
│   ├── lib/rae-portfolio-stack.ts      # Main stack
│   └── lambda/                         # LightSail automation
├── docker-compose.yml    # Local WordPress stack ✅
├── Dockerfile.wordpress  # Custom WordPress container ✅
└── documentation/        # Project documentation ✅
    ├── frontend.md, wordpress.md, infrastructure.md   # What is built, one file per part
    ├── caching.md                                     # Every cache layer, its lifetime, what clears it
    ├── release_flow.md, AWS_DEPLOYMENT_GUIDE.md       # How it ships; procedures
    └── archive/                                       # Plans for features that shipped (history only)
```

## WordPress Custom Post Types & REST API
- **Resume Items**: `/wp/v2/resume` (with employment dates). Resume, software and media detail pages use the item's slug in the URL (`/media/<slug>`); the single-item endpoints take an ID or a slug, and old IDs/slugs redirect. Changing one: `documentation/wordpress.md` → "Changing a detail page URL"
- **Software Projects**: `/wp/v2/software-projects`
- **Media Projects**: `/wp/v2/media-projects`
- **📷 Photo Collections**: `/wp/v2/photo-collections` (lean: title, cover, photo_count; `?slug=`) and `/wp/v2/photo-collections/<id>/photos` (paginated, totals in the body)
- **Skills**: `/wp/v2/skills` (with categories and grouping)
- **Blog Posts**: `/wp/v2/posts`
- **🔗 Social Links**: `/wp/v2/social-links` (configurable social media links) ✅
- **🛡️ reCAPTCHA**: `/wp/v2/recaptcha/status`, `/wp/v2/recaptcha/verify` ✅
- **Anonymous allow-list**: an anonymous request sees only the routes above (`RAE_Public_Surface::PUBLIC_ROUTES` in `includes/theme/class-rae-public-surface.php`); everything else in the REST API, WordPress's own media endpoint included, answers 404 unless signed in. **A new public endpoint must be added to that list**; `php wordpress/scripts/test-public-surface.php` fails if a theme endpoint is missing from it.

## Critical Technical Decisions
1. **DaisyUI v4.12.24**: MUST stay on v4.x - v5.x breaks themes
2. **WordPress API**: Query parameter format `/?rest_route=` (no pretty permalinks)
3. **Environment Management**: Vite define-based system (no .env files)
4. **Classic Editor**: Disabled Block Editor to prevent 404 errors on custom post types
5. **CORS**: Two-layer protection (WordPress + CloudFront response headers)
6. **CloudFront Origins**: Uses nip.io for IP-to-domain resolution
7. **No ACF**: Native WordPress features only (ACF caused 500 errors)
8. **🛡️ reCAPTCHA v3**: Simplified v3-only system with direct blocking for low scores ✅
9. **🔗 Social Links**: WordPress admin configurable with platform auto-detection ✅
10. **🎨 JavaScript Standard**: ES6+ only (const/let, no var keyword usage) ✅
11. **🧹 Code Quality**: Clean, simplified implementation with light theme only ✅
12. **📋 PHPCS Compliance**: WordPress Coding Standards compliance achieved (335+ → ~75 violations) ✅
13. **Supply chain hardening**: pnpm 11 + Corepack integrity pin + 7-day install cooldown + SHA-pinned GitHub Actions + `pnpm-workspace.yaml` `allowBuilds` allowlist (frontend: esbuild only) + lockfile-only commit guard via `.githooks/pre-commit`. Full posture in `documentation/supply_chain_hardening.md`. **Never introduce a workflow using `pull_request_target` without explicit security review** — that trigger was the vector for the TanStack 2026-05-11 npm compromise (it grants write tokens to workflows running unreviewed PR code).

## Key Configurations

### Environment Variables (infrastructure/.env)
```bash
DEV_CERTIFICATE_ARN=arn:aws:acm:us-east-1:233416806179:certificate/da62c8c8-1aa9-4e36-8995-735e93c827f6
DEV_DOMAIN=rae-dev.com
CDK_DEFAULT_ACCOUNT=233416806179
CDK_DEFAULT_REGION=us-east-1
```

### Build Scripts (frontend/package.json)
```bash
pnpm dev              # Local development (localhost:8080)
pnpm build:dev        # AWS development (api-dev.rae-dev.com)
pnpm build:prod       # AWS production (api.rae-dev.com)
```

### Critical Dependencies
```json
"daisyui": "4.12.24",                    // MUST stay v4.x
"tailwindcss": "^3.4.18",
"@tanstack/react-query": "^5.90.2",
"@tanstack/react-router": "^1.132.41"
```

## Development Commands

### Start Full Stack
```bash
# WordPress backend
docker-compose up -d

# React frontend  
cd frontend
pnpm install && pnpm dev
```

### Accessibility scan
- `cd frontend && pnpm test:a11y` runs axe-core on every page type and theme against recorded API fixtures (no live API, no external requests); CI job `Accessibility scan (axe)` fails on any violation. No local Chrome: use the Docker variant in `frontend/README.md` → "Accessibility scan". Re-record fixtures with `pnpm test:a11y:record`.

### Access Points
- **React App**: http://localhost:5173
- **WordPress Admin**: http://localhost:8080/wp-admin (admin/admin123456)
- **phpMyAdmin**: http://localhost:8081
- **WordPress API**: http://localhost:8080/?rest_route=/wp/v2/
- **🔗 Social Links Admin**: Settings → Social Links
- **🛡️ reCAPTCHA Admin**: Settings → Google reCAPTCHA v3 options

### AWS Deployment
```bash
# Build for development environment
cd frontend && pnpm build:dev
aws sso login                                   # default profile; no --profile flag
cd ../infrastructure && pnpm install && pnpm cdk deploy RaePortfolioDev

# Verify deployment
curl -I https://api-dev.rae-dev.com/wp-admin/
curl -I https://dev.rae-dev.com
```

### Frontend Deploys (build/deploy split)
- `.github/workflows/deploy-frontend.yml` has two jobs: `build` (installs and builds; no Environment, no AWS credentials) and `deploy` (Environment + OIDC role; no checkout, no install; verifies a SHA-256 tree digest of the downloaded `dist/`, then syncs). The build script comes from the environment name (dev -> `build:dev`, prod -> `build:prod`); the `BUILD_TARGET` variable is no longer read. Prod builds before approval and only the deploy job waits.

### WordPress Theme Deploys
- **Automated through SSM Run Command** (`.github/workflows/deploy-theme.yml`): a PR touching the theme deploys to dev; a release deploys to dev then prod. No SSH from CI.
- The instance runs `wordpress/scripts/deploy-theme.sh` (lint → symlink swap → Apache reload → REST smoke test → rollback on failure). The script is embedded in the SSM document by CDK, so **changing it needs a `cdk deploy`**.
- Live theme is a symlink: `wp-content/themes/rae-portfolio` → `wp-content/theme-releases/rae-portfolio/<build>`. Never `rsync --delete` into it.
- Dev (2026-11-29) and prod (2026-11-30) are both set up. A new instance needs `wordpress/scripts/register-ssm.sh <env>`, the two `THEME_*` variables on its GitHub Environment, and for prod the repo variable `THEME_DEPLOY_PROD=true`.
- Instances use Apache `php_module` (no php-fpm); `aws ssm` calls need `--region us-east-1`.
- Full procedure and break-glass manual deploy: `documentation/AWS_DEPLOYMENT_GUIDE.md` → "WordPress Theme Deploys".

### wp-admin login (two-factor)
- wp-admin on dev and prod needs a password plus an authenticator-app code (plugin **WP 2FA**, free; enforced for all users; email codes off because the site sends no mail). The only account is the administrator `rae004`.
- The plugin's encryption key is the constant `WP2FA_ENCRYPT_KEY` in each server's `wp-config.php` (added by hand, not backed up, one per server). Never make `wp-config.php` writable for the plugin.
- **Locked out**: `sudo -u www-data -H wp --path=/var/www/html plugin deactivate wp-2fa` over SSH or SSM gives password-only login back; enrollments are kept.
- Plugins live on the servers, not in the repo: run `wp plugin install/update` as `www-data`, or updates fail later.
- **Automatic updates**: WordPress core minor/security releases on dev and prod; plugin WP 2FA on dev and prod; the other plugins (WP Offload Media, WPS Hide Login) on dev only, so prod gets them by hand after dev has run them. Core major versions are manual. Policy, how to check, and what to do after a bad update: `documentation/AWS_DEPLOYMENT_GUIDE.md` → "Automatic updates".
- Settings, setup for a new server, and recovery: `documentation/AWS_DEPLOYMENT_GUIDE.md` → "Two-factor login for wp-admin (WP 2FA)" and "Installing and updating WordPress plugins".

### Instance firewall and origin lock
- **SSH (22)** is open only to the addresses in `SSH_ALLOWED_CIDRS` in `infrastructure/.env`. If it is unset, the next `cdk deploy` **closes SSH**. A changed IP is fixed by updating the variable and deploying; no SSH needed.
- **HTTP (80)** is open at the firewall, but Apache refuses requests without the `X-Origin-Verify` secret CloudFront adds (SSM parameter `/rae-portfolio/<env>/origin-verify-secret`). Exempt: requests from the instance itself and `/health-check.php`.
- **443** is closed on purpose.
- The Apache rule is installed by `wordpress/scripts/configure-instance-remote.sh`, not by user-data. Order for a rollout or a secret rotation: `origin-secret.sh` → `cdk deploy` → apply the configuration.
- **Applied from CI through SSM** (`.github/workflows/configure-instance.yml`, run on every release: dev, then prod after approval; or by hand). CDK embeds the script in the document `rae-portfolio-configure-instance-<env>`, so **a script change needs `cdk deploy` before the job can apply it** (until then it fails with an out-of-date message). The instance reads the origin-verify secret itself; it records `/var/lib/rae-portfolio/instance-config` (sha256, commit, time). Per environment: GitHub Environment variable `INSTANCE_CONFIG_DOCUMENT`. `configure-instance.sh` is now the SSH break-glass wrapper (also does the checks from outside). Details: `documentation/AWS_DEPLOYMENT_GUIDE.md` → "Server settings through SSM".
- The same script (`configure-instance-remote.sh`) also hardens Apache (`zz-rae-hardening.conf`): no directory listings, `xmlrpc.php` / `readme.html` / `license.txt` refused, no version in the `Server` header. A new instance needs the script run once.
- Full procedure: `documentation/AWS_DEPLOYMENT_GUIDE.md` → "Instance firewall and origin lock".

### App routes and the 404 status (frontend distribution)
- A CloudFront Function rewrites known page URLs to `/index.html` (200); the 403/404 error responses return the app shell with status **404**. The page list is `APP_ROUTE_PATTERNS` in `infrastructure/lib/app-routes.ts`. **Adding a page means adding it there and running `cdk deploy`**; `infrastructure/test/app-routes.test.ts` fails when the list and `frontend/src/routes` disagree. See `documentation/AWS_DEPLOYMENT_GUIDE.md` → "App routes and the 404 status".

### REST API through CloudFront (compression and a 3-minute cache)
- The frontend calls WordPress at `/?rest_route=...`. On the WordPress distribution that is the behaviour for path `/`; wp-admin, `/wp-json/` and `/wp-content/` use other behaviours.
- **Compressed and cached for 3 minutes**: cache policy `rae-portfolio-wp-api-<env>` has TTLs of 0/180/180 s with gzip and Brotli on. Only GET/HEAD are cached; a 404 is kept 10 s. CloudFront only compresses a response that has `Content-Length`, which the theme sends (`RAE_REST_Content_Length`).
- **Anonymous only**: no cookies reach WordPress on this path and `Authorization` is removed on GET/HEAD. Never attach an origin request policy that forwards them; the CDK tests fail if one is added.
- **CORS for this path is set by CloudFront** (`rae-portfolio-api-cors-policy-<env>`, overrides WordPress). A browser origin that is not in the list gets no CORS header, so a local preview must run on `localhost:5173`.
- **Purge on save**: saving published content makes the theme (`RAE_Cache_Purge`, AWS PHP SDK via Composer) invalidate `/*` on the WordPress distribution, so an edit shows in about 20 seconds. Needs the purge-only IAM user's key as three `RAE_CACHE_PURGE_*` constants in `wp-config.php` on each instance; setup in `documentation/AWS_DEPLOYMENT_GUIDE.md` → "Purge on save".
- **Without it, edits take up to 3 minutes to show** for a new visitor (about 8 at worst for a browser that already has the data). To show one at once, invalidate `/*` on the WordPress distribution; see `documentation/AWS_DEPLOYMENT_GUIDE.md` → "REST API behaviour". Design and results: `documentation/archive/api_caching_plan.md`.

### Infrastructure diff on pull requests
- `.github/workflows/infra-diff.yml` writes a `cdk diff` of both stacks to the job summary for PRs touching `infrastructure/**` (and the two embedded scripts). Read-only role `rae-portfolio-github-infra-diff` (dev stack output `GithubInfraDiffRoleArn`) may only `cloudformation:GetTemplate`; never add `DescribeStacks` (it resolves the origin-verify secret). The job that runs PR code has no AWS credentials.
- Needs one-time GitHub setup (Environment `infra-diff` with variable `AWS_DIFF_ROLE_ARN`, repository variables for the CDK config, repository secret `SSH_ALLOWED_CIDRS`); until then it only prints a notice. Parsing and scrubbing live in `infrastructure/scripts/infra-diff-report.mjs` (tests run in the CDK tests job). Details: `documentation/AWS_DEPLOYMENT_GUIDE.md` -> "Infrastructure diff on pull requests".

### Release flow
- The whole flow from pull request to prod (what runs, in what order, where approvals are needed) is on one page: `documentation/release_flow.md`.

### Infrastructure deploys from main
- **Part of the release** (`release.yml`): `infra-plan` checks whether each stack differs from what is deployed; a stack that differs gets `cdk deploy` first in its environment (dev automatic, prod after the `infra-prod` reviewer, then the usual `prod` approval for the rest). `infra-deploy.yml` is the manual run of the same thing.
- **A PR that changes the deployed infrastructure needs a `fix:` / `feat:` / `perf:` title**, or nothing deploys it; the PR's `cdk diff` job fails otherwise.
- A change set that removes or replaces (or may replace) a resource is **never executed in CI**; the job fails and the deploy is run by hand. Details and the by-hand commands: `documentation/AWS_DEPLOYMENT_GUIDE.md` → "Infrastructure deploys from main".
- Roles `rae-portfolio-github-infra-deploy-{dev,prod}` (dev stack) trust only the Environments `infra-dev` / `infra-prod`, which must stay limited to the `main` branch. Never add a `pull_request` trigger to these workflows.
- Synthesize into the default `cdk.out`: another output folder changes every Lambda asset hash.

### WordPress Management
```bash
# WP-CLI commands
docker exec rae-portfolio-wp wp theme list --allow-root
docker exec rae-portfolio-wp wp post list --post_type=resume --allow-root
docker exec rae-portfolio-wp wp post create --post_type=skill --post_title="React" --allow-root

# Test API endpoints
curl -s "http://localhost:8080/?rest_route=/wp/v2/skills" | jq
curl -s "http://localhost:8080/?rest_route=/wp/v2/social-links" | jq
curl -s "http://localhost:8080/?rest_route=/wp/v2/recaptcha/status" | jq
```

## Current Infrastructure State
- **Static IP**: 44.216.72.226 (static IP name `rae-portfolio-wp-ip-dev`; dev instance `rae-portfolio-wp-dev-ls10`, Lightsail-packaged `wordpress_ls_1_0` blueprint, micro_3_0, Debian, PHP from apt with unattended-upgrades — migrated off Bitnami 2026-10-24; SSH `admin@`, WP root `/var/www/html`)
- **Prod**: `rae-portfolio-wp-prod-ls10` at 100.52.156.202 (`api.rae-dev.com`), same blueprint; dev's WordPress data is a URL-rewritten clone of prod (2026-10-24)
- **WordPress HTTPS**: https://api-dev.rae-dev.com/wp-admin/ ✅
- **Frontend HTTPS**: https://dev.rae-dev.com ✅
- **CloudFront Distributions**: Frontend + WordPress both deployed ✅
- **SSL Certificate**: Wildcard `*.rae-dev.com` attached ✅

## Special Features Implemented

### Skills System ✅ Complete
- **WordPress Admin**: Category + skill autocomplete with visual feedback
- **REST API**: `/wp/v2/skills` with skills_type and skills_value fields
- **Frontend**: Dynamic grouping with hash-based category colors
- **Components**: SkillPill, SkillsGroup with grid/inline layouts

### Resume Detail Pages with Skills ✅ Complete
- **WordPress Backend**: Resume-skills relationships with admin UI and enhanced REST API
- **Frontend**: Detail pages with breadcrumbs, skill grouping, and navigation
- **Routing**: TanStack Router nested routes with proper outlet functionality

### Employment Dates ✅ Complete
- **WordPress Admin**: Date pickers with "Currently Employed" checkbox
- **Data Storage**: Human-readable + raw formats for sorting
- **Frontend Display**: "Title - Date Range" format with chronological sorting
- **API Structure**: Complete employment_dates object in resume items

### 🔗 Social Links System ✅ Complete
- **WordPress Admin**: Settings → Social Links with add/remove/reorder functionality
- **Platform Detection**: Auto-detects LinkedIn, GitHub, Twitter, Facebook, Instagram, YouTube, Email
- **Frontend**: SocialLinks component with icon detection and conditional rendering
- **Contact Integration**: "Connect With Me" section that hides when no links configured
- **Maximum Links**: Up to 9 configurable social media links with drag-and-drop ordering

### 🛡️ Google reCAPTCHA v3 Protection ✅ Complete
- **WordPress Admin**: Settings → Google reCAPTCHA v3 options with comprehensive configuration
- **v3-Only System**: reCAPTCHA v3 invisible scoring with direct blocking for low scores
- **REST API**: `/wp/v2/recaptcha/status`, `/wp/v2/recaptcha/verify`
- **Frontend**: Complete React integration with TanStack Query and page-level protection
- **Security**: Score threshold enforcement, graceful degradation, secret key protection
- **🌟 Dynamic Theming**: Real-time badge theme switching with aggressive DOM cleanup and container recreation
- **Contact Form**: Enhanced with invisible protection and direct success/failure flow

### 🌟 Dynamic reCAPTCHA Theming ✅ Complete
- **MutationObserver**: Monitors `data-theme` attribute changes on HTML element for instant detection
- **Explicit Rendering**: Uses `render=explicit` with `grecaptcha.render()` for full theme control
- **Aggressive Cleanup**: Complete DOM cleanup of badges and iframes to force fresh rendering
- **Container Recreation**: Destroys and recreates container elements to eliminate cached styling
- **Theme Mapping**: Maps 13 DaisyUI dark themes to Google's dark theme, others to light
- **Performance**: Seamless theme switching without page reloads or visual glitches
- **Robust Error Handling**: Graceful fallbacks and comprehensive logging for debugging

### 📷 Photos (live since 2026-11-30)
- **What**: `/photos` (theme cover tiles) and `/photos/$collectionSlug` (justified wall, load-more on scroll, lightbox). Original plan (archived): `documentation/archive/photos_page_plan.md`.
- **Flag**: `FEATURES.photos` in `frontend/src/config/features.ts` is `true` everywhere. Setting it to `false` hides the nav and home-page links and redirects `/photos` home.
- **WordPress**: `photo-collection` post type (title, featured image = cover, `menu_order` = theme order; `show_in_rest` false like the others). Photos picked with `RAE_Media_Gallery_Meta_Box`, which is registered twice (media projects use `_media_project_gallery`, collections use `_photo_collection_photos`) and submits the ordered IDs as ONE comma-separated field to stay under PHP `max_input_vars`.
- **API**: `class-rae-photo-collections-api.php`. The collection response never includes the photo list; photos come a page at a time.
- **Upload privacy**: `RAE_Upload_Privacy` + `RAE_Image_Metadata_Stripper` strip EXIF/XMP/IPTC (GPS included) from every uploaded JPEG/WebP/PNG by rewriting the container, not re-encoding (instances have GD only, no Imagick). Orientation and ICC profile are kept. HEIC/HEIF/TIFF uploads are refused, and so is any JPEG/WebP/PNG whose metadata cannot be removed (fails closed: file deleted, upload reports an error).
- **Frontend**: `components/photos/` (`PhotoWall`, `PhotoImage`, `Reveal`, `CollectionTile`), `utils/photoUtils.ts` (`layoutJustifiedRows` is pure and unit tested), shared `components/Lightbox.tsx`. All motion is behind Tailwind `motion-safe:`.
- **Real photos in bulk**: `wordpress/scripts/import-photos.sh [local|dev|prod] <folder> [dry-run]` creates or updates collections from a folder holding `collections.json` plus the image files it names (format in `import-photo-collections.php`). Re-runs upload nothing twice; prod asks for confirmation.
- **Image format**: `RAE_Image_Output` writes the copies of every uploaded JPEG, PNG and AVIF as WebP at quality 75 (`image_editor_output_format` + `wp_editor_set_quality`, GD only), including a full-size WebP that the site serves as the "full" image. The uploaded file itself is kept in the bucket (metadata stripped) but not served; a WebP upload stays WebP; GIF is untouched (animation). `PHOTO_SIZES` is unchanged: URLs follow the new file names. Images uploaded before this are converted by `wordpress/scripts/reencode-photo-sizes.sh [local|dev|prod] [dry-run] [only=<id,id>]`: every image in the media library, originals untouched, old files left in place, an original that is only in the bucket is fetched to disk first, done images marked with post meta `_rae_webp_reencoded` so a re-run skips them; prod asks for confirmation. Try one image with `only=` before a full run. Measurements and the q75 choice: issue #352. Test: `php wordpress/scripts/test-image-output.php`.
- **Image sizes**: photos are offered at 300 px (WordPress `medium`), 480 px (`rae-photo-wall`, registered by the theme) and the larger WordPress sizes. Only sizes that exist as their own file are listed. `wordpress/scripts/regenerate-photo-sizes.sh [local|dev|prod] [dry-run]` creates missing sizes for photos already uploaded (adds files only, safe to re-run); run it after changing the registered sizes.
- **Fast first load**: `index.html` starts the page's first API call itself on `/photos` and `/photos/<slug>` (`frontend/src/config/earlyApi.ts`); a collection page gets the collection and its first 40 photos in one request (`?slug=<slug>&include_photos=40`). The service must build the same URL as `buildEarlyCollectionUrl`; a test checks it.
- **Sample data**: `wordpress/scripts/seed.sh [local|dev] photos` (generated placeholder images; `... photos reset` removes them; refused for prod).
- **Tests**: `php wordpress/scripts/test-strip-image-metadata.php` and `test-upload-privacy.php` (standalone, in CI); frontend tests mock `useElementWidth` because jsdom does no layout, and use `src/test/intersectionObserverMock.ts`.
- **Gotchas**: local Docker WordPress offloads uploads to the DEV media bucket; port 5173 may be taken by another local app, so check before assuming the dev server is this project.

### Environment Management ✅ Complete
- **Three Environments**: Local (localhost:8080), Development (api-dev.rae-dev.com), Production (api.rae-dev.com)
- **Build-Time Injection**: Vite define-based constants (no runtime env loading)
- **Type Safety**: Full TypeScript integration with validation
- **reCAPTCHA Config**: Environment-aware reCAPTCHA configuration (disabled in local, enabled in dev/prod)

## Critical Notes
- **DaisyUI**: NEVER upgrade to v5.x - breaks theme system completely
- **Node Version**: v18.16.0+ works, v22+ recommended for Vite 7.x
- **Container Names**: `rae-portfolio-wp`, `rae-portfolio-db`, `rae-portfolio-phpmyadmin`
- **WordPress Credentials**: admin/admin123456
- **ACF**: Removed completely - caused API 500 errors
- **Block Editor**: Disabled for custom post types to prevent 404 errors
- **CORS**: Multi-environment origins configured in functions.php + CloudFront
- **CloudFront**: Uses nip.io DNS resolution for IP-based origins
- **🎨 JavaScript Standard**: ALWAYS use const/let, NEVER use var keyword (linting enforced)
- **🔗 Social Links**: Maximum 9 links, auto-detects platform icons, drag-and-drop reordering
- **🛡️ reCAPTCHA**: v3-only scoring threshold configurable 0.1-0.9 (default 0.5), direct blocking for low scores, dynamic light/dark theming
- **🧹 Code Quality**: Simplified implementation, removed ~100 lines of theme switching complexity
- **Supply chain**: pnpm install requires 7-day cooldown (`minimumReleaseAge: 10080` in `pnpm-workspace.yaml`; pnpm 11 ignores such settings in `.npmrc`); first install of any new dep may print `ERR_PNPM_IGNORED_BUILDS` — review and only add to `allowBuilds` in `pnpm-workspace.yaml` if the package legitimately needs scripts. Bootstrap a new clone with `git config core.hooksPath .githooks` to enable the lockfile-only commit guard.

## Working Features
- ✅ All WordPress REST API endpoints responding with JSON
- ✅ React frontend loading dynamic WordPress content
- ✅ Resume page with employment dates and chronological sorting
- ✅ Skills system with dynamic categories and grouping
- ✅ Contact form with TanStack Form validation
- ✅ Error handling, loading states, and graceful fallbacks
- ✅ HTTPS on both frontend and WordPress admin
- ✅ CORS resolved for all environments
- ✅ React Query caching and devtools
- ✅ Theme switching with 29+ DaisyUI themes
- ✅ Resume detail pages with full content and skill relationships
- ✅ Dynamic routing between resume list and detail views
- ✅ Breadcrumb navigation and skill grouping
- ✅ 🔗 **Social Links System**: WordPress admin configuration with platform auto-detection
- ✅ 🔗 **Social Links Frontend**: Dynamic rendering with conditional "Connect With Me" section
- ✅ 🛡️ **reCAPTCHA v3 Protection**: Invisible scoring with WordPress admin configuration
- ✅ 🛡️ **Direct Blocking System**: Low-score users redirected to blocked page
- ✅ 🛡️ **Contact Form Security**: Complete reCAPTCHA v3 integration with error handling
- ✅ 🎨 **reCAPTCHA Theming**: Dynamic light/dark theme switching
- ✅ 🧪 **Code Quality**: ESLint + TypeScript + Modern ES6+ standards enforced
- ✅ 📋 **PHPCS Compliance**: WordPress Coding Standards with 78% violation reduction (335+ → ~75)

## Current Phase: 🚀 Production Ready

**Status**: All major features implemented, tested, and production ready

### ✅ Testing Completed
- **✅ reCAPTCHA Testing**: Working with actual Google API keys for v3
- **✅ Social Links**: All platform icons and links functional
- **✅ Dynamic Badge Theming**: Real-time light/dark theme switching working perfectly
- **✅ Mobile Support**: Responsive design confirmed
- **✅ Form Flow**: End-to-end contact form submission with reCAPTCHA working
- **✅ Error Handling**: Network failures and API error scenarios tested
- **✅ Performance**: Optimal page load impact and script loading
- **✅ Code Quality**: All TypeScript compilation and linting passing

### 🚀 Next Development Opportunities
1. **📝 Content Population**: Add more WordPress content (projects, blog posts)
2. **🏭 Production Environment**: Set up production stack and CI/CD pipeline
3. **⚡ Performance**: Bundle optimization, caching strategies, PWA features
4. **📊 SEO**: Meta tags, Open Graph, structured data implementation
5. **🔍 Advanced Features**: Search functionality, analytics integration, skill filtering
6. **📧 Email Integration**: Actual email sending for contact form submissions
7. **📱 PWA**: Progressive Web App capabilities and offline functionality

## Recent Implementation Summary (Nov 2025)
- **🔗 Social Links**: Complete WordPress admin + frontend integration with platform detection
- **🛡️ reCAPTCHA v3**: v3-only system with direct blocking and explicit rendering
- **🌟 Dynamic Theming**: Revolutionary real-time reCAPTCHA badge theme switching with aggressive DOM cleanup
- **🎨 Code Standards**: ES6+ modernization, ESLint compliance, TypeScript safety
- **📋 PHPCS Refactoring**: Comprehensive WordPress coding standards compliance (78% improvement)
- **🧹 Code Quality**: Enhanced error handling, performance optimization, robust theme detection
- **📚 Documentation**: Comprehensive plans and implementation guides with lessons learned