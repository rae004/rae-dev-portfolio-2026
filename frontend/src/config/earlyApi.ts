// Early API requests: for some pages, index.html starts the page's first API
// call itself, while the app's JavaScript is still downloading, and the app
// then picks that response up instead of asking again.
//
// Without this the browser fetches the script, runs it, and only then asks
// WordPress for the page's content. On the Photos page that put the cover
// image (the largest thing on screen) three steps away from the HTML.
//
// Kept free of browser and Vite imports at module level so the build config,
// the WordPress service and the tests can all use it.

import { MEDIA_ORIGINS, WP_API_BASES, type AppEnvName } from './apiOrigins'

export const WP_API_ROUTE = '/?rest_route=/wp/v2'

/**
 * The `sizes` of the featured (first) cover on the Photos page. Shared with
 * CollectionTile so the early image preload picks the same rendition the
 * page's own <img> will.
 */
export const FEATURED_COVER_SIZES = '(min-width: 1024px) 66vw, 100vw'

interface EarlyApiRoute {
  /** The endpoint, as passed to the WordPress service. */
  endpoint: string
  /**
   * Also preload the cover of the first item in the response, at these
   * `sizes`. For a page whose largest element is that image.
   */
  firstCoverSizes?: string
}

/** Page path → what index.html starts early for it. */
export const EARLY_API_ROUTES: Record<string, EarlyApiRoute> = {
  '/photos': { endpoint: '/photo-collections', firstCoverSizes: FEATURED_COVER_SIZES },
}

/**
 * Photos per request on a collection's wall. Small enough for a quick first
 * paint, large enough that scrolling rarely waits on the network. Lives here
 * because index.html asks for the first page itself on /photos/<slug>.
 */
export const PHOTOS_PER_PAGE = 40

/**
 * The exact URL the WordPress service requests to open a collection page: the
 * collection with that slug, with its first page of photos embedded. Built
 * the same way as the service's own URL (URL + searchParams.append), which
 * the inline script repeats, so all three agree character for character.
 */
export const buildEarlyCollectionUrl = (apiBase: string, slug: string): string => {
  const url = new URL(buildEarlyApiUrl(apiBase, '/photo-collections'))
  url.searchParams.append('slug', slug)
  url.searchParams.append('include_photos', String(PHOTOS_PER_PAGE))
  return url.toString()
}

/** Name of the window property holding the in-flight requests, keyed by URL. */
export const EARLY_API_GLOBAL = '__raeEarlyApi'

/** The exact URL the WordPress service requests for an endpoint with no parameters. */
export const buildEarlyApiUrl = (apiBase: string, endpoint: string): string =>
  new URL(`${apiBase}${WP_API_ROUTE}${endpoint}`).toString()

/** The JavaScript run inline in index.html. Plain ES5-style: it is not transpiled. */
export const buildEarlyApiScriptBody = (appEnv: string): string => {
  const env = (appEnv in WP_API_BASES ? appEnv : 'production') as AppEnvName
  const routes: Record<string, { url: string; sizes?: string }> = {}
  for (const [path, route] of Object.entries(EARLY_API_ROUTES)) {
    routes[path] = {
      url: buildEarlyApiUrl(WP_API_BASES[env], route.endpoint),
      sizes: route.firstCoverSizes,
    }
  }
  // The request must match the service's own (same URL, same headers) so the
  // response is interchangeable. `Accept` alone keeps it free of a preflight.
  //
  // For a page led by a cover image, the script also opens the connection to
  // the media host straight away and preloads the cover as soon as the
  // response names it, so the image no longer waits for the app to render.
  // The preload mirrors PhotoImage's srcset/sizes so both pick the same file.
  const collectionsUrl = buildEarlyApiUrl(WP_API_BASES[env], '/photo-collections')
  return `;(function () {
        var routes = ${JSON.stringify(routes)}
        var path = location.pathname.replace(/\\/+$/, '') || '/'
        var route = routes[path]
        var media = ${JSON.stringify(MEDIA_ORIGINS[env])}
        // /photos/<slug>: the collection and its first page of photos, in one request.
        var collection = /^\\/photos\\/([^/]+)$/.exec(path)
        if (!route && collection && window.URL) {
          try {
            var url = new URL(${JSON.stringify(collectionsUrl)})
            url.searchParams.append('slug', decodeURIComponent(collection[1]))
            url.searchParams.append('include_photos', '${PHOTOS_PER_PAGE}')
            route = { url: url.toString(), media: true }
          } catch (e) {}
        }
        if (!route || !window.fetch) return
        var hint = function (attrs) {
          var link = document.createElement('link')
          for (var name in attrs) link.setAttribute(name, attrs[name])
          document.head.appendChild(link)
        }
        var pending = {}
        var request = fetch(route.url, { headers: { Accept: 'application/json' } })
        pending[route.url] = request
        window.${EARLY_API_GLOBAL} = pending
        if (route.sizes || route.media) hint({ rel: 'preconnect', href: media })
        request
          .then(function (response) {
            return route.sizes && response.ok ? response.clone().json() : null
          })
          .then(function (items) {
            var cover = items && items[0] && items[0].cover
            if (!cover || !cover.url) return
            var attrs = { rel: 'preload', as: 'image', href: cover.url, fetchpriority: 'high' }
            if (cover.sizes && cover.sizes.length) {
              attrs.imagesrcset = cover.sizes
                .map(function (size) {
                  return size.url + ' ' + size.width + 'w'
                })
                .join(', ')
              attrs.imagesizes = route.sizes
            }
            hint(attrs)
          })
          // A failure here must never surface; the app falls back to its own request.
          .catch(function () {})
      })()`
}

export const buildEarlyApiScriptTag = (appEnv: string): string =>
  `<script>\n      // Starts this page's first API call early. See src/config/earlyApi.ts.\n      ${buildEarlyApiScriptBody(appEnv)}\n    </script>`

/**
 * Hands over the request index.html started for `url`, if there is one. Each
 * can be taken once: later calls (refetches, other pages) go to the network.
 */
export const takeEarlyApiResponse = (url: string): Promise<Response> | undefined => {
  // globalThis, not window: this file is also type-checked for the build config.
  const pending = (globalThis as unknown as Record<string, unknown>)[EARLY_API_GLOBAL] as
    Record<string, Promise<Response>> | undefined
  const response = pending?.[url]
  if (!response) return undefined
  delete pending[url]
  return response
}
