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

import { WP_API_BASES, type AppEnvName } from './apiOrigins'

export const WP_API_ROUTE = '/?rest_route=/wp/v2'

/** Page path → the endpoint (as passed to the WordPress service) to start early. */
export const EARLY_API_ROUTES: Record<string, string> = {
  '/photos': '/photo-collections',
}

/** Name of the window property holding the in-flight requests, keyed by URL. */
export const EARLY_API_GLOBAL = '__raeEarlyApi'

/** The exact URL the WordPress service requests for an endpoint with no parameters. */
export const buildEarlyApiUrl = (apiBase: string, endpoint: string): string =>
  new URL(`${apiBase}${WP_API_ROUTE}${endpoint}`).toString()

/** The JavaScript run inline in index.html. Plain ES5-style: it is not transpiled. */
export const buildEarlyApiScriptBody = (appEnv: string): string => {
  const base = WP_API_BASES[appEnv as AppEnvName] ?? WP_API_BASES.production
  const urls: Record<string, string> = {}
  for (const [path, endpoint] of Object.entries(EARLY_API_ROUTES)) {
    urls[path] = buildEarlyApiUrl(base, endpoint)
  }
  // The request must match the service's own (same URL, same headers) so the
  // response is interchangeable. `Accept` alone keeps it free of a preflight.
  return `;(function () {
        var urls = ${JSON.stringify(urls)}
        var path = location.pathname.replace(/\\/+$/, '') || '/'
        var url = urls[path]
        if (!url || !window.fetch) return
        var pending = {}
        pending[url] = fetch(url, { headers: { Accept: 'application/json' } })
        // Handled here so a failure never surfaces as an unhandled rejection;
        // the app falls back to its own request.
        pending[url].catch(function () {})
        window.${EARLY_API_GLOBAL} = pending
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
