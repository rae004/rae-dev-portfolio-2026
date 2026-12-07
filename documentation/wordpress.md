# WordPress (API and data)

What the WordPress side provides. Written from the code as it was on
2026-12-07. If this file and the code disagree, the code is right and this file
needs fixing.

## What it is

WordPress is the content store and the editing screens. Visitors never see a
WordPress page: the React app reads the REST API, and editors use wp-admin.

Everything this project adds is one theme, `rae-portfolio`, in
`wordpress/wp-content/themes/rae-portfolio/`. The repository holds the theme, a
small must-use plugin and scripts. It does not hold WordPress itself,
`wp-config.php`, the database or the plugins installed on the servers.

`functions.php` only starts `includes/class-rae-theme-loader.php`, which loads
one class per file from the folders below.

| Folder in `includes/` | Holds |
|---|---|
| `post-types/` | The five content types |
| `api/` | The REST endpoints |
| `admin/` | The settings pages and the edit-screen boxes |
| `theme/` | Site-wide behaviour: CORS, privacy, caching |
| `utilities/` | Helpers the other classes share |

## Content types

All five use the Classic Editor, not the Block Editor.

| Type | Edited in wp-admin as | Extra fields |
|---|---|---|
| `resume` | Resume | Start and end dates, "currently employed", related skills |
| `skill` | Skills | Category, name, weight (sort order), information URL |
| `software-project` | Software Projects | Release date, demo link, repository link, state, related skills, which skill categories show on the card |
| `media-project` | Media Projects | Type (Music or Audio Post Production) and that type's details, streaming links, gallery, related skills |
| `photo-collection` | Photo Collections | Cover (the featured image), order, an ordered list of photos |

Blog posts are WordPress's own `post` type. The frontend's blog is switched off.

## REST API

The frontend calls `/?rest_route=/wp/v2/<endpoint>`. Every endpoint below is
read-only except the reCAPTCHA check.

| Endpoint | Returns |
|---|---|
| `GET /resume`, `/resume/<id>` | Resume items with `employment_dates` and `related_skills`, in job-date order: current roles first, then the most recently ended |
| `GET /skills`, `/skills/<id>` | Skills with `skills_type`, `skills_value`, `skills_weight`, `skills_info_url` |
| `GET /software-projects`, `/software-projects/<id>` | Software projects with their details and related skills |
| `GET /media-projects`, `/media-projects/<id>` | Media projects with `project_type`, the `music_*` or `audio_*` fields, `gallery` and related skills |
| `GET /photo-collections` | Each collection's title, cover and `photo_count`, never its photos. `?slug=` finds one; `&include_photos=<n>` adds its first photos |
| `GET /photo-collections/<id>/photos` | One page of photos, each with its dimensions and the sizes that exist as files. Totals are in the body |
| `GET /social-links` | The links set in Settings, in order |
| `GET /recaptcha/status` | Whether reCAPTCHA is on, the public site key and the threshold |
| `POST /recaptcha/verify` | Checks a token with Google and answers pass or fail |
| `GET /posts`, `/posts/<id>` | WordPress's own blog endpoints |

List endpoints accept `page`, `per_page` (100 at most), `orderby` and `order`.

### What an anonymous visitor can reach

`RAE_Public_Surface` (`includes/theme/class-rae-public-surface.php`) hides
every REST route that is not in its list from a request that is not signed in.
WordPress's own media, users, pages and comments endpoints answer 404.

**A new public endpoint must be added to `PUBLIC_ROUTES` in that class.**
`php wordpress/scripts/test-public-surface.php` fails if a theme endpoint is
missing from it.

`RAE_User_Privacy` also hides the login name: no users endpoint, no author
pages, no users sitemap.

## Settings pages

| Page | Stores |
|---|---|
| Settings → Social Links | Up to 9 links (label, URL, on/off, order). The icon is chosen from the URL |
| Settings → Google reCAPTCHA v3 options | On/off, site key, secret key, score threshold, badge position |

## reCAPTCHA

Version 3 only: a score, no puzzle. `POST /recaptcha/verify` sends the token to
Google and refuses it when:

