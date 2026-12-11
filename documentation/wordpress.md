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
| `software-project` | Software Projects | Release date, demo link, repository link, state, gallery, related skills, which skill categories show on the card |
| `media-project` | Media Projects | Type (Music or Audio Post Production) and that type's details, streaming links, gallery, related skills |
| `photo-collection` | Photo Collections | Cover (the featured image), order, an ordered list of photos |

How they relate. An arrow is a list of post or image IDs stored on the item
it starts from:

```mermaid
flowchart LR
  R[resume] -->|related skills| S[skill]
  SP[software-project] -->|related skills| S
  SP -->|gallery| I[media library image]
  MP[media-project] -->|related skills| S
  MP -->|gallery| I
  PC[photo-collection] -->|photos, in order| I
  PC -->|cover| I
```

A skill is entered once and reused, so the same skill shows on a job, a
software project and an album.

Blog posts are WordPress's own `post` type. The frontend's blog is switched off.

## REST API

The frontend calls `/?rest_route=/wp/v2/<endpoint>`. Every endpoint below is
read-only except the reCAPTCHA check.

| Endpoint | Returns |
|---|---|
| `GET /resume`, `/resume/<id or slug>` | Resume items with `employment_dates` and `related_skills`, in job-date order: current roles first, then the most recently ended |
| `GET /skills`, `/skills/<id>` | Skills with `skills_type`, `skills_value`, `skills_weight`, `skills_info_url` |
| `GET /software-projects`, `/software-projects/<id or slug>` | Software projects with their details, `gallery` and related skills |
| `GET /media-projects`, `/media-projects/<id or slug>` | Media projects with `project_type`, the `music_*` or `audio_*` fields, `gallery`, related skills, and the featured image at full size (`featured_image_url`) and at 300 px for list pages (`featured_image_thumbnail_url`); the full-size image's pixel size (`featured_image_width`, `featured_image_height`, null when unknown), on software projects too, so the page can hold the image's space before it loads |
| `GET /photo-collections` | Each collection's title, cover and `photo_count`, never its photos. `?slug=` finds one; `&include_photos=<n>` adds its first photos |
| `GET /photo-collections/<id>/photos` | One page of photos, each with its dimensions and the sizes that exist as files. Totals are in the body |
| `GET /social-links` | The links set in Settings, in order |
| `GET /recaptcha/status` | Whether reCAPTCHA is on, the public site key and the threshold |
| `POST /recaptcha/verify` | Checks a token with Google and answers pass or fail |
| `GET /posts`, `/posts/<id>` | WordPress's own blog endpoints |

List endpoints accept `page`, `per_page` (100 at most), `orderby` and `order`.

### Detail page URLs and slugs

A resume, software or media detail page is addressed by the item's WordPress
slug: `/media/bummer-summer-flashlights`, `/projects/globe-ui`,
`/resume/mutual-of-omaha-engineer-iii`. WordPress makes the slug from the title
when the item is first published (a second item with the same title gets
`-2`). The three single-item endpoints accept an ID or a slug
(`RAE_API_Base::find_published_post`); a value of digits only is always an ID,
so **never give an item a slug that is only digits**. A slug that is not found
on the item's type, or belongs to a draft, answers 404.

Old URLs keep working: `/media/169` (the form used before slugs) and any slug
an item used to have both load the item, and the page then replaces the URL
with the current slug. WordPress remembers a published item's previous slugs
itself (post meta `_wp_old_slug`), which is what the API falls back to.

#### Changing a detail page URL

Only needed when a slug is wrong or a title changed and the URL should follow.

1. Edit the slug in wp-admin: in the list, **Quick Edit** -> **Slug**; or, on
   the edit screen, tick **Slug** under Screen Options and edit the box.
   Lowercase letters, digits and single hyphens only; include a letter.
   Update the item. WordPress files the old slug under `_wp_old_slug`.
2. Wait about 20 seconds for the saved item to clear CloudFront's cache (see
   below), or invalidate `/*` on the WordPress distribution.
3. Check both: the new URL (`https://rae-dev.com/<type>/<new-slug>`) shows the
   item, and the old one (`.../<old-slug>`) lands on the new one.
4. Update every link you control that points at the old URL: shared posts,
   the resume or other sites, bookmarks. They still work through the redirect,
   but the new URL is the one to publish.

Things to know:

- Changing a **title** does not change the slug. Change the slug as above.
- The old URL only redirects while no other item of that type has taken that
  slug. Giving an old slug to a different item sends visitors of the old link
  to the new item. Do not reuse a former slug.
- A slug is remembered only if the item was published when it changed. A draft
  has no URL yet, so change it freely.
- Deleting an item (or moving it to the trash) makes its URL answer 404.
- Local check:
  `curl -s "http://localhost:8080/?rest_route=/wp/v2/media-projects/<slug>" | jq .slug`
  returns the item for the new and the old slug.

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
- **Format.** `RAE_Image_Output` makes WordPress write the copies of an
  uploaded JPEG, PNG or AVIF as WebP at quality 75 (`image_editor_output_format`,
  `wp_editor_set_quality`); the target comes from the measurements on #352.
  That includes a full-size WebP, which is what the site serves as the full
  image; the uploaded file is kept but not served. A WebP upload stays WebP and
  GIF is left alone. If the server cannot encode WebP, the filter steps aside
  and uploads keep working. Images uploaded earlier are converted with
  `wordpress/scripts/reencode-photo-sizes.sh`.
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
| `RAE_Cache_Purge` | Clears CloudFront's cached API responses when content is saved (below) |
| `RAE_Public_Surface`, `RAE_User_Privacy`, `RAE_Upload_Privacy` | Described above |

### What happens when an editor saves

CloudFront keeps each API response for 3 minutes. `RAE_Cache_Purge` clears
that cache on a save, so the edit shows in seconds.

```mermaid
sequenceDiagram
  participant E as Editor in wp-admin
  participant W as WordPress
  participant C as CloudFront (WordPress distribution)
  participant V as Visitor
  E->>W: save
  Note over W: counts if the item is published before or after the save,<br/>or it is the Social Links or reCAPTCHA settings
  W-->>E: saved
  W->>C: one invalidation of every path, at the end of the request
  Note over C: cached API responses dropped, in about 20 seconds
  V->>C: API call
  C->>W: not in the cache, ask WordPress
  W-->>V: the edited content
```

- A draft, a revision or an autosave sends nothing. Several saves in one
  request send one invalidation.
- It needs three constants in `wp-config.php` (`RAE_CACHE_PURGE_KEY_ID`,
  `RAE_CACHE_PURGE_SECRET`, `RAE_CACHE_PURGE_DISTRIBUTION_ID`). Without them,
  or if the call fails, nothing breaks: the edit shows when the 3 minutes run
  out, and a failed call is written to the PHP error log.
- It uses AWS's PHP library, the theme's only runtime dependency
  (`composer.json`). The library is not committed; the theme deploy installs it
  from `composer.lock`.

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
