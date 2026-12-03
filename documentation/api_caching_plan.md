# API compression and edge caching plan

Status: Stage A (compression) is live on prod since 2026-12-02 and measured; see "Stage A results". Stage B (caching) was put on hold on 2026-12-03 and taken off hold the same day by the owner's decision, with a cache time of 3 minutes (180 s) instead of the 300 s first designed. The CDK change is task 3.1 (#295); the deploys and checks are tasks 3.2 to 3.4.

## Goal

Make pages that load WordPress data faster, mainly on slow mobile connections, by:

1. Compressing REST API responses (Stage A).
2. Caching anonymous REST API reads at CloudFront for a short time (Stage B).

Both changes live in code (CDK and the theme), are covered by tests, and are rolled out to dev before prod.

## Why

Measured on prod (v0.24.6, 2026-12-02):

- The Resume page downloads 115 KB (experience list) and 85 KB (skills) of JSON. Neither response is compressed.
- Lighthouse mobile (simulated slow 4G) shows the Resume text at 6.0 s. In the unthrottled run it appears at 0.95 s, so the delay is download size, not rendering.
- Every API request goes to WordPress (`x-cache: Miss from cloudfront` on every call). The instance runs Apache with a small worker pool.

## What we found

Facts checked on dev and prod on 2026-12-02. Each one shapes the design.

| # | Fact | How it was checked |
|---|---|---|
| 1 | The API distribution's default behaviour uses `CachePolicy.CACHING_DISABLED` with `compress: true` (`infrastructure/lib/rae-portfolio-stack.ts`). CloudFront does not compress under that policy. | Code, and response headers with `Accept-Encoding: gzip, br` |
| 2 | Apache does not compress JSON either. A direct request to the origin with `Accept-Encoding: gzip` returns uncompressed JSON. HTML from the same origin is gzipped. | `curl` to the origin |
| 3 | REST responses are sent `Transfer-Encoding: chunked` with no `Content-Length`. AWS documents that CloudFront only compresses a response that has a `Content-Length` between 1,000 and 10,000,000 bytes. | `curl` to the origin; AWS docs, quoted under task 1.1 below |
| 4 | The frontend calls the API only at the root path: `/?rest_route=/wp/v2/...`. | `frontend/src/services/wordpress.ts`, `frontend/src/utils/recaptcha.ts` |
| 5 | Pretty permalinks are on, so wp-admin's own REST calls use `/wp-json/...`, not the root path. | `wp eval "echo rest_url();"` on dev returns `https://api-dev.rae-dev.com/wp-json/` |
| 6 | The frontend sends two kinds of request to the root path: anonymous GETs (all content) and one anonymous POST (`/wp/v2/recaptcha/verify`). It never sends cookies or an `Authorization` header. | Code |
| 7 | WordPress answers any `Origin` with a matching `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials: true`. `Origin: https://evil.example` is reflected on dev and prod. This is WordPress core behaviour; the theme's own CORS handler only allows the listed origins. | `curl` with three origins |
| 8 | The CloudFront CORS response-headers policy has `originOverride: false`, so the origin's CORS headers win. | Code |
| 9 | The origin sends no `Cache-Control` on anonymous REST responses. | Response headers |
| 10 | The frontend already treats API data as fresh for 5 minutes (`staleTime` in `frontend/src/lib/queryClient.ts`). | Code |
| 11 | The origin answers on port 80 to anyone who knows its address, bypassing CloudFront. | `curl` to the origin |

## Design

### One new CloudFront behaviour for the root path

Add a behaviour with path pattern `/` to the WordPress distribution. CloudFront matches path patterns against the path only, so `/` catches every `/?rest_route=...` request and nothing under `/wp-json/`, `/wp-admin/`, `/wp-login.php` or `/wp-content/`. Those stay on their current behaviours and are not changed by this plan.

The root behaviour is **anonymous only** for everything that can be cached:

- Cookies are not forwarded to WordPress, for any method.
- On GET and HEAD, CloudFront removes the `Authorization` header. `X-WP-Nonce` is not forwarded.
- All methods are allowed (the reCAPTCHA verify POST needs it); only GET and HEAD are cached.
- No origin request policy is attached. Task 1.2 found that CloudFront's defaults already forward what the API needs.

Because WordPress never sees a login on a GET or HEAD through this behaviour, it can only produce what an anonymous visitor may see. That is the safety argument for the whole plan: a draft, a private post or an admin-only field cannot enter the cache, because WordPress is never asked for one.