- the score is under the threshold set in Settings;
- the token was made for a different action than the one named in the request;
- the token was made on a host other than `rae-dev.com`, `www.rae-dev.com`,
  `dev.rae-dev.com` or `localhost`.

Each address may make 10 checks in 5 minutes; after that the answer is 429.
The address is the one CloudFront reports (`RAE_Client_IP`), not one the caller
can type. The secret key never leaves WordPress.

## Uploads

- **Privacy.** `RAE_Upload_Privacy` removes EXIF, XMP and IPTC (GPS included)
  from every uploaded JPEG, WebP and PNG without re-encoding the picture.
  Orientation and the colour profile are kept. HEIC, HEIF and TIFF are refused,
  and so is any image whose metadata cannot be removed.
- **Sizes.** The theme registers one size of its own, `rae-photo-wall`
  (480 px), next to WordPress's standard sizes.
- **Storage.** On the servers the WP Offload Media plugin copies uploads to S3.
  The must-use plugin `wordpress/wp-content/mu-plugins/rewrite-uploads-to-cdn.php`
  rewrites their URLs to the media host (`media.rae-dev.com`,
  `media-dev.rae-dev.com`). The plugin's key and settings are in each server's
  `wp-config.php`, not in this repository.

## Site-wide behaviour

| Class in `includes/theme/` | What it does |
|---|---|
| `RAE_CORS_Handler` | Sends CORS headers only to the listed frontend origins. On the frontend's API path CloudFront sets them instead |
| `RAE_REST_Content_Length` | Adds `Content-Length` to REST GET responses. Without it CloudFront does not compress them |
| `RAE_Cache_Purge` | When published content or one of the two settings pages is saved, asks CloudFront to drop its cached API responses, so the edit shows in seconds. Does nothing until three constants are set in `wp-config.php` |
| `RAE_Public_Surface`, `RAE_User_Privacy`, `RAE_Upload_Privacy` | Described above |

`RAE_Cache_Purge` uses AWS's PHP library, the theme's only runtime dependency
(`composer.json`). It is not committed; the theme deploy installs it from
`composer.lock`.

## Running it locally

`docker-compose up -d` starts three containers.

| Container | Address |
|---|---|
| `rae-portfolio-wp` (WordPress with WP-CLI) | http://localhost:8080 |
| `rae-portfolio-db` (MySQL 8.0) | internal |
| `rae-portfolio-phpmyadmin` | http://localhost:8081 |

The theme folder is mounted into the container, so an edit shows on the next
request. Local uploads go to the **dev** media bucket.

## Scripts in `wordpress/scripts/`

| Script | Use |
|---|---|
| `seed.sh [local\|dev] photos` | Sample photo collections from generated images (`... photos reset` removes them) |
| `import-photos.sh [local\|dev\|prod] <folder>` | Creates or updates collections from a folder of real photos |
| `regenerate-photo-sizes.sh [local\|dev\|prod]` | Creates image sizes that are missing for photos already uploaded |
| `deploy-theme.sh` | Installs a theme build on a server. Run by the deploy, not by hand |
| `configure-instance-remote.sh`, `configure-instance.sh` | Server settings: the first runs on the server, the second sends it over SSH |
| `register-ssm.sh`, `origin-secret.sh` | One-time setup of a server |

How the theme and the server settings are deployed:
[`release_flow.md`](release_flow.md) and
[`AWS_DEPLOYMENT_GUIDE.md`](AWS_DEPLOYMENT_GUIDE.md).

## Tests

- **Standalone PHP tests**, `wordpress/scripts/test-*.php`: each is run as
  `php <file>` and needs no WordPress. They cover the metadata
  stripper, upload privacy, the public route list, user privacy, CORS origins,
  the client address, the reCAPTCHA checks, list parameters, the resume order,
  `Content-Length` and the cache purge.
- **`test-deploy-theme.sh`**: the theme deploy script, with ShellCheck.
- **PHPCS** with the WordPress Coding Standards: `composer phpcs` in the theme folder.

All three run in CI on every pull request.
