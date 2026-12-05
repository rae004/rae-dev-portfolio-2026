# Photos Page Plan

A place for photos that do not belong to an album, a software project or any other
project: a visual display of life outside the portfolio's work sections.

Work is tracked in GitHub milestones and issues; this document is the overview.
Filter by milestone at https://github.com/rae004/rae-dev-portfolio-2026/milestones.

## Decisions

| Decision | Choice |
|---|---|
| Name and URL | "Photos" at `/photos` |
| Organisation | By theme (Family, Travel, Studio, and so on) |
| Landing | One large cover tile per theme, leading to a page per theme |
| Theme page | Justified wall at natural proportions, load-more on scroll, lightbox |
| Text | None. No captions on the wall or in the lightbox; photos speak for themselves |
| Alt text | Optional per photo in the media library; falls back to "<Theme>, photo 12 of 80" |
| Content management | A Photo Collection post type in WordPress, one post per theme |
| Rollout | Behind `FEATURES.photos`, which was off in production until launch on 2026-11-30 and is now on everywhere |

## Shape of the feature

- **WordPress:** a `photo-collection` post type with a title, a cover (featured image),
  a manual order and an ordered list of photos chosen with the existing gallery picker.
- **API:** `/wp/v2/photo-collections` returns each theme's title, cover and photo count
  and no photo lists. `/wp/v2/photo-collections/<id>/photos` returns a theme's photos a
  page at a time, each with its dimensions and several sizes. Page totals are in the
  response body (`total`, `total_pages`) as well as the usual `X-WP-*` headers.
- **Upload privacy:** every uploaded JPEG, WebP and PNG has its EXIF, XMP and IPTC
  removed losslessly, keeping orientation and the colour profile. HEIC, HEIF and TIFF
  uploads are refused, and so is any image whose metadata cannot be removed (the
  upload fails with a message and the file is deleted).
- **Frontend:** `/photos` (cover tiles) and `/photos/$collectionSlug` (the wall), using a
  lightbox extracted from the media project gallery.

## Constraints checked up front

- **Storage:** media is offloaded to S3 and served from `media-dev.rae-dev.com` and
  `media.rae-dev.com` on both environments. The plugin also keeps a local copy of each
  upload (`remove-local-file: false`, needed by the turntable covers), so photos use
  instance disk too. Each instance had 35 GB of 40 GB free on 2026-11-29, with 13 MB of
  uploads, so a few thousand photos fit.
- **Response size:** media projects embed their whole gallery in every API response.
  Photo collections must not, which is why the list and the photos are separate endpoints.
- **Privacy:** WordPress leaves EXIF data, including GPS, on the original upload. It is
  stripped at upload time as part of milestone 1.
- **Gallery picker:** `RAE_Media_Gallery_Meta_Box` is hardcoded to media projects and is
  generalised rather than copied.

## Milestones and issues

### [Photos 1: WordPress backend](https://github.com/rae004/rae-dev-portfolio-2026/milestone/1)

Photo Collection post type, gallery picker, REST endpoints and upload privacy. Ends with a sample collection readable from the dev API.