One limit of that argument: AWS documents that CloudFront does not remove `Authorization` on POST, PUT, PATCH and DELETE. Those are never cached, so the cache stays anonymous, but a write with an application password could still pass through the root path. Task 2.4 tests this on dev.

### Cache policy

A new `CachePolicy` named `rae-portfolio-wp-api-<env>`:

| Setting | Stage A | Stage B |
|---|---|---|
| Query strings in the key | all | all |
| Headers in the key | none | none |
| Cookies in the key | none | none |
| Gzip and Brotli | on | on |
| Min / default / max TTL | 0 s / 0 s / 1 s | 0 s / 180 s / 180 s |

- The query string must be in the key: `rest_route` is the whole request.
- `Origin` is deliberately not in the key (see CORS below).
- Stage A's TTLs keep behaviour the same as today while turning compression on. Task 1.1 confirms CloudFront accepts compression with these values; the fallback is a default TTL of 1 s.
- Stage B's 180 s is the owner's choice (2026-12-03): shorter than the frontend's own 5-minute freshness window, so the edge adds less delay to an edit than a browser already does.
- Most API responses carry no `Cache-Control`, so the default applies. The reCAPTCHA status and social links endpoints send `max-age=300`; the maximum caps them at 180 s at the edge (a browser still keeps them for 5 minutes, as before Stage B).

### CORS moves to CloudFront for this behaviour

A second response-headers policy for the root behaviour, with the same allowed origins as today and `originOverride: true`.

It is narrower than the existing policy, because nothing on this path is logged in: no `Access-Control-Allow-Credentials`, allowed request header `Content-Type` only (the reCAPTCHA verify POST), and methods GET, HEAD, POST and OPTIONS.

- CloudFront adds CORS headers per request at the edge, after the cache. One cached response can then serve both `rae-dev.com` and `dev.rae-dev.com` without `Origin` in the key.
- It also stops the reflected-origin behaviour (fact 7) for the cached responses: an unlisted origin gets no `Access-Control-Allow-Origin`.
- Without this, a response cached for one origin would be served with that origin's header to another, and the browser would block it.

### Content-Length from the theme

If task 1.1 confirms fact 3, the theme sets `Content-Length` on REST GET responses (output buffer around REST requests, in a new class under `includes/api/` or `includes/theme/`). It ships through the normal theme deploy, so it is tracked and tested, unlike an Apache setting on the instance.

### How edits show up

Stage B uses a short cache time and nothing else. An edit in wp-admin appears on the site within 3 minutes at the edge, plus up to 5 minutes in a browser that already has the data (`staleTime` in `frontend/src/lib/queryClient.ts`). A new visitor sees it within 3 minutes; the worst case is about 8.

Purge-on-save (WordPress invalidating CloudFront when a post is saved) is not part of this plan. It needs AWS permissions on the instance. Task 4.4 decides whether it is worth adding.

The manual invalidation command for the "I need this live now" case is in the deployment guide ("REST API behaviour").

### Errors

CloudFront caches error responses for 10 s by default. Stage B keeps that for 5xx (it shields a struggling origin) and sets 404 to the same 10 s, so a newly published item is not hidden for 3 minutes by an earlier "not found". The setting is on the distribution, so it covers every WordPress path; 10 s is CloudFront's default, so nothing changes for the others.

## Risks and how each is handled

| Risk | Handling |
|---|---|
| A response meant for one person is served to another | The root behaviour forwards no cookies and no credentials, so every response is the anonymous one. CDK tests assert this. |
| A draft leaks through the cache | Same as above. Verified explicitly with the Hurricane Irma draft collection (task 3.3). |
| CORS breaks for one of the two sites | CORS headers are added at the edge per request. The verification list tests both origins and an unlisted one. |
| The reCAPTCHA verify POST stops working (missing header, changed IP) | Tested on dev in Stage A before anything is cached (task 2.4). Task 1.2 found that CloudFront's defaults forward everything the endpoint reads except the real `User-Agent`, which is only logged. |
| wp-admin breaks | wp-admin does not use the root path (fact 5). The verification list still includes logging in, editing and saving. |
| Post previews at `/?p=...&preview=true` stop working for logged-in editors | Accepted: the site is headless and WordPress's own front end is not used. Recorded in the deployment guide. |
| Editors think an edit was lost | Documented delay, plus the manual invalidation command. |
| CloudFront will not compress chunked responses | Task 1.1 proves it either way before any production change; the theme `Content-Length` task covers it. |

## Out of scope

