# Caching

Every place a response is kept and reused, how long for, and what clears it.
Written from the code and checked against the live response headers on
2026-12-07. If this file and the code disagree, the code is right and this file
needs fixing.

## Where a request can be answered from

```mermaid
flowchart LR
  P[Page in the browser] --> Q{"App memory:<br/>fresh for 5 min?"}
  Q -->|yes| P
  Q -->|no| H{"Browser HTTP cache"}
  H -->|still valid| P
  H -->|no| C{"CloudFront"}
  C -->|cached| P
  C -->|not cached| O["Origin: S3 or WordPress"]
  O --> P
```

A request stops at the first layer that has an answer. So an edit in WordPress
can be held back by three layers, one after another.

## The layers

### In the browser

| What | Kept by | How long | Where it is set |
|---|---|---|---|
| API data (resume, skills, projects, photos...) | The app's memory (TanStack Query) | Fresh for 5 minutes, dropped 10 minutes after last use. Gone on a reload | `frontend/src/lib/queryClient.ts` |
| The reCAPTCHA page check | The app's memory | 5 minutes | `cacheDuration` in `frontend/src/App.tsx` |
| Social links and reCAPTCHA settings | The browser's HTTP cache | 5 minutes (`Cache-Control: max-age=300`) | The two API classes in the theme |
| The app's code and styles (`/assets/*`) | The browser's HTTP cache | 1 year, never re-checked | `deploy-frontend.yml` |
| `index.html`, `robots.txt`, `sitemap.xml` | Not kept: re-checked on every visit | 0 | `deploy-frontend.yml` |
| Uploaded images | The browser's HTTP cache | 1 year | Set on the file by WP Offload Media |

Other API responses carry no `Cache-Control`, so the browser's HTTP cache does
not hold them; only the app's memory does.

### At CloudFront

| Distribution | What | How long | Where it is set |
|---|---|---|---|
| Frontend | `/assets/*` | 1 year | The file's own header, from `deploy-frontend.yml` |
| Frontend | `index.html` and the other root files | 1 day (`s-maxage=86400`), cleared by every deploy | `deploy-frontend.yml` |
| Frontend | The "page not found" answer | 60 seconds | `errorResponses` in `rae-portfolio-stack.ts` |
| WordPress | The API, `/?rest_route=...` (GET and HEAD only) | 3 minutes, cleared when content is saved | `WordPressApiCachePolicy` |
| WordPress | A 404 from WordPress | 10 seconds | `errorResponses` |
| WordPress | `/wp-content/*`, `/wp-includes/*`, wp-admin's CSS, JS and images | 1 day unless the file says otherwise; each `?ver=` is kept apart | `WordPressStaticCachePolicy` |
| WordPress | Everything else: wp-admin, login, `/wp-json/`, every POST | Never | The default behaviour, caching disabled |
| Media | Uploaded images | 1 year | The file's own header |

Two rules keep the API cache safe: no cookie reaches WordPress on that path,
and `Authorization` is removed on GET and HEAD. WordPress therefore only ever
answers as an anonymous visitor, so a draft or private item cannot be cached.

### On the server

| What | How long | Cleared by |
|---|---|---|
| Compiled PHP (opcache) | Until Apache reloads | The theme deploy reloads Apache |

The theme adds no page cache or object cache of its own. (It stores the
reCAPTCHA rate-limit counters as WordPress transients; those are counters, not
cached content.)

## What clears each cache

| Event | What it clears | How |
|---|---|---|
| A frontend deploy | Everything on the frontend distribution | `deploy-frontend.yml` invalidates `/*` after the upload |
| Saving published content, or the Social Links or reCAPTCHA settings | Everything on the WordPress distribution | `RAE_Cache_Purge` invalidates `/*` (needs its three constants in `wp-config.php`) |
| A theme deploy | Compiled PHP on the server | `deploy-theme.sh` reloads Apache |
| A browser reload | The app's memory | - |

Nothing clears a browser's HTTP cache from our side. That is why files kept
for a year have a name that changes with their content: Vite puts a hash in
each asset's name, and a replaced upload gets a new path.

## How long until a change shows

| Change | New visitor | Visitor with the site already open |
|---|---|---|
| A frontend release | At once | On the next page load |
| An edit in WordPress, purge on save set up | About 20 seconds | Up to 5 minutes more (the app's memory), or at once after a reload |
| An edit in WordPress, purge on save not set up | Up to 3 minutes | Up to 8 minutes |
| A change to social links or reCAPTCHA settings | As an edit | Up to 5 minutes more even after a reload (the browser's HTTP cache) |

## Clearing a cache by hand

Both distribution IDs are stack outputs (`FrontendDistributionId`,
`WordPressDistributionId`).

```bash
aws cloudfront create-invalidation --distribution-id <id> --paths '/*'
```

`/*` is needed on the WordPress distribution: API responses differ only in
their query string, and only the wildcard covers them all.

## Checking whether an answer came from a cache

```bash
curl -s -o /dev/null -D - 'https://api.rae-dev.com/?rest_route=/wp/v2/resume' \
  | grep -i -E '^(x-cache|age|cache-control):'
```

`x-cache: Hit from cloudfront` with an `age` in seconds is a cached answer;
`Miss from cloudfront` came from the origin.

## Related

- The API path's behaviour, CORS and compression: [`AWS_DEPLOYMENT_GUIDE.md`](AWS_DEPLOYMENT_GUIDE.md) → "REST API behaviour" and "Purge on save".
- How the API cache was designed and measured: [`archive/api_caching_plan.md`](archive/api_caching_plan.md).