| Issue | Task | Depends on |
|---|---|---|
| [#238](https://github.com/rae004/rae-dev-portfolio-2026/issues/238) | Register the Photo Collection post type | none |
| [#239](https://github.com/rae004/rae-dev-portfolio-2026/issues/239) | Generalise the gallery picker to work on photo collections | #238 |
| [#240](https://github.com/rae004/rae-dev-portfolio-2026/issues/240) | Collections list endpoint with cover and photo count | #238, #239 |
| [#241](https://github.com/rae004/rae-dev-portfolio-2026/issues/241) | Paginated collection photos endpoint with responsive sizes | #239 |
| [#242](https://github.com/rae004/rae-dev-portfolio-2026/issues/242) | Strip GPS location from uploaded photos | none |
| [#243](https://github.com/rae004/rae-dev-portfolio-2026/issues/243) | Deploy the Photos backend to dev and seed a sample collection | #240, #241, #242 |

### [Photos 2: Frontend foundation](https://github.com/rae004/rae-dev-portfolio-2026/milestone/2)

Feature flag, data layer, routes and a shared lightbox. Ends with hidden /photos routes on main that load real data.

| Issue | Task | Depends on |
|---|---|---|
| [#244](https://github.com/rae004/rae-dev-portfolio-2026/issues/244) | Photos feature flag, types, API service and query hooks | #240, #241 |
| [#245](https://github.com/rae004/rae-dev-portfolio-2026/issues/245) | Add /photos routes and a flag-gated navigation link | #244 |
| [#246](https://github.com/rae004/rae-dev-portfolio-2026/issues/246) | Extract the lightbox into a shared component | none |

### [Photos 3: The experience](https://github.com/rae004/rae-dev-portfolio-2026/milestone/3)

Landing page, theme wall, lightbox and motion. Ends with the full experience viewable on dev behind the flag.

| Issue | Task | Depends on |
|---|---|---|
| [#247](https://github.com/rae004/rae-dev-portfolio-2026/issues/247) | Photos landing page with theme cover tiles | #244, #245 |
| [#248](https://github.com/rae004/rae-dev-portfolio-2026/issues/248) | Theme page with a justified photo wall and load-more on scroll | #244, #245 |
| [#249](https://github.com/rae004/rae-dev-portfolio-2026/issues/249) | Open wall photos in the lightbox | #246, #248 |
| [#250](https://github.com/rae004/rae-dev-portfolio-2026/issues/250) | Motion polish for the Photos pages | #247, #248 |

### [Photos 4: Launch](https://github.com/rae004/rae-dev-portfolio-2026/milestone/4)

Performance and accessibility pass, then go live on prod.

| Issue | Task | Depends on |
|---|---|---|
| [#251](https://github.com/rae004/rae-dev-portfolio-2026/issues/251) | Performance and accessibility pass on dev | #247, #248, #249, #250 |
| [#252](https://github.com/rae004/rae-dev-portfolio-2026/issues/252) | Go live: prod deploy, real photos, flag on, home page link and docs | #243, #251 |

## Suggested order

1. #238, #242, #246 have no dependencies and can start in parallel.
2. #239, then #240, #241, then #243.
3. #244, then #245.
4. #247, #248, then #249, then #250.
5. #251, then #252.

## Out of scope for now

- Captions, stories or dates alongside photos.
- A map view.
- Search or filtering across themes.
- Deep links to an individual photo.

## Notes from the build

- **Theme deploys are automated.** The backend reaches dev through the
  [Theme deploy automation](https://github.com/rae004/rae-dev-portfolio-2026/milestone/5)
  milestone, which was done first. A pull request that touches the theme installs it on
  dev.
- **Sample data.** `wordpress/scripts/seed.sh [local|dev] photos` creates three sample
  collections (60, 5 and 0 photos) from generated placeholder images. `... photos reset`
  removes them. It is refused for prod.
- **Dev media offload is not configured** (issue #262), so photos uploaded to dev are
  served from `api-dev.rae-dev.com` rather than `media-dev.rae-dev.com`. The Photos
  pages work either way. Local Docker does offload, to the dev bucket.
- **Large collections save as one field.** The photo picker submits its ordered list as
  a single comma-separated value, because PHP's `max_input_vars` limit would silently
  drop photos past about a thousand form fields.
- **Motion is CSS.** The reveals and fades use CSS transitions behind Tailwind's
  `motion-safe:` variant rather than anime.js: less code, and reduced motion is handled
  by the variant.
- **The lightbox was fixed along the way.** Its image area overflowed the dialog, cutting
  off the bottom of a photo. The fix applies to the media project gallery as well.

## Launch checklist

What is left once the pull requests are merged. All of it needs you; none of it is code
beyond the one-line flag change.

1. **Set prod up for theme deploys**, if not already done: deploy the prod stack, run
   `wordpress/scripts/register-ssm.sh prod`, set `THEME_ARTIFACTS_BUCKET` and
   `THEME_DEPLOY_DOCUMENT` on the `prod` GitHub Environment, and set the repository
   variable `THEME_DEPLOY_PROD=true`. Otherwise deploy the theme to prod by hand (see
   "WordPress Theme Deploys" in the deployment guide).
2. **Create the real themes** in prod's WordPress admin under Photo Collections: a title,
   a cover photo, an order, and the photos. Export phone photos as JPEG; HEIC is refused.
3. **Add alt text** where you want it, in the media library. Photos without it are named
   "<Theme>, photo 12 of 80".
4. **Spot-check privacy.** Download one uploaded original from `media.rae-dev.com` and
   confirm it has no GPS data (`exiftool <file> | grep -i gps` prints nothing).
5. **Look at it with real photographs** on dev or locally. The tiles' dark gradient and
   the wall's row height were tuned against placeholder images.
6. **Listen to it** with VoiceOver or NVDA: the tiles, the wall, the lightbox.
7. **Launch:** set `photos: true` in `frontend/src/config/features.ts`, merge, and approve
   the prod deploy.
8. **Tidy dev:** `wordpress/scripts/seed.sh dev photos reset` removes the sample
   collections and placeholder photos.