- Compression or caching for `/wp-json/`, wp-admin or uploads.
- Deferring the reCAPTCHA script (353 KiB competing with page data). Worth its own change.
- Cache headers for the frontend's JS and CSS, and for API images.
- Closing the origin's port 80 to non-CloudFront traffic (fact 11). Done in #260: Apache refuses requests without CloudFront's `X-Origin-Verify` secret.
- Fixing the reflected origin on `/wp-json/` (fact 7). The plan only fixes it on the root path; the rest is tracked in #304.

## Milestones

Each task below is a GitHub issue in the milestone of the same name.

### API caching 1: Proof on dev

Answer the open questions before changing anything shared. No prod change.

- 1.1 (#287) Prove what CloudFront needs in order to compress REST responses (TTL values, `Content-Length`).
- 1.2 (#288) List every request that uses the root path and the headers each needs.
- 1.3 (#289) Record baseline measurements (sizes, Lighthouse, time to first byte).

### API caching 2: Compression (Stage A)

Responses get smaller. Caching behaviour stays the same as today.

- 2.1 (#290) Theme: send `Content-Length` on REST GET responses (only if 1.1 requires it).
- 2.2 (#291) CDK: root-path behaviour, API cache policy with Stage A TTLs, CORS policy with override.
- 2.3 (#292) CDK assertion tests for the new behaviour and policies.
- 2.4 (#293) Deploy to dev and run the verification list.
- 2.5 (#294) Deploy to prod and verify.
- 2.6 (#305) Frontend: stop sending `Content-Type` on API GETs, which removes a CORS preflight before every API call. Found by task 1.2; independent of the CloudFront changes.

### API caching 3: Caching (Stage B)

Off hold since 2026-12-03, at 180 s.

- 3.1 (#295) CDK: raise TTLs to 180 s and set error caching; update tests and documents.
- 3.2 (#296) Deploy to dev; verify cache hits and how long an edit takes to appear.
- 3.3 (#297) Verify drafts and private content never enter the cache.
- 3.4 (#298) Deploy to prod and verify.

### API caching 4: Wrap-up

- 4.1 (#299) Re-measure against the baseline and record the result here.
- 4.2 (#300) Documentation: deployment guide, troubleshooting, `CLAUDE.md`.
- 4.3 (#301) Frontend: add a preconnect hint for the API host.
- 4.4 (#302) Decide whether to add purge-on-save, after Stage B has been live for a while.

## Milestone 1 results

### 1.1 What CloudFront needs in order to compress (#287)

From the AWS documentation (read 2026-12-02):

- `Content-Length` is required. "The origin must include a `Content-Length` header in the response ... If the `Content-Length` header is missing, contains an invalid value, or contains a value outside the range of sizes that CloudFront compresses, CloudFront doesn't compress the object." ([Serving compressed files](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/ServingCompressedFiles.html))
- Size must be between 1,000 and 10,000,000 bytes.
- `application/json` is in the list of compressed content types.
- Only status 200, 403 and 404 are compressed.
- Compression needs a cache policy with Gzip and Brotli enabled, and happens on the first request (cache miss), not only on later ones.
- If the origin already sends `Content-Encoding`, CloudFront passes the response through and does not compress again.
- Compression is best effort: "CloudFront skips compression" under high load.

Decision: task 2.1 (theme sends `Content-Length`) is required.

Tested on dev's CloudFront distribution on 2026-12-02, with a temporary cache policy (Gzip and Brotli on, TTLs 0 s / 0 s / 1 s) on `/` and on one static file. The change was removed afterwards and `cdk diff` shows dev matches `main`.

| Request (`Accept-Encoding: br`) | Origin response | Result |
|---|---|---|
| Static CSS file, fresh cache key | 140,829 bytes with `Content-Length`, uncompressed | `content-encoding: br` from CloudFront, on every request |
| Same file, three requests over 3 s | same | `x-cache: Miss` every time |
| `/?rest_route=/wp/v2/skills&per_page=100` | 86,145 bytes, chunked, no `Content-Length` | not compressed, with `br` or `gzip` |

- CloudFormation accepts compression with TTLs of 0 s / 0 s / 1 s, and CloudFront compresses under it without keeping anything in the cache. Stage A uses these values.
- Without `Content-Length`, REST responses are not compressed. This confirms task 2.1 is required.
- Apache has no Brotli. It gzips static files and HTML itself, but not JSON.
- An object cached before a policy change keeps the lifetime it was cached with: the static file cached under the old policy was still a hit, 17 minutes old, after the 1 s policy took over. Rolling back Stage B therefore needs an invalidation (see Rollback).

### 1.2 Who uses the root path, and which headers they need (#288)

Requests to the root path, from the code and from dev's Apache access log (all requests since 2026-10-21):

| Caller | Request | Headers it needs at WordPress | Cached in Stage B |
|---|---|---|---|
| Frontend | `GET /?rest_route=/wp/v2/...` (all content, reCAPTCHA status) | none | yes |
| Frontend | `OPTIONS /?rest_route=...` (CORS preflight) | `Origin` | no |
| Frontend | `POST /?rest_route=/wp/v2/recaptcha/verify` | `Content-Type`, client IP | no |
| Contact-form Lambda | `POST /?rest_route=/wp/v2/recaptcha/verify` | `Content-Type` | no |
| Theme deploy smoke test | `GET http://127.0.0.1/?rest_route=...` on the instance | none | does not pass through CloudFront |
| Bots and scanners | `GET /`, `POST /` and others | none | `GET /` yes |

- wp-admin does not use the root path. In the log, no `rest_route` request has a wp-admin referrer; the only root request from wp-admin is one `GET /` (the "Visit Site" link).
- Headers CloudFront forwards to a custom origin by default, per the AWS documentation: `Content-Type`, `Content-Length`, `Origin` and `X-Forwarded-For` are forwarded; `Cookie`, `Referer` and `Accept` are removed; `User-Agent` is replaced with `Amazon CloudFront`. ([Request and response behaviour for custom origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html))
- The reCAPTCHA verify endpoint reads the client IP from `X-Forwarded-For` (still forwarded) and logs the `User-Agent`. After the change its log shows `Amazon CloudFront` for every attempt. Accepted: the value is only logged.
- The endpoint also trusts `CF-Connecting-IP` and `X-Real-IP` before `X-Forwarded-For`. Today a client can send those and choose the IP that is reported to Google. The new behaviour stops forwarding them.
- New finding: every API GET is preceded by a CORS preflight, because the frontend sends `Content-Type: application/json` on GETs. The log has 302 OPTIONS requests against 359 GETs from the site. Removing the header is task 2.6.

### 1.3 Baseline measurements (#289)

Measured 2026-12-02 against prod v0.24.6.

API list responses (prod; dev is within a few percent). "Gzip estimate" is the same body compressed locally with `gzip -6`. Time to first byte is the median of five `curl` runs from one location in the south-east US, close to the origin.

| Endpoint | Used by | Sent today | Gzip estimate | Time to first byte |
|---|---|---|---|---|
| `resume` | Resume | 115.7 KB | 8.0 KB | 0.19 s |
| `skills` (100) | Resume, Media | 84.6 KB | 4.5 KB | 0.16 s |
| `software-projects` (20) | Projects | 62.0 KB | 3.9 KB | 0.17 s |
| `media-projects` (100) | Media | 99.3 KB | 7.0 KB | 0.18 s |
| `photo-collections` | Photos | 3.8 KB | 0.7 KB | 0.36 s |
| `recaptcha/status` | every page | 0.1 KB | not compressed (under 1,000 bytes) | 0.14 s |

Lighthouse 12, performance only, three runs per page and mode (lowest / middle / highest):

| Page | Desktop score | Desktop largest paint | Mobile score | Mobile largest paint |
|---|---|---|---|---|
| Home | 100 / 100 / 100 | 0.6 / 0.8 / 0.8 s | 95 / 95 / 95 | 2.7 / 2.7 / 2.7 s |
| Resume | 95 / 99 (one run failed) | 0.9 / 1.5 s | 77 / 77 / 87 | 3.9 / 6.1 / 6.1 s |
| Projects | 99 / 99 / 99 | 0.8 / 0.8 / 0.8 s | 93 / 93 / 93 | 3.1 / 3.1 / 3.1 s |
| Media | 100 / 100 / 100 | 0.7 / 0.7 / 0.7 s | 94 / 94 / 95 | 2.8 / 2.8 / 2.9 s |
| Photos | 93 / 93 / 93 | 1.7 / 1.7 / 1.7 s | 75 / 75 / 76 | 6.4 / 6.9 / 7.0 s |

What the baseline says about the plan:

- Compression (Stage A) should cut the four large list responses by about 93%. That is where the mobile gain is expected, mainly on Resume.
- Time to first byte is already 0.16 to 0.19 s from the test location, so caching (Stage B) will save little per request for nearby visitors. Its value is for distant visitors and for keeping load off the instance. Re-check after Stage A whether Stage B is still worth doing.
- Photos will not improve from this plan. Its API response is 3.8 KB; its slow mobile paint comes from the images.

## Stage A results

Deployed to dev and prod on 2026-12-02 (#293, #294). Every item of the verification list passed on both, including wp-admin and the contact form (checked by the owner).

Measured on prod v0.25.5, the same way as the baseline in 1.3 (prod v0.24.6).

API list responses, Brotli, median of five:

| Endpoint | Sent before | Sent now | Time to first byte |
|---|---|---|---|
| `resume` | 115.7 KB | 6.5 KB | 0.27 s |
| `skills` (100) | 84.6 KB | 3.9 KB | 0.23 s |
| `software-projects` (20) | 62.0 KB | 3.4 KB | 0.18 s |
| `media-projects` (100) | 99.3 KB | 6.4 KB | 0.18 s |
| `photo-collections` | 3.8 KB | 0.6 KB | 0.37 s |

Lighthouse 12 on mobile, middle of three runs:

| Page | Score | Largest paint | Page weight |
|---|---|---|---|
| Home | 95 → 95 | 2.7 → 2.8 s | 2,467 → 2,459 KB |
| Resume | 77 → 93 | 6.1 → 3.1 s | 1,196 → 1,011 KB |
| Projects | 93 → 93 | 3.1 → 3.0 s | 1,060 → 1,003 KB |
| Media | 94 → 94 | 2.8 → 2.9 s | 1,180 → 1,011 KB |
| Photos | 75 → 75 | 6.9 → 6.8 s | 1,300 → 1,299 KB |

Desktop is unchanged at 94 to 100.

- The Resume gain comes from compression together with the removed preflights (#305).
- Responses under 1,000 bytes (`recaptcha/status`, `social-links`, a single collection) are not compressed. That is CloudFront's minimum.
- Every request is still a CloudFront miss. Nothing is cached.
- On prod, `dev.rae-dev.com` no longer gets a CORS header from the prod API. It was never in prod's list; WordPress used to reflect any origin. Dev's frontend calls `api-dev`.
- A POST with an invalid `Authorization` header reaches WordPress, as AWS documents, and WordPress answers 401.
- Measuring trips the reCAPTCHA verify limit (10 per address per 5 minutes): about 11 page loads from one address return 429 on verify. Pages still show their content.

What is left on mobile is not in the API: the Photos cover image is found late, every page waited for `recaptcha/status` before requesting content, and the Home page loaded the YouTube player (about 1 MB) on every visit. Those are handled as separate frontend changes (#314, #315, #316).

## Verification list

Run on dev after each deploy, then on prod. Used by tasks 2.4, 2.5, 3.2 and 3.4.

1. `curl -H 'Accept-Encoding: br'` on a list endpoint returns `content-encoding: br`; same for gzip.
2. The decompressed body is identical to the uncompressed body.
3. `Origin: https://dev.rae-dev.com` and `Origin: https://rae-dev.com` each get their own `Access-Control-Allow-Origin`; `Origin: https://evil.example` gets none.
4. `X-WP-Total` and `X-WP-TotalPages` are still readable by the frontend (paginated lists and photo collections still page).
5. Every frontend page loads its data: Home, Resume and a resume detail, Projects and a detail, Media and a detail, Photos and a collection, Contact, Accessibility.
6. reCAPTCHA status and verify succeed; the contact form sends.
7. wp-admin: log in, edit and save a post, upload an image, open the media library.
8. A GET with a cookie or `Authorization` header gets the same anonymous response. A POST with an invalid `Authorization` header is recorded for what WordPress does with it.
9. Stage B only: the second request shows `x-cache: Hit from cloudfront`; an edit appears within the documented time; the Hurricane Irma draft is absent from every cached response.

## Roles

- Dev deploys and dev checks: Claude, after the user says go for each deploy.
- Prod deploys: the user. Claude verifies through the public site and API only.
- `infrastructure/.env` is validated before every `cdk diff` or `cdk deploy`.

## Rollback

- Stage A or B: revert the CDK commit and deploy. The root path falls back to the default behaviour, exactly as today.
- Stage B also needs a CloudFront invalidation of `/*` on the WordPress distribution after the rollback deploy (command in the deployment guide). Objects already cached keep their lifetime after a policy change (found in task 1.1).
- Theme `Content-Length`: the theme deploy script already rolls back on a failed smoke test; otherwise deploy the previous release.
